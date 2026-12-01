// Samostalni vodič (P33-P35): zahtjev s licencom, odluka sistemskog admina, uloga organizatora.
// Demo: planinar2 traži status, sistemski admin odobrava.
import { expect } from '@playwright/test';

import { apiAs, statePath, test, type Json } from './helpers';

test.describe.serial('samostalni vodič', () => {
  test.describe('zahtjev', () => {
    test.use({ storageState: statePath('hiker2') });

    test('planinar šalje zahtjev; greške servera su uz polja', async ({ page }) => {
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

    test('sistemski admin odobrava; planinar dobija ulogu organizatora', async ({ page }) => {
      await page.goto('/sistem/vodici');
      const row = page.getByRole('listitem').filter({ hasText: 'PSBiH-E2E-1' });
      await expect(row).toContainText('Planinarski savez BiH');
      await row.getByRole('button', { name: 'Odobri' }).click();
      await expect(row.getByText('Odobren')).toBeVisible();
      const me = (await (await (await apiAs('hiker2')).get('/api/auth/me/')).json()) as Json;
      expect(me.user.roles.organizer).toBe(true);
    });
  });
});
