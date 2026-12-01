// Samostalni vodič (P33-P35): zahtjev s licencom, odluka sistemskog admina, vlastita tura, prijava,
// način plaćanja, evidencija uplate i zarada.
// Demo: vodič drugog društva (guideB) traži status samostalnog vodiča, sistemski admin odobrava.
// Ne koristi planinare: profil vodiča je uvijek javan, a testovi privatnosti mijenjaju njihov profil.
import { expect } from '@playwright/test';

import { apiAs, statePath, test, type Json } from './helpers';

function local(daysFromNow: number): string {
  const d = new Date(Date.now() + daysFromNow * 86_400_000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T08:00`;
}

test.describe.serial('samostalni vodič', () => {
  test.describe('zahtjev', () => {
    test.use({ storageState: statePath('guideB') });

    test('vodič šalje zahtjev; greške servera su uz polja', async ({ page }) => {
      await page.goto('/vodic/samostalno');
      await expect(page.getByRole('heading', { level: 1, name: 'Samostalni vodič' })).toBeVisible();
      const form = page.getByRole('form', { name: 'Zahtjev za samostalnog vodiča' });
      await form.getByLabel('Godine iskustva u vođenju').fill('90');
      await form.getByRole('button', { name: 'Pošalji zahtjev' }).click();
      await expect(form.getByText('Najviše 70 godina.')).toBeVisible();
      await form.getByLabel('Broj licence vodiča').fill('PSBiH-E2E-1');
      await form.getByLabel('Izdavalac licence').fill('Planinarski savez BiH');
      await form.getByLabel('Godine iskustva u vođenju').fill('5');
      await form.getByLabel('Regije (opciono)').fill('Bjelašnica');
      await form.getByLabel('Način plaćanja (opciono)').fill('Gotovina na polasku.');
      await form.getByRole('button', { name: 'Pošalji zahtjev' }).click();
      await expect(page.getByRole('status').filter({ hasText: 'Čeka odluku sistemskog admina' })).toBeVisible();
    });
  });

  test.describe('odluka', () => {
    test.use({ storageState: statePath('sys') });

    test('sistemski admin odobrava; vodič dobija ulogu organizatora', async ({ page }) => {
      await page.goto('/sistem/vodici');
      const row = page.getByRole('listitem').filter({ hasText: 'PSBiH-E2E-1' });
      await expect(row).toContainText('Planinarski savez BiH');
      await row.getByRole('button', { name: 'Odobri' }).click();
      await expect(row.getByText('Odobren')).toBeVisible();
      const me = (await (await (await apiAs('guideB')).get('/api/auth/me/')).json()) as Json;
      expect(me.user.roles.organizer).toBe(true);
    });
  });

  test.describe('vlastita tura', () => {
    test.use({ storageState: statePath('guideB') });

    test('organizator pravi i objavljuje turu; javna je s oznakom samostalnog vodiča', async ({ page }) => {
      const name = `Solo E2E ${Date.now()}`;
      await page.goto('/organizator/ture');
      await expect(page.getByRole('navigation', { name: 'Panel samostalnog vodiča' })).toBeVisible();
      await page.getByRole('link', { name: /Nova tura/ }).click();
      await page.getByLabel('Naziv ture').fill(name);
      await page.getByLabel('Regija').fill('Bjelašnica');
      await page.getByLabel('Polazak').fill(local(12));
      await page.getByLabel('Rok prijave').fill(local(11));
      await page.getByLabel('Mjesto okupljanja').fill('Babin Do');
      await page.getByLabel('Dužina (km)').fill('11');
      await page.getByLabel('Uspon (m)').fill('700');
      await page.getByLabel('Trajanje (h)').fill('6');
      await page.getByLabel('Maks. učesnika').fill('6');
      await page.getByLabel('Cijena (KM)').fill('30');
      await expect(page.getByText('Samo za članove')).toHaveCount(0);           // nema društva
      await page.getByRole('button', { name: /Sačuvaj|Kreiraj/ }).click();
      await expect(page.getByText('Tura je sačuvana kao nacrt.', { exact: false })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Vodiči' })).toHaveCount(0);
      await page.getByRole('button', { name: 'Objavi turu' }).click();
      await page.getByRole('button', { name: 'Da' }).click();
      await expect(page.getByText('Tura je objavljena.')).toBeVisible();

      const anon = await apiAs(null);
      const list = (await (await anon.get('/api/tours/?host=samostalni')).json() as Json).results as { id: number; name: string }[];
      const tour = list.find((t) => t.name === name);
      expect(tour).toBeTruthy();
      await page.goto(`/ture/${tour!.id}`);
      await expect(page.locator('.detail-head').getByText('Samostalni vodič', { exact: true })).toBeVisible();
      const me = ((await (await (await apiAs('guideB')).get('/api/auth/me/')).json()) as Json).user as Json;
      await expect(page.getByRole('link', { name: `Profil: ${me.firstName} ${me.lastName[0]}.` }).first()).toBeVisible();
    });
  });

  test.describe('prijava kod organizatora', () => {
    test.use({ storageState: statePath('hiker') });

    test('planinar se prijavi i vidi način plaćanja', async ({ page }) => {
      const anon = await apiAs(null);
      const list = (await (await anon.get('/api/tours/?host=samostalni')).json() as Json).results as { id: number; name: string }[];
      const tour = list.filter((t) => t.name.startsWith('Solo E2E')).at(-1)!;
      await page.goto(`/ture/${tour.id}`);
      await expect(page.getByText('Plaćanje vodiču')).toHaveCount(0);
      await page.getByRole('button', { name: /Prijavi se/ }).first().click();
      await expect(page.getByText('Plaćanje vodiču')).toBeVisible();
      await expect(page.getByText('Gotovina na polasku.')).toBeVisible();
    });
  });

  test.describe('uplata i zarada', () => {
    test.use({ storageState: statePath('guideB') });

    test('organizator evidentira uplatu; zarada i status kod planinara se ažuriraju', async ({ page }) => {
      const anon = await apiAs(null);
      const list = (await (await anon.get('/api/tours/?host=samostalni')).json() as Json).results as { id: number; name: string }[];
      const tour = list.filter((t) => t.name.startsWith('Solo E2E')).at(-1)!;
      await page.goto(`/organizator/ture/${tour.id}`);
      await page.getByRole('button', { name: /^Označi da je platio\/la: / }).first().click();
      await expect(page.getByText('✓ Plaćeno 30,00 KM')).toBeVisible();

      await page.getByRole('navigation', { name: 'Panel samostalnog vodiča' }).getByRole('link', { name: 'Zarada' }).click();
      await expect(page.locator('.stat-tile').filter({ has: page.getByText('Naplaćeno', { exact: true }) })).toContainText('30,00');
      await expect(page.getByRole('row').filter({ hasText: tour.name })).toContainText('1/1');

      const mine = (await (await (await apiAs('hiker')).get('/api/me/registrations/')).json() as Json).upcoming as Json[];
      expect(mine.find((r) => r.tour.id === tour.id).paid).toBe(true);
    });
  });
});
