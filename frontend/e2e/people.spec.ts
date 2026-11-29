// Ko ide na turu i profili planinara: vide ih samo suučesnici; skriven profil je anoniman.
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
    await expect(page.getByRole('heading', { name: /Gdje je sve bio/ })).toBeVisible();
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

test('neprijavljeni vide samo broj; profil nije dostupan strancu', async ({ page }) => {
  const id = await tourId(await apiAs(null), TOUR);
  await page.goto(`/ture/${id}`);
  const strip = page.getByRole('region', { name: 'Ko ide na turu' });
  await expect(strip).toContainText('spisak vide prijavljeni učesnici');
  await expect(strip.getByRole('button')).toHaveCount(0);
  const stranger = await apiAs('adminB');                 // nije ni na jednoj turi s planinarom2
  expect((await stranger.get(`/api/tours/${id}/participants/`)).status()).toBe(404);
  expect((await stranger.get(`/api/hikers/${await userId('hiker2')}/`)).status()).toBe(404);
  expect((await (await apiAs(null)).get(`/api/tours/${id}/participants/`)).status()).toBe(403);
});

test.describe('privatnost u postavkama', () => {
  test.use({ storageState: statePath('hiker2') });

  test('prekidač sakriva i vraća profil', async ({ page }) => {
    await page.goto('/postavke/privatnost');
    const toggle = page.getByRole('switch', { name: /Profil vidljiv suučesnicima/ });
    await expect(toggle).toBeChecked();
    await toggle.click();
    await expect(page.getByText('Profil je skriven: na spiskovima ste anonimni.')).toBeVisible();
    await expect(toggle).not.toBeChecked();
    await toggle.click();
    await expect(page.getByText('Profil je vidljiv suučesnicima.')).toBeVisible();
    await page.goto('/privatnost');
    await expect(page.getByText(/Suučesnici na turi/)).toBeVisible();
  });
});
