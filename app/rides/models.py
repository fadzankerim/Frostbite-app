"""Dijeljenje prevoza među učesnicima ture (P29). Sve je privremeno: briše se dan nakon ture,
kad se tura otkaže ili kad vlasnik više nije na turi (rides/services.py, purge)."""
from django.conf import settings
from django.db import models
from django.db.models import Q

from tours.models import Tour


class Ride(models.Model):
    class Kind(models.TextChoices):
        OFFER = 'NUDIM', 'Nudim prevoz'
        NEED = 'TREBAM', 'Trebam prevoz'

    tour = models.ForeignKey(Tour, on_delete=models.CASCADE, related_name='rides')
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='rides')
    kind = models.CharField(max_length=6, choices=Kind.choices)
    from_place = models.CharField('odakle', max_length=80)
    depart_at = models.DateTimeField('polazak', null=True, blank=True)
    seats = models.PositiveSmallIntegerField('mjesta')          # slobodna mjesta (nudim) ili osoba (trebam)
    note = models.CharField('napomena', max_length=300, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'rides'
        ordering = ['created_at']
        constraints = [
            models.UniqueConstraint(fields=['tour', 'owner'], name='uniq_ride_per_tour_owner'),
            models.CheckConstraint(condition=Q(seats__gte=1) & Q(seats__lte=8), name='ride_seats_1_8'),
        ]


class RideJoin(models.Model):
    """Javljanje na oglas: na „nudim“ = traži mjesto; na „trebam“ = nudi da poveze autora."""
    class Status(models.TextChoices):
        PENDING = 'CEKA', 'Čeka odgovor'
        ACCEPTED = 'PRIHVACENO', 'Prihvaćeno'
        DECLINED = 'ODBIJENO', 'Odbijeno'

    ride = models.ForeignKey(Ride, on_delete=models.CASCADE, related_name='joins')
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='ride_joins')
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING)
    created_at = models.DateTimeField(auto_now_add=True)
    decided_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = 'ride_joins'
        ordering = ['created_at']
        constraints = [models.UniqueConstraint(fields=['ride', 'user'], name='uniq_ride_join')]


class RideMessage(models.Model):
    """Kratka poruka u dogovoru oko prevoza; vide je samo autor oglasa i prihvaćeni."""
    ride = models.ForeignKey(Ride, on_delete=models.CASCADE, related_name='messages')
    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='+')
    text = models.CharField(max_length=500)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'ride_messages'
        ordering = ['created_at']
