from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.db.models import F, Q
from django.utils import timezone

from clubs.models import Club


MAX_ROUTE_POINTS = 500


def validate_route(value):
    """Ruta je lista tačaka [geografska širina, geografska dužina]. Strogo provjeravana jer se
    prikazuje u pregledniku: samo brojevi u ispravnom opsegu, bez ikakvog teksta."""
    if value in (None, []):
        return
    if not isinstance(value, list) or len(value) > MAX_ROUTE_POINTS:
        raise ValidationError(f'Ruta mora biti lista od najviše {MAX_ROUTE_POINTS} tačaka.')
    if len(value) == 1:
        raise ValidationError('Ruta mora imati najmanje dvije tačke.')
    for point in value:
        if (not isinstance(point, list) or len(point) != 2
                or not all(isinstance(c, (int, float)) and not isinstance(c, bool) for c in point)):
            raise ValidationError('Svaka tačka rute mora biti par brojeva [širina, dužina].')
        lat, lng = point
        if not (-90 <= lat <= 90 and -180 <= lng <= 180):
            raise ValidationError('Koordinate rute su izvan dozvoljenog opsega.')


class Tour(models.Model):
    class Status(models.TextChoices):
        DRAFT = 'NACRT', 'Nacrt'
        PUBLISHED = 'OBJAVLJENA', 'Objavljena'
        CLOSED = 'PRIJAVE_ZATVORENE', 'Prijave zatvorene'
        DONE = 'ODRZANA', 'Održana'
        CANCELLED = 'OTKAZANA', 'Otkazana'

    class Difficulty(models.TextChoices):
        EASY = 'LAKA', 'Laka'
        MEDIUM = 'SREDNJA', 'Srednja'
        HARD = 'TESKA', 'Teška'
        VERY_HARD = 'VRLO_TESKA', 'Vrlo teška'

    # domaćin ture: društvo ILI samostalni vodič (organizer, P34) - tačno jedno od ta dva
    club = models.ForeignKey(Club, on_delete=models.PROTECT, related_name='tours', null=True, blank=True)
    organizer = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name='organized_tours',
                                  null=True, blank=True)
    name = models.CharField('naziv', max_length=150)
    description = models.TextField('opis', max_length=4000, blank=True)
    region = models.CharField('regija', max_length=80, blank=True)
    start_at = models.DateTimeField('datum i vrijeme polaska')
    meeting_point = models.CharField('mjesto polaska', max_length=200)
    difficulty = models.CharField('težina', max_length=10, choices=Difficulty.choices)
    length_km = models.DecimalField('dužina (km)', max_digits=5, decimal_places=1,
                                    validators=[MinValueValidator(0), MaxValueValidator(500)])
    elevation_gain_m = models.PositiveIntegerField('visinska razlika (m)', validators=[MaxValueValidator(9000)])
    duration_h = models.DecimalField('trajanje (h)', max_digits=4, decimal_places=1,
                                     validators=[MinValueValidator(0), MaxValueValidator(240)])
    max_participants = models.PositiveSmallIntegerField('maks. broj učesnika',
                                                        validators=[MinValueValidator(1), MaxValueValidator(500)])
    price = models.DecimalField('cijena (KM)', max_digits=7, decimal_places=2, default=0,
                                validators=[MinValueValidator(0)])
    members_only = models.BooleanField('samo za članove', default=False)
    registration_deadline = models.DateTimeField('rok prijave')
    required_equipment = models.TextField('potrebna oprema', max_length=1000, blank=True)
    route = models.JSONField('ruta', default=list, blank=True, validators=[validate_route])
    # visinski podaci izračunati iz rute pri čuvanju (terrain/services.py); {} dok nisu izračunati
    terrain = models.JSONField('visinski podaci', default=dict, blank=True, editable=False)
    status = models.CharField(max_length=17, choices=Status.choices, default=Status.DRAFT)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name='+')
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'tours'
        ordering = ['start_at']
        # javne liste (tours/queries.py: public_tours) filtriraju po statusu i periodu polaska
        indexes = [models.Index(fields=['status', 'start_at'], name='tour_status_start')]
        constraints = [
            models.CheckConstraint(condition=Q(max_participants__gte=1), name='tour_max_participants_pos'),
            models.CheckConstraint(condition=Q(price__gte=0), name='tour_price_nonneg'),
            models.CheckConstraint(condition=Q(registration_deadline__lte=F('start_at')), name='tour_deadline_before_start'),
            models.CheckConstraint(condition=(Q(club__isnull=False, organizer__isnull=True)
                                              | Q(club__isnull=True, organizer__isnull=False)), name='tour_one_host'),
        ]

    def __str__(self):
        return self.name

    @property
    def is_solo(self):
        """Tura samostalnog vodiča (bez društva)."""
        return self.club_id is None

    @property
    def host_name(self):
        """Naziv društva, ili ime organizatora u obliku „Ime P.“ (kao na javnom profilu)."""
        if self.club_id is not None:
            return self.club.name
        u = self.organizer
        last = u.last_name.strip()
        return f'{u.first_name.strip()} {last[0]}.' if last else u.first_name.strip()


class TourGuide(models.Model):
    class Status(models.TextChoices):
        APPLIED = 'PRIJAVIO_SE', 'Prijavio se'
        APPROVED = 'ODOBREN', 'Odobren'
        REJECTED = 'ODBIJEN', 'Odbijen'

    tour = models.ForeignKey(Tour, on_delete=models.PROTECT, related_name='guide_assignments')
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name='guide_assignments')
    status = models.CharField(max_length=11, choices=Status.choices, default=Status.APPLIED)
    created_at = models.DateTimeField(default=timezone.now)
    decided_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = 'tour_guides'
        constraints = [models.UniqueConstraint(fields=['tour', 'user'], name='uniq_tour_guide')]


class TourRegistration(models.Model):
    class Status(models.TextChoices):
        REGISTERED = 'PRIJAVLJEN', 'Prijavljen'
        WAITLIST = 'NA_LISTI_CEKANJA', 'Na listi čekanja'
        CANCELLED = 'ODJAVLJEN', 'Odjavljen'

    class Attendance(models.TextChoices):
        PRESENT = 'PRISUSTVOVAO', 'Prisustvovao'
        ABSENT = 'NIJE_DOSAO', 'Nije došao'

    tour = models.ForeignKey(Tour, on_delete=models.PROTECT, related_name='registrations')
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name='tour_registrations')
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.REGISTERED)
    attendance = models.CharField(max_length=12, choices=Attendance.choices, blank=True)
    # odakle je prijava došla (tours/sources.py); prazno = direktno; samo za zbirnu analitiku društva
    source = models.CharField('izvor', max_length=12, blank=True)
    # evidencija uplate (P35): plaćanje je van aplikacije, organizator samo bilježi ko je platio
    paid_at = models.DateTimeField('plaćeno', null=True, blank=True)
    paid_amount = models.DecimalField('iznos (KM)', max_digits=7, decimal_places=2, null=True, blank=True)
    payment_note = models.CharField('napomena o uplati', max_length=120, blank=True)
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'tour_registrations'
        ordering = ['created_at']
        # broj zauzetih mjesta i spiskovi učesnika: prijave ture po statusu
        indexes = [models.Index(fields=['tour', 'status'], name='registration_tour_status')]
        constraints = [
            # korisnik može imati najviše jednu aktivnu prijavu na istu turu
            models.UniqueConstraint(fields=['tour', 'user'], condition=~Q(status='ODJAVLJEN'),
                                    name='uniq_active_registration'),
            models.CheckConstraint(condition=Q(paid_amount__isnull=True) | Q(paid_amount__gte=0),
                                   name='registration_paid_nonneg'),
        ]


class TourReport(models.Model):
    tour = models.OneToOneField(Tour, on_delete=models.PROTECT, related_name='report')
    guide = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name='+')
    text = models.TextField('izvještaj', max_length=4000)
    attendees_count = models.PositiveSmallIntegerField('broj prisutnih')
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = 'tour_reports'


class TourFeedback(models.Model):
    """Ocjena ture nakon povratka (tours/feedback.py). Vezana je za prijavu, pa je može dati samo
    prisutni učesnik, i to jednom. Admin društva je vidi uvijek bez imena. Uz izričit pristanak
    (`public`) komentar postaje javna recenzija na profilu vodiča (P36); sistemski admin je može
    sakriti (`hidden_at`), a vodič prijaviti (`reported_at`)."""
    class Perceived(models.TextChoices):
        EASIER = 'LAKSA', 'Lakša nego navedeno'
        AS_STATED = 'TACNA', 'Kao što je navedeno'
        HARDER = 'TEZA', 'Teža nego navedeno'

    registration = models.OneToOneField(TourRegistration, on_delete=models.CASCADE, related_name='feedback')
    rating = models.PositiveSmallIntegerField('ocjena', validators=[MinValueValidator(1), MaxValueValidator(5)])
    # težina po osjećaju učesnika u odnosu na navedenu (P24); služi za kalibraciju prijedloga težine
    perceived_difficulty = models.CharField('težina po osjećaju', max_length=5, choices=Perceived.choices, blank=True)
    comment = models.TextField('komentar', max_length=1000, blank=True)
    public = models.BooleanField('javno na profilu vodiča', default=False)
    reported_at = models.DateTimeField('prijavljeno', null=True, blank=True)
    hidden_at = models.DateTimeField('sakriveno', null=True, blank=True)
    hidden_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, null=True, blank=True, related_name='+')
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'tour_feedback'
        constraints = [
            models.CheckConstraint(condition=Q(rating__gte=1) & Q(rating__lte=5), name='tour_feedback_rating_1_5'),
        ]
