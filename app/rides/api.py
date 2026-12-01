"""API dijeljenja prevoza (/api/tours/<tura>/rides/...). Pravila su u rides/services.py; sve što
nije za korisnika (tuđa tura, oglas izvan ture) daje 404."""
from rest_framework import status
from rest_framework.response import Response

from frostbite.api import ApiView, IsHiker

from . import services


def _body(request):
    return request.data if isinstance(request.data, dict) else {}


def _err(e):
    return Response({'detail': str(e)}, status=status.HTTP_400_BAD_REQUEST)


class RidesView(ApiView):
    permission_classes = [IsHiker]

    def get(self, request, pk):
        return Response(services.listing(request.user, pk))

    def post(self, request, pk):
        try:
            services.create(request.user, pk, _body(request))
        except services.RideError as e:
            return _err(e)
        return Response({'detail': 'Oglas je objavljen. Vide ga samo učesnici i vodič ture.'}, status=status.HTTP_201_CREATED)


class RideView(ApiView):
    permission_classes = [IsHiker]

    def delete(self, request, pk, ride_pk):
        services.remove(request.user, pk, ride_pk)
        return Response({'detail': 'Oglas je uklonjen.'})


class RideJoinView(ApiView):
    permission_classes = [IsHiker]

    def post(self, request, pk, ride_pk):
        try:
            services.join(request.user, pk, ride_pk)
        except services.RideError as e:
            return _err(e)
        return Response({'detail': 'Javili ste se. Autor oglasa će odgovoriti u aplikaciji.'})

    def delete(self, request, pk, ride_pk):
        services.withdraw(request.user, pk, ride_pk)
        return Response({'detail': 'Javljanje je povučeno.'})


class RideDecideView(ApiView):
    permission_classes = [IsHiker]

    def post(self, request, pk, ride_pk, join_pk):
        try:
            j = services.decide(request.user, pk, ride_pk, join_pk, _body(request).get('accept'))
        except services.RideError as e:
            return _err(e)
        return Response({'detail': 'Prihvaćeno.' if j.status == j.Status.ACCEPTED else 'Odbijeno.'})


class RideMessagesView(ApiView):
    permission_classes = [IsHiker]

    def post(self, request, pk, ride_pk):
        try:
            services.post_message(request.user, pk, ride_pk, _body(request).get('text'))
        except services.RideError as e:
            return _err(e)
        return Response({'detail': 'Poruka je poslana.'}, status=status.HTTP_201_CREATED)
