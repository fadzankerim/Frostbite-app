from django.urls import path

from profiles.api import TourParticipantsView

from . import api, api_hiker
from .gpx import tour_gpx
from .ics import tour_calendar

app_name = 'api_tours'

urlpatterns = [
    path('', api.TourListView.as_view(), name='list'),
    path('filters/', api.TourFiltersView.as_view(), name='filters'),
    path('stats/', api.TourStatsView.as_view(), name='stats'),
    path('<int:pk>/', api.TourDetailView.as_view(), name='detail'),
    path('<int:pk>/gpx/', tour_gpx, name='gpx'),
    path('<int:pk>/weather/', api.TourWeatherView.as_view(), name='weather'),
    path('<int:pk>/calendar.ics', tour_calendar, name='calendar'),
    path('<int:pk>/participants/', TourParticipantsView.as_view(), name='participants'),
    path('<int:pk>/register/', api_hiker.TourRegisterView.as_view(), name='register'),
    path('<int:pk>/offline/', api_hiker.OfflinePackageView.as_view(), name='offline'),
]
