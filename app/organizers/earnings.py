"""Evidencija uplata i zarada samostalnog vodiča (P35).

Plaćanje se dešava van aplikacije (gotovina ili uplata na račun); organizator ovdje samo bilježi
ko je platio i koliko. Iznosi su informativni pregled, nisu obračun poreza ni računovodstvo.
"""
from decimal import Decimal, InvalidOperation

from django.db import transaction
from django.db.models import Count, Q, Sum
from django.db.models.functions import TruncMonth
from django.http import Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone

from audit.log import audit
from panel.charts import MONTHS, last_months
from panel.club_service import scope_tours
from tours.models import Tour, TourRegistration

R = TourRegistration
NOTE_MAX = 120
AMOUNT_MAX = Decimal('99999.99')
ACTIVE = [Tour.Status.PUBLISHED, Tour.Status.CLOSED]


class PaymentError(Exception):
    pass


def _amount(raw, default):
    if raw in (None, ''):
        return default
    if isinstance(raw, bool) or not isinstance(raw, (int, float, str)):
        raise PaymentError('Neispravan iznos.')
    try:
        value = Decimal(str(raw).replace(',', '.')).quantize(Decimal('0.01'))
    except InvalidOperation:
        raise PaymentError('Neispravan iznos.')
    if value < 0 or value > AMOUNT_MAX:
        raise PaymentError('Iznos mora biti između 0 i 99 999,99 KM.')
    return value


def mark(request, organizer, tour_pk, reg_pk, data):
    """Označi uplatu (paid=True, iznos zadano = cijena ture) ili je poništi (paid=False)."""
    paid = data.get('paid')
    if not isinstance(paid, bool):
        raise PaymentError('Neispravna vrijednost.')
    note = data.get('note', '')
    note = note.strip() if isinstance(note, str) else ''
    if len(note) > NOTE_MAX:
        raise PaymentError(f'Napomena može imati najviše {NOTE_MAX} znakova.')
    with transaction.atomic():
        tour = get_object_or_404(scope_tours(organizer), pk=tour_pk)
        reg = (R.objects.select_for_update().select_related('user')
               .filter(pk=reg_pk, tour=tour, status=R.Status.REGISTERED).first())
        if reg is None:
            raise Http404
        if paid:
            reg.paid_amount = _amount(data.get('amount'), tour.price)
            reg.paid_at = reg.paid_at or timezone.now()
            reg.payment_note = note
        else:
            reg.paid_at, reg.paid_amount, reg.payment_note = None, None, ''
        reg.save(update_fields=['paid_at', 'paid_amount', 'payment_note', 'updated_at'])
    audit(request, 'UPLATA_EVIDENTIRANA' if paid else 'UPLATA_PONISTENA', 'tour_registration', reg.pk,
          details=f'tura={tour.pk} iznos={reg.paid_amount or 0}')
    return reg


def payment(reg):
    if reg.paid_at is None:
        return None
    return {'at': reg.paid_at.isoformat(), 'amount': float(reg.paid_amount or 0), 'note': reg.payment_note}


def summary(organizer, today=None):
    """Naplaćeno, očekivano (prijavljeni a neplaćeni na predstojećim turama), nenaplaćeno s održanih
    tura (prisutni a neplaćeni), mjesečni niz naplaćenog i pregled po turama."""
    today = today or timezone.localdate()
    tours = scope_tours(organizer).exclude(status__in=[Tour.Status.CANCELLED, Tour.Status.DRAFT])
    regs = R.objects.filter(tour__in=tours, status=R.Status.REGISTERED)
    paid = regs.filter(paid_at__isnull=False)
    collected = paid.aggregate(s=Sum('paid_amount'))['s'] or 0

    def unpaid_value(qs):
        rows = qs.filter(paid_at__isnull=True).values('tour__price').annotate(n=Count('pk')).values_list('tour__price', 'n')
        return sum(float(price) * n for price, n in rows)

    now = timezone.now()
    expected = unpaid_value(regs.filter(tour__status__in=ACTIVE, tour__start_at__gte=now))
    outstanding = unpaid_value(regs.filter(tour__status=Tour.Status.DONE, attendance=R.Attendance.PRESENT))

    months = last_months(today, 12)
    by_month = {(d.year, d.month): float(v or 0) for d, v in
                paid.annotate(m=TruncMonth('paid_at')).values('m').annotate(v=Sum('paid_amount')).values_list('m', 'v')}
    series = [{'label': f'{MONTHS[m - 1]} {str(y)[2:]}', 'value': round(by_month.get((y, m), 0.0), 2)} for y, m in months]

    rows = (tours.annotate(registered=Count('registrations', filter=Q(registrations__status=R.Status.REGISTERED)),
                           paid_count=Count('registrations', filter=Q(registrations__status=R.Status.REGISTERED,
                                                                     registrations__paid_at__isnull=False)),
                           collected=Sum('registrations__paid_amount', filter=Q(registrations__status=R.Status.REGISTERED)))
            .order_by('-start_at')[:24])
    return {
        'collected': round(float(collected), 2),
        'expected': round(expected, 2),
        'outstanding': round(outstanding, 2),
        'paidCount': paid.count(),
        'series': series,
        'tours': [{
            'id': t.pk, 'name': t.name, 'startAt': t.start_at.isoformat(),
            'status': {'code': t.status, 'label': t.get_status_display()}, 'price': float(t.price),
            'registered': t.registered, 'paid': t.paid_count, 'collected': round(float(t.collected or 0), 2),
        } for t in rows],
    }
