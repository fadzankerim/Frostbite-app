// Ko ide na turu (vide samo suučesnici) i profili (vide svi prijavljeni, vodič uvijek javan);
// skriven profil je anoniman. Ime osobe bilo gdje u aplikaciji vodi na profil.
// Demo podaci: planinar1 (Dževad) i planinar2 (Kerim) su prijavljeni na "Bjelašnica: Opservatorija".
import { expect } from '@playwright/test';

import { apiAs, statePath, type Json, test, tourId } from './helpers';

const TOUR = 'Bjelašnica: Opservatorija';

async function userId(role: 'hiker2'): Promise<number> {
  return ((await (await (await apiAs(role)).get('/api/auth/me/')).json()) as Json).user.id as number;
}

test.describe('suučesnik', () => {
  test.use({ storageState: statePath('hiker') });

  test('vidi ko ide na turu i otvara profil drugog planinara', async ({ page }) => {
    const id = await tourId(await apiAs(null), TOUR);
    await page.goto(`/ture/${id}`);
    const strip = page.getByRole('region', { name: 'Ko ide na turu' });
    await strip.getByRole('button', { name: /Ko ide na turu: \d+ planinara?\. Otvori spisak/ }).click();
    const dialog = page.getByRole('dialog', { name: TOUR });
    await expect(dialog.getByText('Vi', { exact: true })).toBeVisible();
    await dialog.getByRole('link', { name: /Kerim P\./ }).click();

    await expect(page).toHaveURL(new RegExp(`/planinari/${await userId('hiker2')}$`));
    await expect(page.getByRole('heading', { level: 1, name: 'Kerim P.' })).toBeVisible();
    await expect(page.getByText(/^Nivo \d+ · /)).toBeVisible();
    await page.getByRole('tab', { name: /Historija/ }).click();
    await expect(page.getByRole('tabpanel', { name: /Historija/ })).toBeVisible();
    await expect(page.getByText('Kerim Planinar')).toHaveCount(0);          // samo ime i inicijal
    await expect(page.getByText('planinar2@primjer.ba')).toHaveCount(0);
  });

  test('„Ko ide“ i u Mojim prijavama; skriven profil je anoniman', async ({ page }) => {
    const hiker2 = await apiAs('hiker2');
    expect((await hiker2.put('/api/me/privacy/', { profilePublic: false })).status()).toBe(200);
    try {
      await page.goto('/moje-prijave');
      await page.getByRole('listitem').filter({ hasText: TOUR }).first().getByRole('button', { name: 'Ko ide' }).click();
      const dialog = page.getByRole('dialog', { name: TOUR });
      await expect(dialog.getByText('(skriven profil)')).toBeVisible();
      await expect(dialog.getByRole('link', { name: /Kerim/ })).toHaveCount(0);
      expect((await (await apiAs('hiker')).get(`/api/hikers/${await userId('hiker2')}/`)).status()).toBe(404);
    } finally {
      await hiker2.put('/api/me/privacy/', { profilePublic: true });
    }
  });
});

test('neprijavljeni vide samo broj; spisak nije dostupan strancu, profil jeste', async ({ page }) => {
  const id = await tourId(await apiAs(null), TOUR);
  await page.goto(`/ture/${id}`);
  const strip = page.getByRole('region', { name: 'Ko ide na turu' });
  await expect(strip).toContainText('spisak vide prijavljeni učesnici');
  await expect(strip.getByRole('button')).toHaveCount(0);
  const stranger = await apiAs('adminB');                 // nije ni na jednoj turi s planinarom2
  expect((await stranger.get(`/api/tours/${id}/participants/`)).status()).toBe(404);
  expect((await stranger.get(`/api/hikers/${await userId('hiker2')}/`)).status()).toBe(200);      // odluka 01.12.2026.
  expect((await (await apiAs(null)).get(`/api/tours/${id}/participants/`)).status()).toBe(403);
  expect((await (await apiAs(null)).get(`/api/hikers/${await userId('hiker2')}/`)).status()).toBe(403);
});

test.describe('ime vodi na profil', () => {
  test.use({ storageState: statePath('hiker2') });

  test('vodič na detalju ture', async ({ page }) => {
    const id = await tourId(await apiAs(null), TOUR);
    await page.goto(`/ture/${id}`);
    await page.getByRole('link', { name: /^Profil: / }).first().click();
    await expect(page).toHaveURL(/\/planinari\/\d+$/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });
});

test.describe('ime vodi na profil (admin)', () => {
  test.use({ storageState: statePath('admin') });

  test('član u panelu društva', async ({ page }) => {
    await page.goto('/upravljanje');
    await page.locator('a[href^="/upravljanje/"]').first().click();
    await page.getByRole('link', { name: 'Članovi', exact: true }).click();
    const link = page.getByRole('link', { name: /^Profil: / }).first();
    await expect(link).toBeVisible();
    await link.click();
    await expect(page).toHaveURL(/\/planinari\/\d+$/);
  });
});

test.describe('privatnost u postavkama', () => {
  test.use({ storageState: statePath('hiker2') });

  test('prekidač sakriva i vraća profil', async ({ page }) => {
    expect((await (await apiAs('hiker2')).put('/api/me/privacy/', { profilePublic: true })).status()).toBe(200);
    await page.goto('/postavke/privatnost');
    const toggle = page.getByRole('switch', { name: /Javni profil/ });
    await expect(toggle).toBeChecked();
    await toggle.click();
    await expect(page.getByText('Profil je skriven: na spiskovima ste anonimni.')).toBeVisible();
    await expect(toggle).not.toBeChecked();
    await toggle.click();
    await expect(page.getByText('Profil je vidljiv prijavljenim korisnicima.')).toBeVisible();
    await page.goto('/privatnost');
    await expect(page.getByText(/Prijavljeni korisnici/)).toBeVisible();
  });
});

test.describe('O meni na profilu', () => {
  test.use({ storageState: statePath('hiker') });

  test('planinar upiše opis, grad i Stravu; drugi to vide na profilu', async ({ page }) => {
    const hiker = await apiAs('hiker');
    try {
      await page.goto('/postavke/profil');
      await page.getByLabel('Kratko o sebi').fill('Volim Bjelašnicu zimi.');
      await page.getByLabel('Grad').fill('Sarajevo');
      await page.getByLabel('Strava').fill('https://www.strava.com/routes/1');
      await page.getByRole('button', { name: 'Sačuvaj' }).click();
      await expect(page.getByText(/Strava profila/)).toBeVisible();              // greška servera uz polje
      await page.getByLabel('Strava').fill('https://www.strava.com/athletes/42');
      await page.getByRole('button', { name: 'Sačuvaj' }).click();
      await expect(page.getByText('Profil je sačuvan.')).toBeVisible();

      const me = ((await (await hiker.get('/api/auth/me/')).json()) as Json).user.id as number;
      const other = await (await apiAs('adminB')).get(`/api/hikers/${me}/`);
      const d = (await other.json()) as Json;
      expect(d.about).toEqual({ bio: 'Volim Bjelašnicu zimi.', city: 'Sarajevo', social: { strava: 'https://www.strava.com/athletes/42' } });
      await page.goto(`/planinari/${me}`);
      await expect(page.getByText('Volim Bjelašnicu zimi.')).toBeVisible();
      await expect(page.getByRole('link', { name: /Strava/ })).toHaveAttribute('rel', 'noopener noreferrer');
      await page.getByRole('tab', { name: /Historija/ }).click();
      await expect(page.getByRole('tabpanel')).toBeVisible();
    } finally {
      await hiker.put('/api/me/about/', { bio: '', city: '', social: {}, showClubs: false });
    }
  });
});
