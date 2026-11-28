// Obnavljanje lozinke emailom: kod stiže stvarnim emailom (Mailpit u E2E stacku), upisuje se u formu,
// pogrešan kod se odbija, a odgovor na zahtjev ne otkriva da li nalog postoji.
import { expect, type APIRequestContext } from '@playwright/test';

import { apiAs, type Json, test } from './helpers';

const MAILPIT = 'http://127.0.0.1:8025';
const OLD = 'Pocetna-Lozinka-Vlasic-1';
const NEW = 'Nova-Lozinka-Treskavica-2';

/** Čeka email za primaoca (notifier šalje svake 2 s) i vraća njegov tekst. */
async function mailFor(request: APIRequestContext, to: string, subject: string): Promise<string> {
  for (let i = 0; i < 30; i++) {
    const list = await (await request.get(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}" subject:"${subject}"`)}`)).json() as Json;
    const id = list.messages?.[0]?.ID as string | undefined;
    if (id) return ((await (await request.get(`${MAILPIT}/api/v1/message/${id}`)).json()) as Json).Text as string;
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`Email "${subject}" za ${to} nije stigao`);
}

test('zaboravljena lozinka: kod emailom, pogrešan kod, nova lozinka', async ({ page, request }) => {
  const email = `obnova-${Date.now()}@primjer.ba`;
  const anon = await apiAs(null);
  expect((await anon.post('/api/auth/register/', {
    email, firstName: 'Lejla', lastName: 'Obnova', phone: '', password: OLD, passwordConfirm: OLD,
  })).status()).toBe(201);

  await page.goto('/prijava');
  await page.getByRole('link', { name: 'Zaboravili ste lozinku?' }).click();
  await expect(page).toHaveURL(/\/lozinka\/zaboravljena$/);
  await page.getByLabel('Email naloga').fill(email);
  await page.getByRole('button', { name: /Pošalji kod/ }).click();
  await expect(page.getByRole('heading', { name: 'Upišite kod iz emaila.' })).toBeVisible();
  const done = await page.getByRole('status').filter({ hasText: 'Ako aktivan nalog' }).textContent();

  const text = await mailFor(request, email, 'Kod za obnavljanje lozinke');
  const code = /\b(\d{4} \d{4})\b/.exec(text)?.[1];
  expect(code).toBeTruthy();
  expect(text).toContain('https://localhost:8443/lozinka/zaboravljena');
  expect(text).not.toMatch(/https:\/\/\S*\d{4}\s?\d{4}/);          // kod nikad nije u linku

  // pogrešan kod: generička poruka, lozinka ostaje ista
  const wrong = code === '0000 0000' ? '1111 1111' : '0000 0000';
  await page.getByLabel('Kod iz emaila').fill(wrong);
  await page.getByLabel('Nova lozinka', { exact: true }).fill(NEW);
  await page.getByLabel('Ponovite novu lozinku').fill(NEW);
  await page.getByRole('button', { name: /Postavi novu lozinku/ }).click();
  await expect(page.getByText('Kod nije ispravan ili je istekao.', { exact: false })).toBeVisible();

  await page.getByLabel('Kod iz emaila').fill(code!);
  await page.getByLabel('Nova lozinka', { exact: true }).fill(NEW);
  await page.getByLabel('Ponovite novu lozinku').fill(NEW);
  await page.getByRole('button', { name: /Postavi novu lozinku/ }).click();
  await expect(page).toHaveURL(/\/prijava$/);
  await expect(page.getByText('Lozinka je promijenjena. Prijavite se novom lozinkom.')).toBeVisible();

  // stara lozinka više ne radi, nova radi; stiže i sigurnosno obavještenje
  expect((await anon.post('/api/auth/login/', { email, password: OLD })).status()).toBe(400);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Lozinka', { exact: true }).fill(NEW);
  await page.getByRole('button', { name: /Prijavi se/ }).click();
  await expect(page).not.toHaveURL(/\/prijava/);
  expect(await mailFor(request, email, 'Lozinka je promijenjena')).toContain('ostale sesije su odjavljene');

  // nepostojeći nalog: isti odgovor, bez emaila
  const other = await apiAs(null);
  const unknown = await other.post('/api/auth/password-reset/', { email: `nema-${Date.now()}@primjer.ba` });
  expect(unknown.status()).toBe(200);
  expect(((await unknown.json()) as Json).detail).toBe(done?.trim());
});
