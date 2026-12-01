"""API profila: vlastiti avatar i nivo, privatnost, suučesnici na turi i profili planinara (people.py)."""
from django.db import transaction
from django.http import Http404
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from accounts.models import User
from audit.log import audit
from frostbite.api import ApiView, IsHiker
from tours.models import Tour
from tours.queries import public_tours

from . import about, avatars, fit, levels, people


def _avatar_payload(user):
    lvl = levels.user_level(user)
    return {
        'avatar': avatars.shown(user.avatar, avatars.HIKER_BY_CODE, avatars.DEFAULT_HIKER),
        'level': lvl,
        'catalog': avatars.catalog(avatars.HIKER, lvl['level']),
    }


class MyAvatarView(ApiView):
    """GET: nivo, iskustvo i katalog avatara (otključani po nivou). PUT {"avatar": kod}."""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(_avatar_payload(request.user))

    def put(self, request):
        code = request.data.get('avatar') if isinstance(request.data, dict) else None
        item = avatars.HIKER_BY_CODE.get(code) if isinstance(code, str) else None
        if item is None:
            return Response({'detail': 'Nepoznat avatar.'}, status=status.HTTP_400_BAD_REQUEST)
        lvl = levels.user_level(request.user)
        if lvl['level'] < item.level:
            return Response({'detail': f'Avatar „{item.name}“ se otključava na nivou {item.level}.'},
                            status=status.HTTP_400_BAD_REQUEST)
        with transaction.atomic():
            User.objects.filter(pk=request.user.pk).update(avatar=item.code)
        request.user.avatar = item.code
        audit(request._request, 'PROFIL_AVATAR', 'user', request.user.pk, details=item.code)
        return Response({**_avatar_payload(request.user), 'detail': f'Avatar je promijenjen: {item.name}.'})


class MyPrivacyView(ApiView):
    """GET/PUT {"profilePublic": bool}: da li prijavljeni korisnici vide moj profil.
    Profil vodiča je uvijek javan (`locked`), pa se ne može sakriti."""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response({'profilePublic': request.user.profile_public, 'locked': people.is_public_guide(request.user)})

    def put(self, request):
        value = request.data.get('profilePublic') if isinstance(request.data, dict) else None
        if not isinstance(value, bool):
            return Response({'detail': 'Neispravna vrijednost.'}, status=status.HTTP_400_BAD_REQUEST)
        if not value and people.is_public_guide(request.user):
            return Response({'detail': 'Profil vodiča je javan i ne može se sakriti.'}, status=status.HTTP_400_BAD_REQUEST)
        User.objects.filter(pk=request.user.pk).update(profile_public=value)
        audit(request._request, 'PROFIL_VIDLJIV' if value else 'PROFIL_SKRIVEN', 'user', request.user.pk)
        return Response({'profilePublic': value, 'locked': False,
                         'detail': 'Profil je vidljiv prijavljenim korisnicima.' if value else 'Profil je skriven: na spiskovima ste anonimni.'})


class MyAboutView(ApiView):
    """GET/PUT „O meni“ za javni profil: {bio, city, social{instagram,facebook,strava,website}, showClubs}."""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(about.payload(request.user))

    def put(self, request):
        data = request.data if isinstance(request.data, dict) else {}
        values, errors = about.clean(data)
        if errors:
            return Response({'errors': errors}, status=status.HTTP_400_BAD_REQUEST)
        User.objects.filter(pk=request.user.pk).update(**values)
        request.user.refresh_from_db()
        audit(request._request, 'PROFIL_O_MENI', 'user', request.user.pk)
        return Response({**about.payload(request.user), 'detail': 'Profil je sačuvan.'})


class TourParticipantsView(ApiView):
    """Ko ide na turu: samo za suučesnike (aktivna prijava na istu turu) i vodiča ture; ostali 404."""
    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        tour = get_object_or_404(Tour.objects.exclude(status=Tour.Status.DRAFT), pk=pk)
        if not people.can_see_participants(request.user, tour):
            raise Http404
        return Response(people.participants(request.user, tour))


class HikerProfileView(ApiView):
    """Profil korisnika: sam sebi, prijavljenom korisniku ako profil nije skriven, a vodiču uvijek. Inače 404."""
    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        return Response(people.profile(request.user, people.visible_profile(request.user, pk)))


class MyTourFitView(ApiView):
    """„Prikladno za mene“ (profiles/fit.py): za svaku javnu turu oznaka u zoni / izazov iz vlastitog
    iskustva. Samo za prijavljenog planinara i samo za njega; javni API tura ostaje isti za sve."""
    permission_classes = [IsHiker]

    def get(self, request):
        exp = fit.experience(request.user)
        tours = {} if exp is None else {
            str(t.pk): fit.assess(t, exp)
            for t in public_tours().select_related(None).only('pk', 'difficulty', 'elevation_gain_m', 'length_km', 'duration_h')}
        return Response({'experience': exp, 'tours': tours})
