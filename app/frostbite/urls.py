"""Django služi samo JSON API (/api/). Interfejs je React aplikacija (frontend/), koju servira Nginx."""
from django.urls import include, path

from accounts.api import LegalView
from profiles.api import HikerProfileView

from .seo import robots_txt, sitemap_xml
from .views import health

urlpatterns = [
    path('api/health/', health, name='api_health'),
    # Nginx ih služi na /robots.txt i /sitemap.xml
    path('api/seo/robots.txt', robots_txt, name='api_robots'),
    path('api/seo/sitemap.xml', sitemap_xml, name='api_sitemap'),
    path('api/auth/', include('accounts.api_urls')),
    path('api/legal/', LegalView.as_view(), name='api_legal'),
    path('api/tours/', include('tours.api_urls')),
    path('api/clubs/', include('clubs.api_urls')),
    path('api/selection/', include('tours.api_selection_urls')),
    path('api/notifications/', include('notifications.api_urls')),
    path('api/badges/', include('badges.api_urls')),
    path('api/me/', include('accounts.api_me_urls')),
    path('api/hikers/<int:pk>/', HikerProfileView.as_view(), name='api_hiker_profile'),
    path('api/guide/', include('panel.api_guide_urls')),
    path('api/manage/', include('panel.api_club_urls')),
    path('api/system/', include('panel.api_system_urls')),
    path('api/organizer/', include('organizers.api_urls')),
]

handler400 = 'frostbite.views.bad_request'
handler403 = 'frostbite.views.permission_denied'
handler404 = 'frostbite.views.not_found'
handler500 = 'frostbite.views.server_error'
