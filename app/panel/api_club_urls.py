from django.urls import path

from social import api as social_api

from . import api_club as api

app_name = 'api_manage'

urlpatterns = [
    path('', api.ManagedClubsView.as_view(), name='clubs'),
    path('<int:club_pk>/', api.DashboardView.as_view(), name='dashboard'),
    path('<int:club_pk>/profile/', api.ProfileView.as_view(), name='profile'),
    path('<int:club_pk>/avatar/', api.ClubAvatarView.as_view(), name='avatar'),
    path('<int:club_pk>/guides/', api.GuidesView.as_view(), name='guides'),
    path('<int:club_pk>/guides/<int:pk>/remove/', api.GuideRemoveView.as_view(), name='guide_remove'),
    path('<int:club_pk>/route-stats/', api.RouteStatsView.as_view(), name='route_stats'),
    path('<int:club_pk>/trails/', api.TrailsView.as_view(), name='trails'),
    path('<int:club_pk>/trails/<int:pk>/', api.TrailView.as_view(), name='trail'),
    path('<int:club_pk>/calendar/', api.CalendarView.as_view(), name='calendar'),
    path('<int:club_pk>/tours/', api.ToursView.as_view(), name='tours'),
    path('<int:club_pk>/tours/<int:pk>/', api.TourView.as_view(), name='tour'),
    path('<int:club_pk>/tours/<int:pk>/share/', social_api.TourShareView.as_view(), name='tour_share'),
    path('<int:club_pk>/tours/<int:pk>/weather/', api.TourWeatherView.as_view(), name='tour_weather'),
    path('<int:club_pk>/tours/<int:pk>/transition/', api.TourTransitionView.as_view(), name='transition'),
    path('<int:club_pk>/tours/<int:pk>/guides/assign/', api.GuideAssignView.as_view(), name='assign'),
    path('<int:club_pk>/tours/<int:pk>/guides/<int:app_pk>/decide/', api.GuideDecideView.as_view(), name='decide'),
    path('<int:club_pk>/members/', api.MembersView.as_view(), name='members'),
    path('<int:club_pk>/members/<int:pk>/decide/', api.MembershipDecideView.as_view(), name='member_decide'),
]
