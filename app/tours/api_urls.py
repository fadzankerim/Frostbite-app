from django.urls import path

from profiles.api import TourParticipantsView
from rides import api as rides_api

from . import api, api_hiker
from .gpx import tour_gpx
from .ics import tour_calendar
from .preview import tour_preview

app_name = 'api_tours'

urlpatterns = [
    path('', api.TourListView.as_view(), name='list'),
    path('filters/', api.TourFiltersView.as_view(), name='filters'),
    path('stats/', api.TourStatsView.as_view(), name='stats'),
    path('<int:pk>/', api.TourDetailView.as_view(), name='detail'),
    path('<int:pk>/gpx/', tour_gpx, name='gpx'),
    path('<int:pk>/weather/', api.TourWeatherView.as_view(), name='weather'),
    path('<int:pk>/calendar.ics', tour_calendar, name='calendar'),
    path('<int:pk>/preview/', tour_preview, name='preview'),
    path('<int:pk>/participants/', TourParticipantsView.as_view(), name='participants'),
    path('<int:pk>/register/', api_hiker.TourRegisterView.as_view(), name='register'),
    path('<int:pk>/offline/', api_hiker.OfflinePackageView.as_view(), name='offline'),
    path('<int:pk>/rides/', rides_api.RidesView.as_view(), name='rides'),
    path('<int:pk>/rides/<int:ride_pk>/', rides_api.RideView.as_view(), name='ride'),
    path('<int:pk>/rides/<int:ride_pk>/join/', rides_api.RideJoinView.as_view(), name='ride_join'),
    path('<int:pk>/rides/<int:ride_pk>/joins/<int:join_pk>/decide/', rides_api.RideDecideView.as_view(), name='ride_decide'),
    path('<int:pk>/rides/<int:ride_pk>/messages/', rides_api.RideMessagesView.as_view(), name='ride_messages'),
]
