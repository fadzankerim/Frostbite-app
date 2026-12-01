"""Domaćin ture (P34): društvo ili samostalni vodič (organizator). Jedno mjesto za pitanja
„ko upravlja turom“, „kako se zove domaćin“ i „gdje se tura uređuje“, da ostatak koda ne mora
znati koja je vrsta ture."""
from django.db.models import Q

from accounts.models import User
from clubs.models import Club


def visible_host():
    """Uslov za javne ture: odobreno društvo ili odobren, aktivan samostalni vodič."""
    from organizers.models import GuideProfile
    return (Q(club__status=Club.Status.APPROVED)
            | Q(club__isnull=True, organizer__is_active=True,
                organizer__guide_profile__status=GuideProfile.Status.APPROVED))


def managers(tour):
    """Ko upravlja turom: admini društva ili organizator (obavještenja i bedževi)."""
    if tour.club_id is None:
        return [tour.organizer] if tour.organizer_id else []
    return list(User.objects.filter(admin_of__club_id=tour.club_id))


def host(tour, viewer=None):
    """Domaćin za API: `club` ostaje {id, name} (id je null za turu organizatora), `organizer` je osoba."""
    from profiles.people import person
    return {
        'club': {'id': tour.club_id, 'name': tour.host_name},
        'organizer': person(tour.organizer, viewer) if tour.club_id is None and tour.organizer_id else None,
    }


def manage_path(tour):
    """Stranica za upravljanje turom u frontendu."""
    if tour.club_id is None:
        return f'/organizator/ture/{tour.pk}'
    return f'/upravljanje/{tour.club_id}/ture/{tour.pk}'
