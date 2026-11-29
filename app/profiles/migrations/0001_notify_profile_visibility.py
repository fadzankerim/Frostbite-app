"""Jednokratno obavještenje (zvono) postojećim korisnicima: profil planinara je od sada vidljiv
suučesnicima na turi, uz mogućnost skrivanja u postavkama. Novi korisnici to vide pri registraciji
(politika privatnosti) i u postavkama."""
from django.db import migrations
from django.utils import timezone

TITLE = 'Novo: profil planinara'
BODY = ('Planinari prijavljeni na istu turu sada vide vaše ime (ime i inicijal), avatar, nivo, bedževe i održane ture. '
        'Profil možete sakriti u Postavke → Privatnost.')


def notify(apps, schema_editor):
    User = apps.get_model('accounts', 'User')
    Inbox = apps.get_model('notifications', 'InAppNotification')
    now = timezone.now()
    rows = [Inbox(user_id=pk, category='sigurnost', template='profil_vidljivost', title=TITLE, body=BODY,
                  url='/postavke/privatnost', key=f'profil-vidljivost:{pk}', visible_at=now, created_at=now)
            for pk in User.objects.filter(is_active=True, deleted_at__isnull=True, is_system_admin=False)
            .values_list('pk', flat=True)]
    Inbox.objects.bulk_create(rows, ignore_conflicts=True)


class Migration(migrations.Migration):
    dependencies = [
        ('accounts', '0005_profile_avatar_visibility'),
        ('notifications', '0002_inbox'),
    ]
    operations = [migrations.RunPython(notify, migrations.RunPython.noop)]
