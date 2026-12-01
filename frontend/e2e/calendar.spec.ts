// Kalendar tura (vodič i društvo): prikazi Dan / Sedmica / Mjesec / Lista u URL-u, detalji ture u
// bočnom panelu, ture koje vodič vodi i ture bez vodiča, filteri kategorija.
import { expect } from '@playwright/test';

import { apiAs, statePath, type Json, test, tourId } from './helpers';

test.use({ storageState: statePath('guide') });

const TOUR = 'Bjelašnica: Opservatorija';      // vodi je vodic1 (demo podaci)

/** Dan polaska u Sarajevu: "YYYY-MM-DD". */
function sarajevoDay(iso: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Sarajevo', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}

test('vodič vidi turu koju vodi u kalendaru i otvara učesnike', async ({ page }) => {
  const id = await tourId(await apiAs(null), TOUR);
  const detail = (await (await (await apiAs(null)).get(`/api/tours/${id}/`)).json()) as Json;
  const day = sarajevoDay(detail.startAt as string);

  await page.goto('/vodic');
  await page.getByRole('link', { name: /Kalendar sezone/ }).click();
  await expect(page).toHaveURL(/\/vodic\/kalendar$/);

  for (const view of ['mjesec', 'sedmica', 'dan', 'lista']) {
    await page.goto(`/vodic/kalendar?prikaz=${view}&dan=${day}`);
    const event = page.getByRole('button', { name: new RegExp(`^${TOUR}, .*Vodim`) });
    await expect(event, view).toBeVisible();
  }
  await page.getByRole('button', { name: new RegExp(`^${TOUR}, `) }).click();
  const sheet = page.getByRole('dialog', { name: TOUR });
  await expect(sheet).toContainText('Popunjenost');
  await sheet.getByRole('link', { name: /Učesnici/ }).click();
  await expect(page).toHaveURL(new RegExp(`/vodic/ture/${id}$`));
});

test('navigacija, prikazi i ture bez vodiča', async ({ page }) => {
  const guide = await apiAs('guide');
  const cal = (await (await guide.get('/api/guide/calendar/')).json()) as Json;
  const [y, m] = (cal.month as string).split('-').map(Number) as [number, number];
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;

  await page.goto('/vodic/kalendar?prikaz=mjesec');
  await page.getByRole('button', { name: 'Naprijed' }).click();
  await expect(page).toHaveURL(new RegExp(`dan=${next}-01`));
  await page.getByRole('button', { name: 'Danas' }).click();
  await expect(page).toHaveURL(/prikaz=mjesec$/);
  await page.getByRole('group', { name: 'Prikaz' }).getByRole('button', { name: 'Sedmica' }).click();
  await expect(page).toHaveURL(/prikaz=sedmica/);
  await expect(page.getByRole('button', { name: 'Sedmica' })).toHaveAttribute('aria-pressed', 'true');

  // tura društva bez vodiča: detalj nudi prijavu za vođenje; filter je sakriva
  for (const mm of [cal.month as string, next]) {
    const data = (await (await guide.get(`/api/guide/calendar/?month=${mm}`)).json()) as Json;
    const open = (data.tours as { name: string; startAt: string; canApply: boolean }[]).find((t) => t.canApply);
    if (!open) continue;
    await page.goto(`/vodic/kalendar?prikaz=lista&dan=${mm}-01`);
    const event = page.getByRole('button', { name: new RegExp(`^${open.name}, .*Bez vodiča`) });
    await expect(event).toBeVisible();
    await event.click();
    const sheet = page.getByRole('dialog', { name: open.name });
    await expect(sheet.getByRole('button', { name: 'Prijavi se za vođenje' })).toBeVisible();
    await sheet.getByRole('button', { name: 'Zatvori' }).click();
    await page.getByRole('checkbox', { name: /Bez vodiča/ }).uncheck({ force: true });
    await expect(event).toBeHidden();
    return;
  }
  throw new Error('Nema ture bez vodiča u ova dva mjeseca');
});

test('neispravni parametri: API 400, stranica prikazuje današnji dan', async ({ page }) => {
  expect((await (await apiAs('guide')).get('/api/guide/calendar/?month=2026-13')).status()).toBe(400);
  expect((await (await apiAs('hiker')).get('/api/guide/calendar/')).status()).toBe(403);
  await page.goto('/vodic/kalendar?prikaz=nesto&dan=2026-02-31');
  await expect(page.getByRole('grid', { name: /\d{4}\.$/ }).first()).toBeVisible();
});

test.describe('kalendar društva', () => {
  test.use({ storageState: statePath('admin') });

  test('admin vidi ture društva po statusu i otvara upravljanje', async ({ page }) => {
    const id = await tourId(await apiAs(null), TOUR);
    const detail = (await (await (await apiAs(null)).get(`/api/tours/${id}/`)).json()) as Json;
    const day = sarajevoDay(detail.startAt as string);
    const clubId = detail.club.id as number;

    await page.goto(`/upravljanje/${clubId}`);
    await page.getByRole('link', { name: 'Kalendar', exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/upravljanje/${clubId}/kalendar$`));
    await page.goto(`/upravljanje/${clubId}/kalendar?prikaz=sedmica&dan=${day}`);
    await page.getByRole('button', { name: new RegExp(`^${TOUR}, `) }).click();
    const sheet = page.getByRole('dialog', { name: TOUR });
    await expect(sheet).toContainText('Vodiči');
    await sheet.getByRole('link', { name: /Upravljaj turom|Odluči o vodičima/ }).click();
    await expect(page).toHaveURL(new RegExp(`/upravljanje/${clubId}/ture/${id}$`));
    expect((await (await apiAs('adminB')).get(`/api/manage/${clubId}/calendar/`)).status()).toBe(404);
  });
});
