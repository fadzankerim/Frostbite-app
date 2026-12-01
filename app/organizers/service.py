"""Zahtjev za samostalnog vodiča i odluka sistemskog admina (P33). Prava provjeravaju view-ovi."""
from django.db import transaction
from django.http import Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone

from audit.log import audit
from notifications import events as notifications

from .forms import OrganizerEditForm, OrganizerRequestForm
from .models import GuideProfile

S = GuideProfile.Status
# radnja -> (dozvoljeni statusi, novi status, audit akcija)
TRANSITIONS = {
    'approve': ([S.REQUESTED], S.APPROVED, 'ORGANIZATOR_ODOBREN'),
    'reject': ([S.REQUESTED], S.REJECTED, 'ORGANIZATOR_ODBIJEN'),
    'suspend': ([S.APPROVED], S.SUSPENDED, 'ORGANIZATOR_SUSPENDOVAN'),
    'reinstate': ([S.SUSPENDED], S.APPROVED, 'ORGANIZATOR_VRACEN'),
}
REASON_REQUIRED = {'reject', 'suspend'}
REASON_MAX = 300


class OrganizerError(Exception):
    """Radnja nije dozvoljena (poruka za korisnika); `errors` su greške forme po polju."""

    def __init__(self, message, errors=None):
        super().__init__(message)
        self.errors = errors


def mine(user):
    return GuideProfile.objects.filter(user=user).first()


def submit(request, data):
    """Novi zahtjev, ili ponovni nakon odbijanja. Na čekanju, odobren i suspendovan se ne mijenjaju ovdje."""
    user = request.user
    with transaction.atomic():
        current = GuideProfile.objects.select_for_update().filter(user=user).first()
        if current and current.status != S.REJECTED:
            raise OrganizerError({S.REQUESTED: 'Zahtjev je već poslan i čeka odluku.',
                                  S.APPROVED: 'Već ste samostalni vodič.',
                                  S.SUSPENDED: 'Status samostalnog vodiča je suspendovan. Obratite se podršci.'}[current.status])
        form = OrganizerRequestForm(data, instance=current or GuideProfile(user=user))
        if not form.is_valid():
            raise OrganizerError('Provjerite unesene podatke.', form.errors.get_json_data())
        gp = form.save(commit=False)
        gp.status, gp.reason, gp.decided_at, gp.decided_by = S.REQUESTED, '', None, None
        gp.save()
        notifications.organizer_requested(gp)
    audit(request, 'ORGANIZATOR_ZAHTJEV', 'guide_profile', gp.pk)
    return gp


def edit(request, data):
    """Odobren organizator mijenja iskustvo, regije, opis i način plaćanja (licenca ostaje)."""
    gp = GuideProfile.objects.filter(user=request.user, status=S.APPROVED).first()
    if gp is None:
        raise Http404
    form = OrganizerEditForm(data, instance=gp)
    if not form.is_valid():
        raise OrganizerError('Provjerite unesene podatke.', form.errors.get_json_data())
    form.save()
    audit(request, 'ORGANIZATOR_IZMJENA', 'guide_profile', gp.pk)
    return gp


def requests():
    qs = GuideProfile.objects.select_related('user', 'decided_by')
    return qs.filter(status=S.REQUESTED).order_by('created_at'), qs.exclude(status=S.REQUESTED).order_by('-decided_at')


def available_actions(gp):
    return [a for a, (allowed, *_r) in TRANSITIONS.items() if gp.status in allowed]


def decide(request, pk, action, reason=''):
    if action not in TRANSITIONS:
        raise Http404
    allowed, new, audit_action = TRANSITIONS[action]
    reason = (reason if isinstance(reason, str) else '').strip()
    if action in REASON_REQUIRED and not reason:
        raise OrganizerError('Upišite razlog (vidi ga podnosilac).')
    if len(reason) > REASON_MAX:
        raise OrganizerError(f'Razlog može imati najviše {REASON_MAX} znakova.')
    with transaction.atomic():
        gp = get_object_or_404(GuideProfile.objects.select_for_update().select_related('user'), pk=pk)
        if gp.status not in allowed:
            raise OrganizerError('Ova promjena statusa nije dozvoljena.')
        gp.status, gp.reason = new, reason
        gp.decided_at, gp.decided_by = timezone.now(), request.user
        gp.save(update_fields=['status', 'reason', 'decided_at', 'decided_by'])
        notifications.organizer_decided(gp, action)
    audit(request, audit_action, 'guide_profile', gp.pk, details=f'korisnik={gp.user_id}')
    return gp
