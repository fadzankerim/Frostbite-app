// Kalendar vodiča: mjesec u URL-u, ture koje vodi i ture bez vodiča, odabir dana.
import { expect } from '@playwright/test';

import { apiAs, statePath, type Json, test, tourId } from './helpers';

test.use({ storageState: statePath('guide') });

const TOUR = 'Bjelašnica: Opservatorija';      // vodi je vodic1 (demo podaci)

/** {month: "YYYY-MM", day: broj} polaska u Sarajevu. */
function sarajevoDay(iso: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Sarajevo', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return { month: `${p.year}-${p.month}`, day: Number(p.day) };
}

test('vodič vidi turu koju vodi u kalendaru i otvara učesnike', async ({ page }) => {
  const id = await tourId(await apiAs(null), TOUR);
  const detail = (await (await (await apiAs(null)).get(`/api/tours/${id}/`)).json()) as Json;
  const { month, day } = sarajevoDay(detail.startAt as string);

  await page.goto('/vodic');
  await page.getByRole('link', { name: /Kalendar sezone/ }).click();
  await expect(page).toHaveURL(/\/vodic\/kalendar$/);
  await page.goto(`/vodic/kalendar?mjesec=${month}`);

  const grid = page.getByRole('table', { name: /^Ture, / });
  const dayButton = grid.getByRole('button', { name: new RegExp(`, ${day}\\. [a-z]+: \\d+ tur`) });
  await dayButton.click();
  await expect(dayButton).toHaveAttribute('aria-pressed', 'true');
  const panel = page.getByRole('region', { name: 'Ture odabranog dana' });
  const row = panel.getByRole('listitem').filter({ hasText: TOUR });
  await expect(row).toContainText('Vodim');
  await row.getByRole('link', { name: /Učesnici/ }).click();
  await expect(page).toHaveURL(new RegExp(`/vodic/ture/${id}$`));
});

test('navigacija po mjesecima i ture bez vodiča', async ({ page }) => {
  const guide = await apiAs('guide');
  const cal = (await (await guide.get('/api/guide/calendar/')).json()) as Json;
  const [y, m] = (cal.month as string).split('-').map(Number) as [number, number];
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;

  await page.goto('/vodic/kalendar');
  await page.getByRole('button', { name: 'Sljedeći mjesec' }).click();
  await expect(page).toHaveURL(new RegExp(`mjesec=${next}$`));
  await page.getByRole('button', { name: 'Danas' }).click();
  await expect(page).toHaveURL(/\/vodic\/kalendar$/);

  // tura društva bez vodiča: u listi dana nudi prijavu za vođenje
  for (const mm of [cal.month as string, next]) {
    const data = (await (await guide.get(`/api/guide/calendar/?month=${mm}`)).json()) as Json;
    const open = (data.tours as { name: string; startAt: string; canApply: boolean }[]).find((t) => t.canApply);
    if (!open) continue;
    await page.goto(`/vodic/kalendar?mjesec=${mm}`);
    const { day } = sarajevoDay(open.startAt);
    await page.getByRole('table', { name: /^Ture, / }).getByRole('button', { name: new RegExp(`, ${day}\\. [a-z]+: `) }).click();
    const row = page.getByRole('region', { name: 'Ture odabranog dana' }).getByRole('listitem').filter({ hasText: open.name });
    await expect(row).toContainText('Bez vodiča');
    await expect(row.getByRole('button', { name: 'Prijavi se za vođenje' })).toBeVisible();
    return;
  }
  throw new Error('Nema ture bez vodiča u ova dva mjeseca');
});

test('neispravan mjesec: API 400, stranica prikazuje tekući mjesec', async ({ page }) => {
  expect((await (await apiAs('guide')).get('/api/guide/calendar/?month=2026-13')).status()).toBe(400);
  expect((await (await apiAs('hiker')).get('/api/guide/calendar/')).status()).toBe(403);
  await page.goto('/vodic/kalendar?mjesec=nije-mjesec');
  await expect(page.getByRole('table', { name: /^Ture, / })).toBeVisible();
});
