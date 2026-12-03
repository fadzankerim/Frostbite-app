// Prijava Googleom (P38). Google se u E2E ne poziva: provjerava se dugme, preusmjerenje na Google
// s PKCE i state, odbijanje povratka bez važećeg toka i poruka greške na prijavi.
import { expect } from '@playwright/test';

import { BASE, test } from './helpers';

test('dugme vodi na Google s PKCE, state i provjerenim next', async ({ page }) => {
  await page.goto('/prijava?next=/ture');
  const button = page.getByRole('link', { name: 'Nastavi s Googleom' });
  await expect(button).toBeVisible();
  await expect(button).toHaveAttribute('href', '/api/auth/google/start/?next=%2Fture');

  const r = await page.request.get(`${BASE}/api/auth/google/start/?next=//zlo.example`, { maxRedirects: 0 });
  expect(r.status()).toBe(302);
  const to = new URL(r.headers()['location'] ?? '');
  expect(to.origin + to.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
  expect(to.searchParams.get('code_challenge_method')).toBe('S256');
  expect(to.searchParams.get('state')).toBeTruthy();
  expect(to.searchParams.get('redirect_uri')).toBe(`${BASE}/api/auth/google/callback/`);
});

test('povratak bez važećeg toka se odbija i prikazuje poruku', async ({ page }) => {
  await page.goto('/api/auth/google/callback/?code=x&state=lazno');
  await expect(page).toHaveURL(/\/prijava\?greska=neuspjelo/);
  await expect(page.getByText('Prijava Googleom nije uspjela.')).toBeVisible();
});

test('nepoznat kod greške ne prikazuje tekst iz URL-a', async ({ page }) => {
  await page.goto('/prijava?greska=<b>zlo</b>');
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('registracija nudi Google', async ({ page }) => {
  await page.goto('/registracija');
  await expect(page.getByRole('link', { name: 'Nastavi s Googleom' })).toBeVisible();
});
