from django.contrib.auth.base_user import AbstractBaseUser, BaseUserManager
from django.contrib.sessions.base_session import AbstractBaseSession
from django.db import models
from django.utils import timezone


class UserManager(BaseUserManager):
    use_in_migrations = True

    def _create(self, email, password, **fields):
        if not email:
            raise ValueError('Email je obavezan.')
        user = self.model(email=self.normalize_email(email).lower(), **fields)
        user.set_password(password)
        user.full_clean(exclude=['password'])
        user.save(using=self._db)
        return user

    def create_user(self, email, password, **fields):
        fields['is_system_admin'] = False
        return self._create(email, password, **fields)

    def create_system_admin(self, email, password, **fields):
        """Sistemski admin se kreira samo iz komandne linije (manage.py create_system_admin)."""
        fields['is_system_admin'] = True
        return self._create(email, password, **fields)


class User(AbstractBaseUser):
    """Korisnički nalog (tabela users). Uloge vodiča i admina društva proizlaze iz tabela
    club_guides i club_admins, a ne iz polja na korisniku."""

    email = models.EmailField('email', max_length=254, unique=True)
    first_name = models.CharField('ime', max_length=60)
    last_name = models.CharField('prezime', max_length=60)
    phone = models.CharField('telefon', max_length=30, blank=True)
    emergency_contact_name = models.CharField('hitni kontakt (ime)', max_length=120, blank=True)
    emergency_contact_phone = models.CharField('hitni kontakt (telefon)', max_length=30, blank=True)
    health_notes = models.TextField('zdravstvene napomene', max_length=1000, blank=True)
    # izričita saglasnost za zdravstvene napomene (posebna kategorija podataka); bez nje napomena ne postoji
    health_consent_at = models.DateTimeField(null=True, blank=True)

    is_system_admin = models.BooleanField(default=False)
    is_active = models.BooleanField('aktivan', default=True)   # False = BLOKIRAN
    date_joined = models.DateTimeField(default=timezone.now)

    failed_login_count = models.PositiveSmallIntegerField(default=0)
    locked_until = models.DateTimeField(null=True, blank=True)
    # nalog obrisan na zahtjev korisnika (accounts/deletion.py): lični podaci su anonimizovani
    deleted_at = models.DateTimeField(null=True, blank=True)
    # profil planinara (profiles/): crtani avatar iz kataloga i vidljivost suučesnicima
    avatar = models.CharField('avatar', max_length=30, default='frosti')
    profile_public = models.BooleanField('javni profil', default=True)
    # „O meni“ na javnom profilu (P32); prikazuje se samo kao tekst
    bio = models.CharField('o meni', max_length=500, blank=True)
    city = models.CharField('grad', max_length=80, blank=True)
    social = models.JSONField('mreže', default=dict, blank=True)          # profiles/about.py: samo provjereni https linkovi
    show_clubs = models.BooleanField('prikaži članstva na profilu', default=False)
    # onboarding „Prvi uspon“ (P39): dok je prazno, frontend vodi korisnika na /dobrodosli
    onboarded_at = models.DateTimeField(null=True, blank=True)

    objects = UserManager()

    USERNAME_FIELD = 'email'
    EMAIL_FIELD = 'email'
    REQUIRED_FIELDS = ['first_name', 'last_name']

    class Meta:
        db_table = 'users'
        verbose_name = 'korisnik'
        verbose_name_plural = 'korisnici'

    def __str__(self):
        return self.get_full_name()

    def get_full_name(self):
        return f'{self.first_name} {self.last_name}'.strip()

    def get_short_name(self):
        return self.first_name

    def is_locked(self, now=None):
        return self.locked_until is not None and self.locked_until > (now or timezone.now())


class PasswordResetCode(models.Model):
    """Jednokratni kod za obnavljanje lozinke (accounts/password_reset.py). Kod ide emailom; u bazi je
    samo HMAC koda. Nema tokena u URL-u (handoff 5.3): korisnik kod upisuje u formu."""
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='+')
    code_hash = models.CharField(max_length=64)
    created_at = models.DateTimeField(default=timezone.now)
    expires_at = models.DateTimeField()
    attempts = models.PositiveSmallIntegerField(default=0)
    used_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = 'password_reset_codes'
        indexes = [models.Index(fields=['user', 'created_at'], name='reset_user_created')]


class SocialIdentity(models.Model):
    """Vanjski identitet za prijavu (accounts/google.py). Veže se na stalni `sub` provajdera, ne na
    email: email na Google nalogu se može promijeniti ili preći na drugu osobu."""

    class Provider(models.TextChoices):
        GOOGLE = 'google', 'Google'

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='social_identities')
    provider = models.CharField(max_length=20, choices=Provider.choices)
    subject = models.CharField(max_length=255)
    email_at_link = models.EmailField(max_length=254, blank=True)
    created_at = models.DateTimeField(default=timezone.now)
    last_used_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = 'social_identities'
        constraints = [
            models.UniqueConstraint(fields=['provider', 'subject'], name='social_provider_subject'),
            # jedan Google nalog po korisniku (jednostavnije povezivanje i odvezivanje)
            models.UniqueConstraint(fields=['user', 'provider'], name='social_user_provider'),
        ]


class UserSession(AbstractBaseSession):
    """Sesija s kolonom user_id (accounts/session_store.py). Blokiranje naloga briše sve sesije
    korisnika jednim upitom po indeksu, umjesto dekodiranja svih sesija u bazi."""
    user_id = models.BigIntegerField(null=True, db_index=True)

    class Meta:
        db_table = 'user_sessions'

    @classmethod
    def get_session_store_class(cls):
        from .session_store import SessionStore
        return SessionStore
