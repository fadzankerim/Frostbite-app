"""Brisanje vlastitog naloga (pravo na brisanje).

Nalog se ne briše fizički: na korisnika se vežu ture koje je kreirao, izvještaji vodiča, odluke o
članstvima i evidencija aktivnosti (samo dodavanje, štiti je i trigger u bazi). Umjesto toga se
NEPOVRATNO anonimizuje: lični podaci se brišu, email postaje nasumičan, lozinka neupotrebljiva,
nalog neaktivan. Istorija društava i tura ostaje ispravna, ali bez veze s osobom.

Prije anonimizacije: buduće prijave na ture se odjavljuju (mjesto dobija prvi s liste čekanja),
aktivna članstva i zahtjevi prestaju, vodič se uklanja iz društava, a obavještenja, bedževi i
postavke se brišu. Komentari u ocjenama tura se brišu, a sama ocjena (broj) ostaje u zbiru
društva jer je i ranije bila bez imena. Sistemski admin, admin društva i vodič odobren za predstojeću turu ne mogu
obrisati nalog dok to ne riješe (inače bi društvo ili tura ostali bez odgovorne osobe).
"""
from django.db import transaction
from django.utils import timezone

from audit.log import audit
from badges.models import UserBadge
from clubs.models import Club, ClubAdmin, ClubGuide, ClubMembership
from notifications import events as notifications
from notifications.models import InAppNotification, NotificationPreference, Outbox
from organizers.models import GuideProfile
from rides.models import Ride, RideJoin, RideMessage
from tours.models import Tour, TourFeedback, TourGuide, TourRegistration

from .models import PasswordResetCode, SocialIdentity, User

DELETED_NAME = ('Obrisan', 'korisnik')
UPCOMING = (Tour.Status.PUBLISHED, Tour.Status.CLOSED)


class DeletionBlocked(Exception):
    pass


def blockers(user, now=None):
    """Razlozi zbog kojih nalog još ne može biti obrisan (prazna lista = može)."""
    now = now or timezone.now()
    out = []
    if user.is_system_admin:
        out.append('Nalog sistemskog admina se ne briše kroz aplikaciju.')
    clubs = (ClubAdmin.objects.filter(user=user, club__status__in=[Club.Status.PENDING, Club.Status.APPROVED,
                                                                   Club.Status.SUSPENDED])
             .select_related('club').order_by('club__name'))
    for ca in clubs:
        out.append(f'Vi ste admin društva „{ca.club.name}“. Prije brisanja naloga upravljanje mora preuzeti '
                   'druga osoba; obratite se sistemskom adminu.')
    led = (TourGuide.objects.filter(user=user, status=TourGuide.Status.APPROVED, tour__status__in=UPCOMING,
                                    tour__start_at__gt=now)
           .select_related('tour').order_by('tour__start_at'))
    for tg in led:
        out.append(f'Odobreni ste kao vodič ture „{tg.tour.name}“. Admin društva vas prvo mora ukloniti s ture.')
    return out


def _cancel_upcoming_registrations(request, user, now):
    regs = (TourRegistration.objects.select_related('tour')
            .filter(user=user, status__in=[TourRegistration.Status.REGISTERED, TourRegistration.Status.WAITLIST],
                    tour__status__in=UPCOMING, tour__start_at__gt=now))
    for reg in regs:
        tour = Tour.objects.select_for_update().get(pk=reg.tour_id)
        was_registered = reg.status == TourRegistration.Status.REGISTERED
        reg.status = TourRegistration.Status.CANCELLED
        reg.save(update_fields=['status', 'updated_at'])
        promoted = None
        if was_registered:
            promoted = (TourRegistration.objects.select_for_update()
                        .filter(tour=tour, status=TourRegistration.Status.WAITLIST).order_by('created_at').first())
            if promoted:
                promoted.status = TourRegistration.Status.REGISTERED
                promoted.save(update_fields=['status', 'updated_at'])
                audit(request, 'TURA_SA_LISTE_CEKANJA', 'tour_registration', promoted.pk, user=promoted.user,
                      details=f'tura={tour.pk}')
        notifications.registration_cancelled(reg, was_registered, promoted)


def delete_account(request, user):
    """Anonimizuje nalog. Pozivalac je provjerio lozinku. Baca DeletionBlocked ako nalog ne može."""
    now = timezone.now()
    reasons = blockers(user, now)
    if reasons:
        raise DeletionBlocked(' '.join(reasons))
    with transaction.atomic():
        user = User.objects.select_for_update().get(pk=user.pk)
        _cancel_upcoming_registrations(request, user, now)
        ClubMembership.objects.filter(user=user, status__in=[ClubMembership.Status.REQUESTED,
                                                             ClubMembership.Status.APPROVED]) \
            .update(status=ClubMembership.Status.EXPIRED, decided_at=now)
        ClubGuide.objects.filter(user=user, is_active=True).update(is_active=False)
        TourGuide.objects.filter(user=user, status=TourGuide.Status.APPLIED).update(
            status=TourGuide.Status.REJECTED, decided_at=now)
        TourFeedback.objects.filter(registration__user=user).update(comment='')
        UserBadge.objects.filter(user=user).delete()
        NotificationPreference.objects.filter(user=user).delete()
        Outbox.objects.filter(user=user).delete()
        InAppNotification.objects.filter(user=user).delete()
        PasswordResetCode.objects.filter(user=user).delete()
        SocialIdentity.objects.filter(user=user).delete()     # prijava Googleom prestaje
        # dijeljenje prevoza (P29): oglasi, javljanja i poruke korisnika (i poruke u njegovim oglasima)
        Ride.objects.filter(owner=user).delete()
        RideJoin.objects.filter(user=user).delete()
        RideMessage.objects.filter(author=user).delete()
        # samostalni vodič (P33): status se gasi, opisni podaci brišu (broj licence ostaje uz odluke admina)
        GuideProfile.objects.filter(user=user).update(status=GuideProfile.Status.SUSPENDED, regions='', about_guiding='',
                                                      payment_info='')

        user.email = f'obrisan-{user.pk}@obrisani.invalid'
        user.first_name, user.last_name = DELETED_NAME
        user.phone = user.emergency_contact_name = user.emergency_contact_phone = user.health_notes = ''
        user.health_consent_at = None
        user.avatar, user.profile_public = 'frosti', False
        user.bio = user.city = ''
        user.social, user.show_clubs = {}, False
        user.set_unusable_password()          # mijenja i session hash: sve sesije postaju nevažeće
        user.is_active = False
        user.failed_login_count, user.locked_until = 0, None
        user.deleted_at = now
        user.save()
    audit(request, 'NALOG_OBRISAN', 'user', user.pk, user=user)
    return user
