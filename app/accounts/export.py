"""Izvoz vlastitih podataka (pravo na pristup i prenosivost): sve što aplikacija čuva o korisniku,
u jednom JSON dokumentu. Sadrži i zdravstvene napomene, pa ga dobija samo prijavljeni vlasnik
naloga uz potvrdu lozinkom, a izvoz se bilježi u evidenciji aktivnosti."""
from django.utils import timezone

from audit.models import AuditLog
from badges.models import UserBadge
from clubs.models import ClubAdmin, ClubGuide, ClubMembership
from notifications.categories import categories_for
from notifications.models import InAppNotification
from notifications.services import mode_for
from organizers.models import GuideProfile
from rides.models import Ride, RideJoin, RideMessage
from tours.models import TourFeedback, TourGuide, TourRegistration

AUDIT_LIMIT = 1000


def _dt(value):
    return value.isoformat() if value else None


def export_data(user):
    regs = (TourRegistration.objects.filter(user=user).select_related('tour', 'tour__club')
            .order_by('-created_at'))
    return {
        'izvezeno': timezone.now().isoformat(),
        'opis': 'Lični podaci iz aplikacije Frostbite za vlasnika naloga.',
        'nalog': {
            'email': user.email, 'ime': user.first_name, 'prezime': user.last_name, 'telefon': user.phone,
            'hitniKontaktIme': user.emergency_contact_name, 'hitniKontaktTelefon': user.emergency_contact_phone,
            'zdravstveneNapomene': user.health_notes,
            'saglasnostZaZdravstveneNapomene': _dt(user.health_consent_at), 'registrovan': _dt(user.date_joined),
            'zadnjaPrijava': _dt(user.last_login),
            'avatar': user.avatar, 'profilJavan': user.profile_public,
            'oMeni': user.bio, 'grad': user.city, 'mreze': user.social, 'prikaziClanstva': user.show_clubs,
            'povezaniNalozi': [{'provajder': s.get_provider_display(), 'email': s.email_at_link,
                                'povezano': _dt(s.created_at), 'zadnjaPrijava': _dt(s.last_used_at)}
                               for s in user.social_identities.all()],
        },
        'samostalniVodic': next(({
            'status': g.get_status_display(), 'brojLicence': g.license_number, 'izdavalacLicence': g.license_issuer,
            'godineIskustva': g.experience_years, 'regije': g.regions, 'oVodjenju': g.about_guiding,
            'nacinPlacanja': g.payment_info, 'zahtjev': _dt(g.created_at), 'odluka': _dt(g.decided_at),
        } for g in GuideProfile.objects.filter(user=user)), None),
        'prijaveNaTure': [{
            'tura': r.tour.name, 'drustvo': r.tour.host_name, 'polazak': _dt(r.tour.start_at),
            'status': r.get_status_display(), 'prisustvo': r.get_attendance_display() if r.attendance else None,
            'izvor': r.source or None, 'prijavljeno': _dt(r.created_at),
        } for r in regs],
        'prevoz': {
            'oglasi': [{'tura': r.tour.name, 'vrsta': r.get_kind_display(), 'odakle': r.from_place,
                        'mjesta': r.seats, 'napomena': r.note, 'polazak': _dt(r.depart_at)}
                       for r in Ride.objects.filter(owner=user).select_related('tour')],
            'javljanja': [{'tura': j.ride.tour.name, 'status': j.get_status_display()}
                          for j in RideJoin.objects.filter(user=user).select_related('ride__tour')],
            'poruke': [{'tura': m.ride.tour.name, 'tekst': m.text, 'poslano': _dt(m.created_at)}
                       for m in RideMessage.objects.filter(author=user).select_related('ride__tour')],
        },
        'ocjeneTura': [{
            'tura': f.registration.tour.name, 'ocjena': f.rating, 'komentar': f.comment,
            'tezina': f.get_perceived_difficulty_display() or None,
            'ocijenjeno': _dt(f.created_at), 'izmijenjeno': _dt(f.updated_at),
        } for f in TourFeedback.objects.filter(registration__user=user).select_related('registration__tour')
            .order_by('-created_at')],
        'clanstva': [{
            'drustvo': m.club.name, 'status': m.get_status_display(), 'vaziDo': _dt(m.valid_until),
            'zatrazeno': _dt(m.created_at),
        } for m in ClubMembership.objects.filter(user=user).select_related('club').order_by('-created_at')],
        'ulogeUDrustvima': {
            'admin': [a.club.name for a in ClubAdmin.objects.filter(user=user).select_related('club')],
            'vodic': [{'drustvo': g.club.name, 'brojLicence': g.license_number, 'aktivan': g.is_active}
                      for g in ClubGuide.objects.filter(user=user).select_related('club')],
            'vodjenjeTura': [{'tura': g.tour.name, 'status': g.get_status_display(), 'prijavljeno': _dt(g.created_at)}
                             for g in TourGuide.objects.filter(user=user).select_related('tour').order_by('-created_at')],
        },
        'bedzevi': [{'naziv': b.badge.name, 'dodijeljen': _dt(b.awarded_at)}
                    for b in UserBadge.objects.filter(user=user).select_related('badge')],
        'postavkeObavjestenja': {c.label: mode_for(user, c.code) for c in categories_for(user)},
        'obavjestenjaUAplikaciji': [{'naslov': n.title, 'tekst': n.body, 'vrijeme': _dt(n.visible_at),
                                     'procitano': n.read_at is not None}
                                    for n in InAppNotification.objects.filter(user=user)[:500]],
        'evidencijaAktivnosti': [{'radnja': a.action, 'objekat': a.entity, 'id': a.entity_id, 'ip': a.ip,
                                  'vrijeme': _dt(a.created_at)}
                                 for a in AuditLog.objects.filter(user=user).order_by('-created_at')[:AUDIT_LIMIT]],
    }
