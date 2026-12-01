"""/api/organizer/ - samostalni vodič (P33; ture organizatora u P34)."""
from django.urls import path

from . import api

app_name = 'api_organizer'

urlpatterns = [
    path('profile/', api.MyOrganizerView.as_view(), name='profile'),
]
