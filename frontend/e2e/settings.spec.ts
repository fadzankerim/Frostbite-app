// Postavke po kategorijama, moj profil (nivo i iskustvo) i kolekcija avatara.
import { expect } from '@playwright/test';

import { apiAs, statePath, type Json, test } from './helpers';

test.use({ storageState: statePath('hiker2') });

test('postavke: kategorije imaju vlastite adrese, meni vodi na profil i postavke', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Planinar/ }).click();
  await page.getByRole('link', { name: 'Postavke' }).click();
  await expect(page).toHaveURL(/\/postavke\/profil$/);
  const nav = page.getByRole('navigation', { name: 'Kategorije postavki' });
  for (const [name, path, heading] of [
    ['Lični podaci', 'licni-podaci', 'Lični podaci'],
    ['Lozinka i sigurnost', 'sigurnost', 'Promjena lozinke'],
    ['Obavještenja', 'obavjestenja', 'Obavještenja na email'],
    ['Moji podaci', 'podaci', 'Moji podaci'],
  ] as const) {
    await nav.getByRole('link', { name: new RegExp(`^${name}`) }).click();
    await expect(page).toHaveURL(new RegExp(`/postavke/${path}$`));
    await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
  }
  await page.goto('/profil#moji-podaci');
  await expect(page).toHaveURL(/\/postavke\/podaci$/);
});

test('avatar: otključani se biraju, zaključani čekaju nivo; promjena je odmah u zaglavlju', async ({ page }) => {
  await page.goto('/postavke/profil');
  await expect(page.getByRole('progressbar', { name: /Napredak do nivoa/ })).toBeVisible();
  const grid = page.getByRole('list', { name: 'Avatari' });
  await expect(grid.getByRole('button', { name: 'Zlatni Frosti: otključava se na nivou 10' })).toBeDisabled();
  await grid.getByRole('button', { name: 'Sova' }).click();
  await expect(page.getByText('Avatar je promijenjen: Sova.')).toBeVisible();
  await expect(grid.getByRole('button', { name: 'Sova (trenutni avatar)' })).toHaveAttribute('aria-pressed', 'true');
  const me = (await (await apiAs('hiker2')).get('/api/auth/me/')).json() as Promise<Json>;
  expect((await me).user.avatar).toBe('sova');

  // server odbija zaključan avatar i kad zahtjev zaobiđe formu
  const api = await apiAs('hiker2');
  expect((await api.put('/api/me/avatar/', { avatar: 'zlatni_frosti' })).status()).toBe(400);

  await page.goto('/profil');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByText(/^Nivo \d+ · /)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Bedževi' })).toBeVisible();
});

test.describe('admin društva', () => {
  test.use({ storageState: statePath('admin') });

  test('grb društva: bira se otključan, javno se vidi uz nivo društva', async ({ page }) => {
    await page.goto('/upravljanje');
    await page.getByRole('navigation', { name: 'Panel društva' }).getByRole('link', { name: /Profil/ }).click();
    const grid = page.getByRole('list', { name: 'Grbovi' });
    await expect(grid.getByRole('button', { name: 'Zlatni vrh: otključava se na nivou društva 10' })).toBeDisabled();
    await grid.getByRole('button', { name: 'Šator' }).click();
    await expect(page.getByText('Grb društva je promijenjen: Šator.')).toBeVisible();

    const anon = await apiAs(null);
    const club = ((await (await anon.get('/api/clubs/')).json()) as Json).results.find((c: Json) => c.name === 'PD Bjelašnica');
    expect(club.avatar).toBe('sator');
    await page.goto(`/drustva/${club.id as number}`);
    await expect(page.getByText(/^Nivo \d+ · /)).toBeVisible();
    // tuđe društvo: 404
    const prenj = ((await (await anon.get('/api/clubs/')).json()) as Json).results.find((c: Json) => c.name === 'PD Prenj');
    expect((await (await apiAs('admin')).put(`/api/manage/${prenj.id as number}/avatar/`, { avatar: 'sator' })).status()).toBe(404);
  });
});
