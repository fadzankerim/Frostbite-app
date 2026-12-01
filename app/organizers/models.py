"""Samostalni vodič (organizator vlastitih tura bez društva), odluka vlasnika 01.12.2026.

Korisnik šalje zahtjev s podacima o licenci i iskustvu, a sistemski admin ga odobrava (isto kao
registraciju društva). Tek odobren organizator može praviti vlastite ture (P34). Plaćanje je van
aplikacije; `payment_info` (npr. „gotovina na polasku“) vide samo prijavljeni na njegovu turu.
"""
from django.conf import settings
from django.db import models


class GuideProfile(models.Model):
    class Status(models.TextChoices):
        REQUESTED = 'ZAHTJEV', 'Zahtjev'
        APPROVED = 'ODOBREN', 'Odobren'
        REJECTED = 'ODBIJEN', 'Odbijen'
        SUSPENDED = 'SUSPENDOVAN', 'Suspendovan'

    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name='guide_profile')
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.REQUESTED)
    license_number = models.CharField('broj licence', max_length=40)
    license_issuer = models.CharField('izdavalac licence', max_length=120)
    experience_years = models.PositiveSmallIntegerField('godine iskustva')
    regions = models.CharField('regije', max_length=200, blank=True)
    about_guiding = models.CharField('o vođenju', max_length=1000, blank=True)
    payment_info = models.CharField('način plaćanja', max_length=300, blank=True)
    reason = models.CharField('razlog odluke', max_length=300, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    decided_at = models.DateTimeField(null=True, blank=True)
    decided_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, null=True, blank=True, related_name='+')

    class Meta:
        db_table = 'guide_profiles'
        constraints = [models.CheckConstraint(condition=models.Q(experience_years__lte=70), name='guide_profile_experience_max')]

    def __str__(self):
        return f'{self.user} ({self.status})'
