"""API profila: vlastiti avatar i nivo, privatnost, suučesnici na turi i profili planinara (people.py)."""
from django.db import transaction
from django.http import Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from accounts.models import User
from audit.log import audit
from frostbite.api import ApiView, IsHiker
from panel.api_system import SystemView
from tours.models import Tour, TourFeedback, TourGuide
from tours.queries import public_tours

from . import about, avatars, fit, guide, levels, people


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


# --- javne recenzije vodiča (P36) ---------------------------------------------------------
class ReviewReportView(ApiView):
    """Vodič prijavljuje javnu recenziju sa svog profila (npr. uvredljiv ili netačan sadržaj).
    Odluku donosi sistemski admin; recenzija ostaje vidljiva dok je ne sakrije."""
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        fb = get_object_or_404(guide.public_reviews(request.user), pk=pk)
        if fb.reported_at is None:
            TourFeedback.objects.filter(pk=fb.pk).update(reported_at=timezone.now())
            audit(request._request, 'RECENZIJA_PRIJAVLJENA', 'tour_feedback', fb.pk)
        return Response({'detail': 'Recenzija je prijavljena sistemskom adminu.'})


def _review_row(fb, viewer):
    reg = fb.registration
    guides = [g.user for g in TourGuide.objects.filter(tour=reg.tour_id, status=TourGuide.Status.APPROVED).select_related('user')]
    return {
        'id': fb.pk, 'rating': fb.rating, 'comment': fb.comment, 'createdAt': fb.created_at.isoformat(),
        'tour': {'id': reg.tour_id, 'name': reg.tour.name},
        'author': people.person(reg.user, viewer),
        'guides': [people.person(g, viewer) for g in guides],
        'reported': fb.reported_at is not None, 'hidden': fb.hidden_at is not None,
    }


class SystemReviewsView(SystemView):
    """Javne recenzije: prvo prijavljene a nesakrivene, zatim posljednje objavljene."""

    def get(self, request):
        qs = (TourFeedback.objects.filter(public=True).exclude(comment='')
              .select_related('registration__user', 'registration__tour'))
        reported = list(qs.filter(reported_at__isnull=False, hidden_at__isnull=True).order_by('reported_at'))
        recent = list(qs.exclude(pk__in=[r.pk for r in reported]).order_by('-created_at')[:50])
        return Response({'reported': [_review_row(r, request.user) for r in reported],
                         'recent': [_review_row(r, request.user) for r in recent]})


class SystemReviewHideView(SystemView):
    def post(self, request, pk):
        hidden = request.data.get('hidden') if isinstance(request.data, dict) else None
        if not isinstance(hidden, bool):
            return Response({'detail': 'Neispravna vrijednost.'}, status=status.HTTP_400_BAD_REQUEST)
        fb = get_object_or_404(TourFeedback.objects.filter(public=True), pk=pk)
        TourFeedback.objects.filter(pk=fb.pk).update(hidden_at=timezone.now() if hidden else None,
                                                     hidden_by=request.user if hidden else None,
                                                     reported_at=None if not hidden else fb.reported_at)
        audit(request._request, 'RECENZIJA_SAKRIVENA' if hidden else 'RECENZIJA_VRACENA', 'tour_feedback', fb.pk)
        return Response({'detail': 'Recenzija je sakrivena.' if hidden else 'Recenzija je ponovo vidljiva.'})
