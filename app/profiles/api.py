"""API profila: vlastiti avatar i nivo (/api/me/avatar/)."""
from django.db import transaction
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from accounts.models import User
from audit.log import audit
from frostbite.api import ApiView

from . import avatars, levels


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
