// Moji podaci: izvoz uz potvrdu lozinkom i trajno brisanje (anonimizacija) naloga.
import { expect } from '@playwright/test';

import { apiAs, loginOk, PASSWORD, statePath, type Json, test } from './helpers';

test.describe('izvoz', () => {
  test.use({ storageState: statePath('hiker') });

  test('izvoz traži lozinku i daje vlastite podatke', async ({ page }) => {
    await page.goto('/profil#moji-podaci');
    const card = page.locator('form').filter({ hasText: 'Preuzmi moje podatke' });
    await card.getByLabel('Lozinka (potvrda)').fill('pogresna-lozinka');
    await card.getByRole('button', { name: /Preuzmi podatke/ }).click();
    await expect(card.getByText('Lozinka nije ispravna.')).toBeVisible();

    await card.getByLabel('Lozinka (potvrda)').fill(PASSWORD);
    const [response, download] = await Promise.all([
      page.waitForResponse((r) => r.url().endsWith('/api/me/export/') && r.status() === 200),
      page.waitForEvent('download'),
      card.getByRole('button', { name: /Preuzmi podatke/ }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^frostbite-moji-podaci-\d{4}-\d{2}-\d{2}\.json$/);
    const data = (await response.json()) as Json;
    expect(data.nalog.email).toBe('planinar1@primjer.ba');
    expect(Object.keys(data)).toEqual(expect.arrayContaining(['prijaveNaTure', 'clanstva', 'evidencijaAktivnosti']));
  });
});

test('brisanje naloga: anonimizacija, odjava i prijava više ne radi', async ({ page }) => {
  const email = `brisanje-${Date.now()}@primjer.ba`;
  const pw = 'Lozinka-Za-Brisanje-2026';
  expect((await (await apiAs(null)).post('/api/auth/register/', {
    email, firstName: 'Mirza', lastName: 'Brisanje', phone: '061 111 222', password: pw, passwordConfirm: pw,
  })).status()).toBe(201);
  await loginOk(page, email, pw, '/profil#moji-podaci');

  const card = page.locator('form').filter({ hasText: 'Obriši nalog' });
  const submit = card.getByRole('button', { name: 'Trajno obriši nalog' });
  await expect(submit).toBeDisabled();
  await card.getByLabel('Lozinka (potvrda)').fill(pw);
  await expect(submit).toBeDisabled();                       // bez potvrde nema brisanja
  await card.getByLabel('Razumijem da je brisanje naloga trajno.').check();
  await submit.click();

  await expect(page).toHaveURL(/\/prijava\?obrisan=1$/);         // potpuno ponovno učitavanje
  await expect(page.getByText('Nalog je obrisan.', { exact: false })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Registracija' })).toBeVisible();     // odjavljen

  const anon = await apiAs(null);
  expect((await anon.post('/api/auth/login/', { email, password: pw })).status()).toBe(400);
  const sys = await apiAs('sys');
  const users = ((await (await sys.get(`/api/system/users/?q=${encodeURIComponent('Brisanje')}`)).json()) as Json).results as unknown[];
  expect(users).toHaveLength(0);                             // ime i email više ne postoje
});

test.describe('blokada', () => {
  test.use({ storageState: statePath('admin') });

  test('admin društva ne može obrisati nalog dok upravlja društvom', async ({ page }) => {
    await page.goto('/profil#moji-podaci');
    const card = page.locator('form').filter({ hasText: 'Obriši nalog' });
    await expect(card.getByText('Nalog još ne može biti obrisan')).toBeVisible();
    await expect(card.getByText(/Vi ste admin društva „PD Bjelašnica“/)).toBeVisible();
    await expect(card.getByRole('button', { name: 'Trajno obriši nalog' })).toHaveCount(0);
  });
});
