"""Offline paket ture (P28): ono što planinaru i vodiču treba na terenu bez signala.

Paket sadrži samo podatke o turi (naziv, termin, mjesto polaska i koordinate, ruta, profil visine,
oprema, vodiči imenom kao na javnoj stranici, prognoza u trenutku čuvanja). Nema ničega o
učesnicima ni prijavi (ni QR koda): pregledač ga čuva u kešu (Cache Storage), a pravilo projekta
je da u trajnoj memoriji pregledača nema ličnih podataka. QR kod korisnik sam sačuva kao sliku.

Paket dobija samo ko ide na turu (aktivna prijava ili lista čekanja) ili je vodi (odobren vodič),
dok tura nije otkazana i do dana nakon završetka. Ostali dobijaju 404, kao za nepostojeću turu.
"""
from datetime import timedelta

from django.http import Http404
from django.utils import timezone

from terrain.services import elevation_for
from weather.services import tour_weather

from .models import Tour, TourGuide, TourRegistration
from .services import ACTIVE

KEEP_AFTER = timedelta(days=1)


def expires_at(tour):
    return tour.start_at + timedelta(hours=float(tour.duration_h)) + KEEP_AFTER


def _allowed(user, tour):
    return (TourRegistration.objects.filter(tour=tour, user=user, status__in=ACTIVE).exists()
            or TourGuide.objects.filter(tour=tour, user=user, status=TourGuide.Status.APPROVED).exists())


def package(user, pk, now=None):
    now = now or timezone.now()
    tour = (Tour.objects.select_related('club', 'organizer')
            .filter(pk=pk, status__in=(Tour.Status.PUBLISHED, Tour.Status.CLOSED)).first())
    if tour is None or expires_at(tour) < now or not _allowed(user, tour):
        raise Http404
    route = tour.route if isinstance(tour.route, list) and len(tour.route) >= 2 else []
    guides = (TourGuide.objects.filter(tour=tour, status=TourGuide.Status.APPROVED)
              .select_related('user').order_by('user__last_name'))
    return {
        'id': tour.pk,
        'name': tour.name,
        'club': tour.host_name,
        'region': tour.region,
        'startAt': tour.start_at.isoformat(),
        'durationH': float(tour.duration_h),
        'difficulty': {'code': tour.difficulty, 'label': tour.get_difficulty_display()},
        'lengthKm': float(tour.length_km),
        'elevationGainM': tour.elevation_gain_m,
        'meetingPoint': tour.meeting_point,
        'start': [float(c) for c in route[0]] if route else None,
        'route': [[float(a), float(b)] for a, b in route],
        'elevation': elevation_for(tour),
        'requiredEquipment': tour.required_equipment,
        'guides': [g.user.get_full_name() for g in guides],
        'weather': tour_weather(tour, now),
        'savedAt': now.isoformat(),
        'expiresAt': expires_at(tour).isoformat(),
    }
