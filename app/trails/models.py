from django.db import models


class Trail(models.Model):
    """Planinarska staza iz OpenStreetMapa (relacija route=hiking), za izbor rute pri kreiranju ture.

    Podaci su © OpenStreetMap saradnici, licenca ODbL: uz prikaz ide atribucija, a ova tabela je
    izvedena baza (ako se ikad objavi kao skup podataka, mora ostati pod ODbL). Ture kopiraju rutu
    staze (proizvedeno djelo) i nisu vezane za ovu tabelu, pa ponovni uvoz ne dira ture.
    """
    osm_id = models.BigIntegerField(unique=True)
    name = models.CharField(max_length=150)
    ref = models.CharField(max_length=40, blank=True)
    network = models.CharField(max_length=10, blank=True)       # iwn / nwn / rwn / lwn
    operator = models.CharField(max_length=150, blank=True)
    from_name = models.CharField(max_length=100, blank=True)
    to_name = models.CharField(max_length=100, blank=True)
    route = models.JSONField(default=list)                       # [[lat, lng], ...], najviše 500 tačaka
    length_km = models.DecimalField(max_digits=5, decimal_places=1)
    terrain = models.JSONField(default=dict, blank=True)         # kao Tour.terrain (terrain/services.py)
    search_text = models.CharField(max_length=600, blank=True)   # bez dijakritika, malim slovima (osm.fold)
    imported_at = models.DateTimeField()

    class Meta:
        db_table = 'trails'
        ordering = ['name']

    def __str__(self):
        return self.name
