// Analitika izvora prijava: ?izvor= iz linka prati prijavu na turu (i kroz prijavu na nalog),
// a admin društva vidi samo zbirne brojeve po mreži.
import { expect } from '@playwright/test';

import { apiAs, clubId, statePath, type Json, test } from './helpers';

type Tour = { id: number; club: { id: number } };

async function openPrenjTourFor(role: 'hiker2'): Promise<number> {
  const prenj = await clubId(await apiAs(null), 'PD Prenj');
  const api = await apiAs(role);
  const tours = ((await (await api.get('/api/tours/')).json()) as Json).results as Tour[];
  for (const t of tours.filter((x) => x.club.id === prenj)) {
    const d = (await (await api.get(`/api/tours/${t.id}/`)).json()) as Json;
    if (d.canRegister && !d.membersOnlyBlocked && !d.myRegistration && !d.deadlinePassed) return t.id;
  }
  throw new Error('Nema otvorene ture PD Prenj za planinar2');
}

test('gost: ?izvor= ostaje u linku za prijavu na nalog', async ({ page }) => {
  const id = await openPrenjTourFor('hiker2');
  await page.goto(`/ture/${id}?izvor=viber`);
  await page.getByRole('link', { name: /Prijavi se/ }).click();
  await expect(page).toHaveURL(new RegExp(`/prijava\\?next=${encodeURIComponent(`/ture/${id}?izvor=viber`).replace(/[?]/g, '\\?')}$`));
  // i preko registracije
  await page.getByRole('link', { name: 'Registrujte se' }).click();
  await expect(page).toHaveURL(/\/registracija\?next=/);
  await expect(page.getByRole('link', { name: 'Prijavite se' })).toHaveAttribute('href', /\/prijava\?next=.*izvor%3Dviber/);
});

test.describe('prijava s izvorom', () => {
  test.use({ storageState: statePath('hiker2') });

  test('planinar se prijavi preko Viber linka, admin vidi Viber u analitici', async ({ page }) => {
    const id = await openPrenjTourFor('hiker2');
    const adminB = await apiAs('adminB');
    const prenj = await clubId(await apiAs(null), 'PD Prenj');
    const viber = async () => (((await (await adminB.get(`/api/manage/${prenj}/`)).json()) as Json).sources as { code: string; count: number }[])
      .find((s) => s.code === 'viber')!.count;
    const before = await viber();

    await page.goto(`/ture/${id}?izvor=viber`);
    await page.getByRole('button', { name: /Prijavi se|Upiši me na listu čekanja/ }).click();
    const done = page.getByRole('status').filter({ hasText: /Prijavljeni ste|listu čekanja/ });
    await expect(done).toBeVisible();
    expect(await viber()).toBe(before + 1);

    // "Dodaj u kalendar" (samo za potvrđenu prijavu, ne za listu čekanja)
    if (await done.getByText('Prijavljeni ste').isVisible()) {
      // Chromium na Linuxu: prvi je Google kalendar, .ics je pod „Drugi kalendar“
      await expect(page.getByRole('link', { name: 'Dodaj u Google kalendar' }))
        .toHaveAttribute('href', /^https:\/\/calendar\.google\.com\/calendar\/render\?action=TEMPLATE&/);
      await page.getByText('Drugi kalendar').click();
      await expect(page.getByRole('link', { name: 'Preuzmi .ics datoteku' })).toHaveAttribute('href', `/api/tours/${id}/calendar.ics`);
      const ics = await (await apiAs(null)).get(`/api/tours/${id}/calendar.ics`);
      expect(ics.headers()['content-type']).toBe('text/calendar; charset=utf-8');
      const text = await ics.text();
      expect(text).toMatch(/^BEGIN:VCALENDAR\r\n/);
      expect(text).toContain(`URL:https://localhost:8443/ture/${id}`);
      expect(text.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    }

    // detalji ture: uvijek iste kategorije (nepoznat izvor je "direktno"); planinar ne vidi analitiku
    const hiker2 = await apiAs('hiker2');
    const d = (await (await adminB.get(`/api/manage/${prenj}/tours/${id}/`)).json()) as Json;
    expect((d.sources as { code: string }[]).map((s) => s.code)).toEqual(['facebook', 'instagram', 'whatsapp', 'viber', 'email', 'direktno']);
    expect((await hiker2.get(`/api/manage/${prenj}/`)).status()).toBe(404);
  });
});

test.describe('admin vidi izvore', () => {
  test.use({ storageState: statePath('adminB') });

  test('pregled društva prikazuje prijave po izvoru', async ({ page }) => {
    const prenj = await clubId(await apiAs(null), 'PD Prenj');
    await page.goto(`/upravljanje/${prenj}`);
    await expect(page.getByRole('heading', { name: /Odakle dolaze prijave/ })).toBeVisible();
  });
});
