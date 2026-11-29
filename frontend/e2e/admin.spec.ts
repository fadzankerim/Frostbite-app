// Admin društva: nova tura (nacrt -> objava), odobravanje članstva i vodiča; tuđe društvo nije dostupno.
import { expect } from '@playwright/test';

import { apiAs, clubId, statePath, type Json, test } from './helpers';

test.use({ storageState: statePath('admin') });

function local(daysFromNow: number): string {
  const d = new Date(Date.now() + daysFromNow * 86_400_000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T08:00`;
}

test('nova tura: nacrt nije javan dok se ne objavi', async ({ page }) => {
  const name = `E2E tura ${Date.now()}`;
  await page.goto('/upravljanje');
  await page.getByRole('navigation', { name: 'Panel društva' }).getByRole('link', { name: 'Ture', exact: true }).click();
  await page.getByRole('link', { name: /Nova tura/ }).click();
  await page.getByLabel('Naziv ture').fill(name);
  await page.getByLabel('Regija').fill('Igman');
  await page.getByLabel('Polazak').fill(local(10));
  await page.getByLabel('Rok prijave').fill(local(9));
  await page.getByLabel('Mjesto okupljanja').fill('Parking Malo polje');
  await page.getByLabel('Dužina (km)').fill('9');
  await page.getByLabel('Uspon (m)').fill('400');
  await page.getByLabel('Trajanje (h)').fill('4');
  await page.getByLabel('Maks. učesnika').fill('12');
  await page.getByRole('button', { name: /Sačuvaj|Kreiraj/ }).click();
  await expect(page.getByText('Tura je sačuvana kao nacrt.', { exact: false })).toBeVisible();

  const anon = await apiAs(null);
  const before = (await (await anon.get('/api/tours/')).json() as Json).results as { name: string }[];
  expect(before.map((t) => t.name)).not.toContain(name);

  await page.getByRole('button', { name: 'Objavi turu' }).click();
  await page.getByRole('button', { name: 'Da' }).click();
  await expect(page.getByText('Tura je objavljena.')).toBeVisible();
  const after = (await (await anon.get('/api/tours/')).json() as Json).results as { name: string }[];
  expect(after.map((t) => t.name)).toContain(name);
});

test('uvoz GPX-a sam popuni dužinu i trajanje, a ručna vrijednost ostaje', async ({ page }) => {
  await page.goto('/upravljanje');
  await page.getByRole('navigation', { name: 'Panel društva' }).getByRole('link', { name: 'Ture', exact: true }).click();
  await page.getByRole('link', { name: /Nova tura/ }).click();
  await page.getByLabel('Trajanje (h)').fill('7');                 // ručno upisano prije rute
  // ~11,1 km ravno prema sjeveru; visine zavise od toga da li su pločice na serveru (data/dem)
  await page.locator('input[type=file]').setInputFiles('e2e/fixtures/ruta-sjever.gpx');
  const panel = page.getByRole('region', { name: 'Izračunato iz rute' });
  await expect(panel).toContainText('11,1 km');
  await expect(page.getByLabel('Dužina (km)')).toHaveValue('11.1');
  await expect(page.getByLabel('Trajanje (h)')).toHaveValue('7');
  await panel.getByRole('button', { name: 'Primijeni na parametre' }).click();
  await expect(page.getByLabel('Trajanje (h)')).not.toHaveValue('7');
  await expect(panel.getByRole('button', { name: 'Primijeni na parametre' })).toHaveCount(0);
});

test('odobravanje zahtjeva za članstvo', async ({ page }) => {
  await page.goto('/upravljanje');
  await page.getByRole('navigation', { name: 'Panel društva' }).getByRole('link', { name: 'Članovi', exact: true }).click();
  const row = page.locator('li').filter({ hasText: 'Kerim Planinar' });
  await row.getByRole('button', { name: 'Odobri' }).click();
  await expect(page.getByText('Odluka je sačuvana.')).toBeVisible();
  await expect(page.getByRole('heading', { name: /Zahtjevi/ })).toContainText('(0)');
});

test('odobravanje prijave vodiča za turu', async ({ page }) => {
  await page.goto('/upravljanje');
  await page.getByRole('navigation', { name: 'Panel društva' }).getByRole('link', { name: 'Ture', exact: true }).click();
  await page.getByText('Igman zimska šetnja').first().click();
  await page.locator('li').filter({ hasText: 'Vedad Vodič' }).getByRole('button', { name: 'Odobri' }).click();
  await expect(page.getByText('Odluka je sačuvana.')).toBeVisible();
});

test('panel tuđeg društva nije dostupan', async ({ page }) => {
  const prenj = await clubId(await apiAs(null), 'PD Prenj');
  await page.goto(`/upravljanje/${prenj}`);
  await expect(page.getByRole('heading', { name: /Ova staza ne postoji|Pristup nije dozvoljen/ })).toBeVisible();
  await expect(page.getByText('Zelena glava')).toHaveCount(0);
});

test('linkovi na mreže: samo https:// i poznati domeni, prikaz na javnom profilu', async ({ page }) => {
  const id = await clubId(await apiAs(null), 'PD Bjelašnica');
  await page.goto(`/upravljanje/${id}/profil`);
  const facebook = page.getByLabel('Facebook', { exact: true });
  const website = page.getByLabel('Web stranica');

  // eslint-disable-next-line no-script-url, no-restricted-syntax -- test namjerno provjerava odbijanje
  await facebook.fill('javascript:alert(1)');
  await website.fill('https://127.0.0.1/');
  await page.getByRole('button', { name: /Sačuvaj profil društva/ }).click();
  await expect(page.getByText('Adresa mora počinjati sa https://.')).toBeVisible();
  await expect(page.getByText('Upišite adresu web stranice društva (https://...).')).toBeVisible();

  await facebook.fill('https://www.facebook.com/e2e-pd-bjelasnica');
  await page.getByLabel('Viber zajednica').fill('https://vb.me/e2epd');
  await website.fill('https://e2e-pd.ba');
  await page.getByRole('button', { name: /Sačuvaj profil društva/ }).click();
  await expect(page.getByText('Profil društva je sačuvan.')).toBeVisible();
  await expect(website).toHaveValue('https://e2e-pd.ba/');   // server normalizuje adresu

  await page.goto(`/drustva/${id}`);
  const links = page.getByRole('list', { name: 'PD Bjelašnica na mrežama' }).getByRole('link');
  await expect(links).toHaveCount(3);
  const fb = links.filter({ hasText: 'Facebook' });
  await expect(fb).toHaveAttribute('href', 'https://www.facebook.com/e2e-pd-bjelasnica');
  await expect(fb).toHaveAttribute('target', '_blank');
  await expect(fb).toHaveAttribute('rel', 'noopener noreferrer');

  // tuđe društvo: profil nije dostupan ni za čitanje ni za izmjenu
  const prenj = await clubId(await apiAs(null), 'PD Prenj');
  const admin = await apiAs('admin');
  expect((await admin.put(`/api/manage/${prenj}/profile/`, { city: 'X', social: { facebook: 'https://www.facebook.com/x' } })).status()).toBe(404);
});
