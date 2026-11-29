// Vremenska prognoza ture: server je daje iz keša (u E2E bez mreže: sintetička prognoza iz
// weather/demo.py), pregledač ne zove vanjski servis.
import { expect } from '@playwright/test';

import { apiAs, statePath, tourId, test } from './helpers';

const TOUR = 'Bjelašnica: Opservatorija';

test('javna tura: prognoza za termin, upozorenje i izvor, pregledač ne zove servis za prognozu', async ({ page }) => {
  const id = await tourId(await apiAs(null), TOUR);
  const foreign: string[] = [];
  // podloge mape su jedina vanjska domena (CSP img-src); prognoza ide samo preko našeg /api/
  page.on('request', (r) => { if (/met\.no|open-meteo/.test(r.url())) foreign.push(r.url()); });

  await page.goto(`/ture/${id}`);
  const wx = page.getByRole('region', { name: 'Vremenska prognoza za turu' });
  await expect(wx.getByText('Snježni pljuskovi', { exact: true }).first()).toBeVisible();
  await expect(wx.getByRole('list', { name: 'Upozorenja za turu' })).toContainText('Jak vjetar (do 14 m/s)');
  await expect(wx.getByRole('list', { name: 'Prognoza po satima u terminu ture' }).getByRole('listitem')).toHaveCount(6);
  await expect(wx.getByRole('link', { name: 'MET Norway' })).toHaveAttribute('href', 'https://www.met.no/en');
  expect(foreign).toEqual([]);
  const api = page.waitForResponse((r) => r.url().endsWith(`/api/tours/${id}/weather/`));
  await page.reload();
  expect((await api).status()).toBe(200);
});

test('prognoza: samo za ture koje korisnik smije vidjeti', async () => {
  const anon = await apiAs(null);
  expect((await anon.get('/api/tours/999999/weather/')).status()).toBe(404);
  const id = await tourId(anon, TOUR);
  expect((await anon.get(`/api/guide/tours/${id}/weather/`)).status()).toBe(403);
  // vodič druge ture (PD Prenj) ne vidi prognozu kroz panel vodiča
  expect((await (await apiAs('guideB')).get(`/api/guide/tours/${id}/weather/`)).status()).toBe(404);
});

test.describe('vodič', () => {
  test.use({ storageState: statePath('guide') });

  test('vodič vidi prognozu na turi koju vodi', async ({ page }) => {
    const id = await tourId(await apiAs(null), TOUR);
    await page.goto(`/vodic/ture/${id}`);
    const wx = page.getByRole('region', { name: 'Vremenska prognoza za turu' });
    await expect(wx.getByText('Snježni pljuskovi', { exact: true }).first()).toBeVisible();
    await expect(wx.getByText(/Prognoza za polaznu tačku/)).toBeVisible();
  });
});
