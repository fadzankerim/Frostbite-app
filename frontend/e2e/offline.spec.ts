// Offline paket ture (P28): sačuvaj za teren, otvori bez signala, bez ličnih podataka u kešu,
// brisanje pri odjavi. Vlastita sesija (svjež login), da odjava ne pokvari dijeljene sesije.
import { expect, test } from '@playwright/test';

import { loginOk, USERS } from './helpers';

test.use({ storageState: { cookies: [], origins: [] } });

test('sačuvana tura radi bez signala i briše se pri odjavi', async ({ page, context }, testInfo) => {
  await loginOk(page, USERS.hiker, undefined, '/moje-prijave');
  const row = page.locator('li.reg-row').filter({ hasText: 'Bjelašnica: Opservatorija' });
  await row.getByRole('button', { name: 'Sačuvaj za teren' }).click();
  await expect(row.getByRole('link', { name: 'Na terenu ✓' })).toBeVisible();

  // u kešu su samo podaci o turi: bez QR tokena, kontakata, zdravstvenih napomena i emaila
  const cached = await page.evaluate(async () => {
    const c = await caches.open('fb-offline-data');
    const out: string[] = [];
    for (const r of await c.keys()) out.push(await (await c.match(r))!.text());
    return out.join('\n');
  });
  expect(cached).toContain('Bjelašnica: Opservatorija');
  for (const secret of ['fbp:', '@primjer.ba', 'healthNotes', 'emergency', 'phone', 'myRegistration']) {
    expect(cached).not.toContain(secret);
  }

  // service worker je instaliran (ljuska aplikacije za rad bez mreže)
  const reg = await page.evaluate(() => navigator.serviceWorker.register('/sw.js').then(() => 'ok', (e: unknown) => String(e)));
  expect(reg).toBe('ok');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload();                                    // stranica pod kontrolom workera

  await context.setOffline(true);
  await page.goto('/teren');
  await expect(page.getByText('Bez signala. Prikazuje se ono što je sačuvano na uređaju.')).toBeVisible();
  await page.getByRole('link', { name: /Bjelašnica: Opservatorija/ }).click();
  await expect(page.getByRole('heading', { name: 'Bjelašnica: Opservatorija' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Polazak' })).toContainText('°');
  await expect(page.getByRole('img', { name: /Skica rute ture/ })).toBeVisible();
  await page.waitForTimeout(1300);                       // animacija profila visine
  await page.screenshot({ path: testInfo.outputPath('na-terenu.png'), fullPage: true });
  await context.setOffline(false);

  await page.goto('/moje-prijave');
  await page.locator('.user-btn').click();
  await page.getByRole('button', { name: 'Odjava' }).click();
  await expect(page.getByRole('link', { name: 'Prijava' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => caches.has('fb-offline-data'))).toBe(false);
});
