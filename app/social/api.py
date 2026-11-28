"""Faza B: "Podijeli turu" u panelu admina društva. Samo čitanje; ništa se ne objavljuje automatski."""
from django.utils import timezone
from rest_framework import status
from rest_framework.response import Response

from panel import club_service
from panel.api_club import ClubAdminView

from . import services


class TourShareView(ClubAdminView):
    """Prijedlozi teksta po mreži i podaci za sliku kartice ture. Tuđa tura (drugo društvo) daje 404."""

    def get(self, request, club_pk, pk):
        tour = club_service.club_tour(self.club, pk)
        try:
            kit = services.share_kit(tour)
        except services.NotShareable as e:
            return Response({'detail': str(e)}, status=status.HTTP_400_BAD_REQUEST)
        f = kit['facts']
        return Response({
            'tour': {'id': tour.pk, 'name': f.name, 'startAt': tour.start_at.isoformat(), 'club': f.club, 'region': f.region,
                     'difficulty': {'code': tour.difficulty, 'label': tour.get_difficulty_display()},
                     'date': f.date, 'stats': f.stats, 'price': f.price, 'membersOnly': f.members_only},
            'url': services.tour_url(tour),
            'subject': kit['subject'],
            'posts': kit['posts'],
            'publicFrom': kit['publicFrom'].isoformat(),
            'publicNow': kit['publicFrom'] <= timezone.now(),
        })
