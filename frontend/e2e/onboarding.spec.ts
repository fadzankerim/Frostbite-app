// Onboarding „Prvi uspon“ (P39): novi korisnik prolazi kampove do vrha, podaci se čuvaju,
// a nakon vrha se više ne vraća na /dobrodosli.
import { expect } from '@playwright/test';

import { apiAs, loginApi, loginOk, test, type Json } from './helpers';

const PW = 'Uspon-Do-Vrha-2026';

async function register(email: string) {
  const anon = await apiAs(null);
  expect((await anon.post('/api/auth/register/', {
    email, firstName: 'Nina', lastName: 'Uspon', phone: '', password: PW, passwordConfirm: PW,
  })).status()).toBe(201);
}

test('novi planinar se penje do vrha i podaci su sačuvani', async ({ page }) => {
  const email = `uspon-${Date.now()}@primjer.ba`;
  await register(email);
  await loginOk(page, email, PW, '/moje-prijave');
  await expect(page).toHaveURL(/\/dobrodosli\?next=%2Fmoje-prijave$/);   // kapija čuva odredište

  await expect(page.getByRole('heading', { name: 'Dobro došao/la, Nina!' })).toBeFocused();
  await page.getByRole('button', { name: /Kreni na uspon/ }).click();

  // kamp 1: ime i avatar
  await expect(page.getByRole('heading', { name: 'Ko se penje s nama?' })).toBeVisible();
  await page.getByLabel('Prezime').fill('Vrhović');
  await page.getByRole('button', { name: 'Lisica' }).click();
  await expect(page.getByRole('button', { name: 'Lisica' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: /Dalje, prema vrhu/ }).click();

  // kamp 2: sigurnost
  await expect(page.getByRole('heading', { name: 'Sigurnost na prvom mjestu' })).toBeVisible();
  await page.getByLabel('Hitni kontakt (ime)').fill('Amra Vrhović');
  await page.getByLabel('Hitni kontakt (telefon)').fill('061 222 333');
  await page.getByRole('button', { name: /Dalje, prema vrhu/ }).click();

  // kamp 3: privatnost
  await expect(page.getByRole('heading', { name: 'Ko vidi tvoj profil?' })).toBeVisible();
  await page.getByText('Tajni jeti').click();
  await page.getByRole('button', { name: /Dalje, prema vrhu/ }).click();

  // kamp 4: o meni (ideja se dodaje klikom)
  await expect(page.getByRole('heading', { name: 'Nešto o tebi' })).toBeVisible();
  await page.getByLabel('Grad').fill('Sarajevo');
  await page.getByRole('button', { name: /Volim zimske ture/ }).click();
  await expect(page.getByLabel('Kratko o sebi')).toHaveValue('Volim zimske ture.');
  await page.getByRole('button', { name: /Na vrh/ }).click();

  await expect(page.getByRole('heading', { name: 'Bravo, Nina! Stigli smo na vrh.' })).toBeVisible();

  // zadnji korak: kako aplikacija radi i šta korisnik dobija (4 koraka, strelice i dugmad)
  await page.getByRole('button', { name: /Kako Frostbite radi/ }).click();
  await expect(page.getByRole('heading', { name: 'Pronađi turu po svojoj mjeri' })).toBeFocused();
  await expect(page.getByText('Šta dobijaš:')).toBeVisible();
  await page.getByRole('button', { name: /^Dalje/ }).click();
  await expect(page.getByRole('heading', { name: 'Prijavi se jednim klikom' })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('heading', { name: 'Spremi se za stazu' })).toBeVisible();
  await page.getByRole('button', { name: 'Nazad' }).click();
  await expect(page.getByRole('heading', { name: 'Prijavi se jednim klikom' })).toBeVisible();
  await page.getByRole('button', { name: /Korak 4/ }).click();
  await expect(page.getByRole('heading', { name: 'Pokaži QR, osvoji vrh' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Dalje/ })).toHaveCount(0);
  await page.getByRole('link', { name: 'Nastavi gdje sam stao' }).click();
  await expect(page).toHaveURL('/moje-prijave');

  const api = await loginApi(email, PW);
  const me = (await (await api.get('/api/auth/me/')).json() as Json).user as Json;
  expect(me.onboardingDone).toBe(true);
  expect(me.lastName).toBe('Vrhović');
  expect(me.avatar).toBe('lisica');
  const profile = await (await api.get('/api/me/profile/')).json() as Json;
  expect(profile.emergencyContactName).toBe('Amra Vrhović');
  expect((await (await api.get('/api/me/privacy/')).json() as Json).profilePublic).toBe(false);
  expect((await (await api.get('/api/me/about/')).json() as Json).city).toBe('Sarajevo');

  await page.goto('/profil');                                   // nakon vrha nema više preusmjeravanja
  await expect(page).toHaveURL('/profil');
});

test('opcioni kampovi se mogu preskočiti', async ({ page }) => {
  const email = `preskok-${Date.now()}@primjer.ba`;
  await register(email);
  await loginOk(page, email, PW);
  await expect(page).toHaveURL('/dobrodosli');
  await page.getByRole('button', { name: /Kreni na uspon/ }).click();
  await page.getByRole('button', { name: /Dalje, prema vrhu/ }).click();
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Preskoči ovaj kamp' }).click();
  await expect(page.getByRole('heading', { name: /Stigli smo na vrh/ })).toBeVisible();
  await page.getByRole('link', { name: 'Preskoči, znam kako' }).click();     // vodič kroz aplikaciju je opcion
  await expect(page).toHaveURL('/ture');
});
