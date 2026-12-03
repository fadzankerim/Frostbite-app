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
  await expect(page.getByText('Planinari još ne vide ovu turu')).toBeVisible();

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
  // prijedlog težine (P24): 11 km po Igmanu nikad nije „vrlo teška“, pa dugme mora ponuditi drugu
  await page.getByLabel('Težina').selectOption('VRLO_TESKA');
  await expect(panel).toContainText('Prijedlog težine');
  await panel.getByRole('button', { name: /Postavi težinu/ }).click();
  await expect(page.getByLabel('Težina')).not.toHaveValue('VRLO_TESKA');
  await expect(panel.getByRole('button', { name: /Postavi težinu/ })).toHaveCount(0);
});

test('ponovi turu: kopija je novi nacrt s budućim terminom, original ostaje', async ({ page }) => {
  await page.goto('/upravljanje');
  await page.getByRole('navigation', { name: 'Panel društva' }).getByRole('link', { name: 'Ture', exact: true }).click();
  await page.getByText('Igman zimska šetnja').first().click();
  const originalUrl = page.url();
  await page.getByRole('link', { name: 'Ponovi turu' }).click();
  await expect(page.getByRole('heading', { name: 'Ponovi turu' })).toBeVisible();
  await expect(page.getByText('Kopirani su podaci ture „Igman zimska šetnja“', { exact: false })).toBeVisible();
  await expect(page.getByLabel('Naziv ture')).toHaveValue('Igman zimska šetnja');
  const start = await page.getByLabel('Polazak').inputValue();
  const deadline = await page.getByLabel('Rok prijave').inputValue();
  expect(new Date(start).getTime()).toBeGreaterThan(Date.now() + 6 * 86_400_000);
  expect(deadline < start).toBe(true);
  await page.getByLabel('Naziv ture').fill('Ponovljena tura E2E');
  await page.getByRole('button', { name: 'Sačuvaj kao nacrt' }).click();
  await expect(page.getByText('Tura je sačuvana kao nacrt.', { exact: false })).toBeVisible();
  expect(page.url()).not.toBe(originalUrl);
  await expect(page.getByRole('heading', { name: 'Ponovljena tura E2E' })).toBeVisible();
});

test('rok prijave i oprema se predlože iz polaska i težine', async ({ page }) => {
  await page.goto('/upravljanje');
  await page.getByRole('navigation', { name: 'Panel društva' }).getByRole('link', { name: 'Ture', exact: true }).click();
  await page.getByRole('link', { name: /Nova tura/ }).click();
  await page.getByLabel('Polazak').fill(local(10));
  await expect(page.getByLabel('Rok prijave')).toHaveValue(local(8));
  await page.getByLabel('Rok prijave').fill(local(9));               // ručni rok ostaje
  await page.getByLabel('Polazak').fill(local(12));
  await expect(page.getByLabel('Rok prijave')).toHaveValue(local(9));
  await page.getByRole('button', { name: 'Predloži opremu' }).click();
  await expect(page.getByLabel('Potrebna oprema')).toHaveValue(/Planinarske cipele/);
  await expect(page.getByRole('button', { name: /Predloži opremu|Dopuni prijedlogom/ })).toHaveCount(0);
});

test('katalog staza: izbor staze postavi rutu i naziv, prethodna ruta se može vratiti', async ({ page }) => {
  await page.goto('/upravljanje');
  await page.getByRole('navigation', { name: 'Panel društva' }).getByRole('link', { name: 'Ture', exact: true }).click();
  await page.getByRole('link', { name: /Nova tura/ }).click();
  await page.getByRole('button', { name: 'Izaberi stazu iz kataloga' }).click();
  const catalog = page.getByRole('region', { name: 'Katalog planinarskih staza' });
  await catalog.getByLabel(/Pretraga staza/).fill('bjelasnica hranisava');        // bez dijakritika
  await catalog.getByRole('button', { name: /E2E staza: Bjelašnica – Hranisava/ }).click();
  await expect(page.getByText('Ruta je preuzeta sa staze „E2E staza: Bjelašnica – Hranisava“', { exact: false })).toBeVisible();
  await expect(page.getByLabel('Naziv ture')).toHaveValue('E2E staza: Bjelašnica – Hranisava');
  const panel = page.getByRole('region', { name: 'Izračunato iz rute' });
  await expect(panel).toContainText('3,3 km');                                       // 6 × 0,005° ≈ 3,3 km
  await expect(page.getByLabel('Dužina (km)')).toHaveValue('3.3');
  await page.getByRole('button', { name: 'Vrati prethodnu rutu' }).click();
  await expect(panel).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'OpenStreetMap ↗' })).toHaveCount(0);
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
