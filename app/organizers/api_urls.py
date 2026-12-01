"""/api/organizer/ - samostalni vodič: zahtjev (P33) i vlastite ture (P34). Ture koriste iste view-ove
kao panel društva; `club_pk` je samo mjesto u potpisu (opseg je prijavljeni organizator)."""
from django.urls import path

from . import api

app_name = 'api_organizer'
X = {'club_pk': 0}

urlpatterns = [
    path('profile/', api.MyOrganizerView.as_view(), name='profile'),
    path('tours/', api.ToursView.as_view(), X, name='tours'),
    path('tours/<int:pk>/', api.TourView.as_view(), X, name='tour'),
    path('tours/<int:pk>/transition/', api.TourTransitionView.as_view(), X, name='transition'),
    path('tours/<int:pk>/weather/', api.TourWeatherView.as_view(), X, name='tour_weather'),
    path('tours/<int:pk>/share/', api.TourShareView.as_view(), X, name='tour_share'),
    path('tours/<int:pk>/payments/<int:reg_pk>/', api.PaymentView.as_view(), X, name='payment'),
    path('earnings/', api.EarningsView.as_view(), X, name='earnings'),
    path('calendar/', api.CalendarView.as_view(), X, name='calendar'),
    path('route-stats/', api.RouteStatsView.as_view(), X, name='route_stats'),
    path('trails/', api.TrailsView.as_view(), X, name='trails'),
    path('trails/<int:pk>/', api.TrailView.as_view(), X, name='trail'),
]
