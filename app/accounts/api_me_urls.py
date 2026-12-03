"""/api/me/ - podaci i radnje prijavljenog korisnika."""
from django.urls import path

from badges import api as badges_api
from clubs import api as clubs_api
from notifications import api as notifications_api
from profiles import api as profiles_api
from tours import api_hiker

from . import api

app_name = 'api_me'

urlpatterns = [
    path('profile/', api.ProfileView.as_view(), name='profile'),
    path('password/', api.PasswordChangeView.as_view(), name='password'),
    path('password/set/', api.PasswordSetView.as_view(), name='password_set'),
    path('export/', api.ExportView.as_view(), name='export'),
    path('delete/', api.DeleteAccountView.as_view(), name='delete'),
    path('onboarding/', api.OnboardingView.as_view(), name='onboarding'),
    path('google/link/', api.GoogleLinkView.as_view(), name='google_link'),
    path('google/unlink/', api.GoogleUnlinkView.as_view(), name='google_unlink'),
    path('avatar/', profiles_api.MyAvatarView.as_view(), name='avatar'),
    path('privacy/', profiles_api.MyPrivacyView.as_view(), name='privacy'),
    path('about/', profiles_api.MyAboutView.as_view(), name='about'),
    path('reviews/<int:pk>/report/', profiles_api.ReviewReportView.as_view(), name='review_report'),
    path('tour-fit/', profiles_api.MyTourFitView.as_view(), name='tour_fit'),
    path('registrations/', api_hiker.MyRegistrationsView.as_view(), name='registrations'),
    path('registrations/<int:pk>/cancel/', api_hiker.CancelRegistrationView.as_view(), name='cancel'),
    path('registrations/<int:pk>/feedback/', api_hiker.FeedbackView.as_view(), name='feedback'),
    path('memberships/', clubs_api.MyMembershipsView.as_view(), name='memberships'),
    path('notifications/', notifications_api.PreferencesView.as_view(), name='notifications'),
    path('inbox/', notifications_api.InboxView.as_view(), name='inbox'),
    path('inbox/read/', notifications_api.InboxReadView.as_view(), name='inbox_read'),
    path('badges/', badges_api.MyBadgesView.as_view(), name='badges'),
    path('badges/seen/', badges_api.MyBadgesSeenView.as_view(), name='badges_seen'),
]
