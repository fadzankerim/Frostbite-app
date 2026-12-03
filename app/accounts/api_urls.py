from django.urls import path

from . import api

app_name = 'api_auth'

urlpatterns = [
    path('csrf/', api.CsrfView.as_view(), name='csrf'),
    path('me/', api.MeView.as_view(), name='me'),
    path('login/', api.LoginView.as_view(), name='login'),
    path('logout/', api.LogoutView.as_view(), name='logout'),
    path('register/', api.RegisterView.as_view(), name='register'),
    path('password-reset/', api.PasswordResetRequestView.as_view(), name='password_reset'),
    path('google/start/', api.GoogleStartView.as_view(), name='google_start'),
    path('google/callback/', api.GoogleCallbackView.as_view(), name='google_callback'),
    path('password-reset/confirm/', api.PasswordResetConfirmView.as_view(), name='password_reset_confirm'),
]
