from django.urls import path

from organizers import api as organizers_api
from profiles import api as profiles_api

from . import api_system as api

app_name = 'api_system'

urlpatterns = [
    path('', api.DashboardView.as_view(), name='dashboard'),
    path('clubs/', api.ClubsView.as_view(), name='clubs'),
    path('clubs/<int:pk>/decide/', api.ClubDecideView.as_view(), name='club_decide'),
    path('organizers/', organizers_api.OrganizersView.as_view(), name='organizers'),
    path('organizers/<int:pk>/decide/', organizers_api.OrganizerDecideView.as_view(), name='organizer_decide'),
    path('reviews/', profiles_api.SystemReviewsView.as_view(), name='reviews'),
    path('reviews/<int:pk>/hide/', profiles_api.SystemReviewHideView.as_view(), name='review_hide'),
    path('users/', api.UsersView.as_view(), name='users'),
    path('users/<int:pk>/toggle/', api.UserToggleView.as_view(), name='user_toggle'),
    path('audit/', api.AuditView.as_view(), name='audit'),
]
