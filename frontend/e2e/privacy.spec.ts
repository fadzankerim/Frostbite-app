// Politika privatnosti i izričita saglasnost za zdravstvene napomene.
import { expect } from '@playwright/test';

import { apiAs, loginApi, loginOk, type Json, test } from './helpers';

test('politika privatnosti je javna i dostupna iz podnožja', async ({ page }) => {
  await page.goto('/ture');
  await page.getByRole('link', { name: 'Privatnost' }).click();
  await expect(page).toHaveURL(/\/privatnost$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Politika privatnosti' })).toBeVisible();
  await expect(page.getByText(/samo uz vašu\s+izričitu saglasnost/)).toBeVisible();
  // E2E server nema podatke o rukovaocu: stranica to jasno kaže umjesto izmišljenih podataka
  await expect(page.getByText('Podaci o rukovaocu još nisu postavljeni', { exact: false })).toBeVisible();
});

test('zdravstvene napomene samo uz saglasnost; povlačenje ih briše', async ({ page }) => {
  const email = `saglasnost-${Date.now()}@primjer.ba`;
  const pw = 'Lozinka-Saglasnost-2026';
  const anon = await apiAs(null);
  expect((await anon.post('/api/auth/register/', {
    email, firstName: 'Amila', lastName: 'Saglasnost', phone: '', password: pw, passwordConfirm: pw,
  })).status()).toBe(201);
  await loginOk(page, email, pw, '/postavke/licni-podaci');

  const notes = page.getByLabel('Zdravstvene napomene', { exact: true });
  const consent = page.getByLabel(/Dajem izričitu saglasnost/);
  await expect(notes).toBeDisabled();
  await consent.check();
  await notes.fill('Alergija na penicilin');
  await page.getByRole('button', { name: /Sačuvaj profil/ }).click();
  await expect(page.getByText('Profil je sačuvan.')).toBeVisible();

  await consent.uncheck();
  await expect(page.getByText('Povlačenjem saglasnosti napomene će biti obrisane', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: /Sačuvaj profil/ }).click();
  await expect(page.getByText('Profil je sačuvan.')).toBeVisible();
  await expect(notes).toBeDisabled();
  await expect(notes).toHaveValue('');

  // server odbija napomenu bez saglasnosti i kad zahtjev zaobiđe formu
  const api = await loginApi(email, pw);
  const r = await api.put('/api/me/profile/', {
    firstName: 'Amila', lastName: 'Saglasnost', phone: '', emergencyContactName: '', emergencyContactPhone: '',
    healthNotes: 'Astma',
  });
  expect(r.status()).toBe(400);
  expect(Object.keys(((await r.json()) as Json).errors)).toEqual(['healthConsent']);
});
