from .models import Club, ClubAdmin, ClubGuide


def approved_clubs():
    return Club.objects.filter(status=Club.Status.APPROVED)


def staff_role(user, club):
    """Uloga korisnika u društvu mimo članstva: 'vodic' (aktivan vodič društva), 'admin' ili None.
    Vodič i admin već pripadaju društvu, pa im ne treba zahtjev za članstvo i mogu na ture
    "samo za članove" tog društva."""
    if not user.is_authenticated or club is None:
        return None
    if ClubGuide.objects.filter(club=club, user=user, is_active=True).exists():
        return 'vodic'
    if ClubAdmin.objects.filter(club=club, user=user).exists():
        return 'admin'
    return None
