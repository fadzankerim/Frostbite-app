"""Validatori lozinke s porukama na bosanskom. Logika je Djangova; Django nema bosanske prevode
ovih poruka, pa bi korisnik inače dobio engleski tekst (registracija, promjena i obnova lozinke)."""
from django.contrib.auth import password_validation as dj


class UserAttributeSimilarityValidator(dj.UserAttributeSimilarityValidator):
    def get_error_message(self):
        return 'Lozinka je previše slična podatku iz vašeg naloga (%(verbose_name)s).'

    def get_help_text(self):
        return 'Lozinka ne smije biti slična vašem imenu, prezimenu ili emailu.'


class MinimumLengthValidator(dj.MinimumLengthValidator):
    def get_error_message(self):
        return 'Lozinka je prekratka: potrebno je najmanje %(min_length)d znakova.'

    def get_help_text(self):
        return f'Lozinka mora imati najmanje {self.min_length} znakova.'


class CommonPasswordValidator(dj.CommonPasswordValidator):
    def get_error_message(self):
        return 'Ova lozinka je previše česta. Izaberite manje predvidivu.'

    def get_help_text(self):
        return 'Lozinka ne smije biti često korištena lozinka.'


class NumericPasswordValidator(dj.NumericPasswordValidator):
    def get_error_message(self):
        return 'Lozinka ne smije biti samo od brojeva.'

    def get_help_text(self):
        return 'Lozinka ne smije biti samo od brojeva.'
