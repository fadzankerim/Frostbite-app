"""Sesije u bazi uz ID korisnika (SESSION_ENGINE = 'accounts.session_store').

Isto ponašanje kao Djangov `db` backend; jedina razlika je kolona user_id (UserSession), koja se
postavlja pri svakom čuvanju sesije. Služi samo za brisanje svih sesija jednog korisnika
(blokiranje naloga, panel/system_service.py: kill_sessions)."""
from django.contrib.sessions.backends.db import SessionStore as DBStore


class SessionStore(DBStore):
    @classmethod
    def get_model_class(cls):
        from .models import UserSession
        return UserSession

    def create_model_instance(self, data):
        obj = super().create_model_instance(data)
        try:
            obj.user_id = int(data.get('_auth_user_id'))
        except (TypeError, ValueError):
            obj.user_id = None
        return obj
