from django.db import models
from django.utils import timezone


class Forecast(models.Model):
    """Keš prognoze MET Norway za jednu lokaciju (koordinate zaokružene na 2 decimale, ~1 km).
    Dijele ga svi Gunicorn workeri; vanjski servis se zove najviše jednom do isteka (`expires_at`)."""
    lat = models.DecimalField(max_digits=5, decimal_places=2)
    lng = models.DecimalField(max_digits=5, decimal_places=2)
    series = models.JSONField(default=list)            # skraćena vremenska serija (weather/client.py)
    fetched_at = models.DateTimeField(null=True, blank=True)
    expires_at = models.DateTimeField(default=timezone.now)
    last_modified = models.CharField(max_length=40, blank=True)     # za If-Modified-Since
    retry_after = models.DateTimeField(null=True, blank=True)      # nakon greške: pauza prije novog pokušaja

    class Meta:
        db_table = 'weather_forecasts'
        constraints = [models.UniqueConstraint(fields=['lat', 'lng'], name='uniq_forecast_location')]
