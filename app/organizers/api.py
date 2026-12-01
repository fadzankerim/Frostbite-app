"""API samostalnih vodiča: /api/organizer/ (vlastiti zahtjev i profil) i /api/system/organizers/
(odluke sistemskog admina). Sistemski admin ne može biti organizator."""
from rest_framework import status
from rest_framework.response import Response

from frostbite.api import ApiView, IsHiker
from panel.api_system import SystemView
from profiles import people

from . import service as svc


def _errors(e):
    body = {'detail': str(e)}
    if e.errors:
        body['errors'] = {k: [x['message'] for x in v] for k, v in e.errors.items()}
    return Response(body, status=status.HTTP_400_BAD_REQUEST)


def payload(gp):
    if gp is None:
        return None
    return {
        'status': {'code': gp.status, 'label': gp.get_status_display()},
        'licenseNumber': gp.license_number, 'licenseIssuer': gp.license_issuer,
        'experienceYears': gp.experience_years, 'regions': gp.regions, 'aboutGuiding': gp.about_guiding,
        'paymentInfo': gp.payment_info, 'reason': gp.reason,
        'createdAt': gp.created_at.isoformat(), 'decidedAt': gp.decided_at.isoformat() if gp.decided_at else None,
    }


_FIELDS = {'licenseNumber': 'license_number', 'licenseIssuer': 'license_issuer', 'experienceYears': 'experience_years',
           'regions': 'regions', 'aboutGuiding': 'about_guiding', 'paymentInfo': 'payment_info'}


def _form_data(request):
    d = request.data if isinstance(request.data, dict) else {}
    out = {}
    for api, field in _FIELDS.items():
        v = d.get(api, '')
        out[field] = v if isinstance(v, (str, int)) and not isinstance(v, bool) else ''
    return out


def _map_errors(resp):
    inv = {v: k for k, v in _FIELDS.items()}
    if 'errors' in resp.data:
        resp.data['errors'] = {inv.get(k, k): v for k, v in resp.data['errors'].items()}
    return resp


class MyOrganizerView(ApiView):
    """GET: moj zahtjev/status (null ako ga nema). POST: novi zahtjev. PUT: izmjena (samo odobren)."""
    permission_classes = [IsHiker]

    def get(self, request):
        return Response({'profile': payload(svc.mine(request.user))})

    def post(self, request):
        try:
            gp = svc.submit(request._request, _form_data(request))
        except svc.OrganizerError as e:
            return _map_errors(_errors(e))
        return Response({'profile': payload(gp), 'detail': 'Zahtjev je poslan. Javićemo vam odluku.'},
                        status=status.HTTP_201_CREATED)

    def put(self, request):
        try:
            gp = svc.edit(request._request, _form_data(request))
        except svc.OrganizerError as e:
            return _map_errors(_errors(e))
        return Response({'profile': payload(gp), 'detail': 'Podaci su sačuvani.'})


def _row(gp, viewer):
    u = gp.user
    return {**payload(gp), 'id': gp.pk, 'actions': svc.available_actions(gp),
            'user': {'name': u.get_full_name(), 'email': u.email, 'person': people.person(u, viewer)}}


class OrganizersView(SystemView):
    def get(self, request):
        pending, other = svc.requests()
        return Response({'pending': [_row(g, request.user) for g in pending], 'other': [_row(g, request.user) for g in other]})


class OrganizerDecideView(SystemView):
    def post(self, request, pk):
        d = request.data if isinstance(request.data, dict) else {}
        try:
            gp = svc.decide(request._request, pk, d.get('action'), d.get('reason', ''))
        except svc.OrganizerError as e:
            return _errors(e)
        return Response({**_row(gp, request.user), 'detail': f'{gp.user.get_full_name()}: {gp.get_status_display().lower()}.'})
