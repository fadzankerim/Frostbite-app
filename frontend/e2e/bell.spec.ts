// Zvono (obavještenja u aplikaciji): novo obavještenje admina društva, otvaranje vodi na stranicu,
// označavanje kao pročitano; tuđa obavještenja se ne mogu označiti; nema osvježavanja u pozadini.
import { expect } from '@playwright/test';

import { apiAs, clubId, statePath, type Json, test } from './helpers';

test.use({ storageState: statePath('adminB') });

test('zvono: zahtjev za članstvo stiže adminu društva', async ({ page }) => {
  const prenj = await clubId(await apiAs(null), 'PD Prenj');
  const inboxCalls: string[] = [];
  page.on('request', (r) => { if (r.url().includes('/api/me/inbox/')) inboxCalls.push(r.method()); });

  await page.goto('/');
  const bell = page.getByRole('button', { name: /^Obavještenja/ });
  await expect(bell).toBeVisible();

  // planinar traži članstvo -> admin PD Prenj dobija obavještenje
  const hiker2 = await apiAs('hiker2');
  expect((await hiker2.post(`/api/clubs/${prenj}/membership/`)).status()).toBe(201);

  await bell.click();                                       // otvaranje uvijek osvježava listu
  const panel = page.getByRole('region', { name: 'Obavještenja' });
  const item = panel.getByRole('link', { name: /Novi zahtjev za članstvo: PD Prenj/ });
  await expect(item).toBeVisible();
  await expect(item).toContainText('novo');
  await expect(bell).toHaveAccessibleName(/nepročitan/);

  await item.click();
  await expect(page).toHaveURL(new RegExp(`/upravljanje/${prenj}/clanovi$`));
  await expect(panel).toBeHidden();

  await bell.click();
  await expect(panel.getByRole('link', { name: /Novi zahtjev za članstvo: PD Prenj/ })).not.toContainText('novo');
  const markAll = panel.getByRole('button', { name: 'Označi sve kao pročitano' });
  if (await markAll.isVisible()) await markAll.click();
  await expect(bell).toHaveAccessibleName('Obavještenja');
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();

  // bez osvježavanja u pozadini: 5 s mirovanja ne šalje nijedan zahtjev
  const before = inboxCalls.length;
  await page.waitForTimeout(5000);
  expect(inboxCalls.length).toBe(before);
});

test('zvono: tuđa obavještenja se ne vide i ne mogu se označiti', async () => {
  const adminB = await apiAs('adminB');
  const own = (await (await adminB.get('/api/me/inbox/')).json() as Json).results as { id: number }[];
  const hiker = await apiAs('hiker');
  const before = (await (await hiker.get('/api/me/inbox/')).json() as Json).results as { id: number }[];
  expect(before.map((n) => n.id).some((id) => own.some((o) => o.id === id))).toBe(false);
  if (own.length) {
    const unreadBefore = ((await (await adminB.get('/api/me/inbox/')).json()) as Json).unread as number;
    const r = await hiker.post('/api/me/inbox/read/', { ids: own.map((n) => n.id) });
    expect(r.status()).toBe(200);
    expect(((await (await adminB.get('/api/me/inbox/')).json()) as Json).unread).toBe(unreadBefore);
  }
  expect((await (await apiAs(null)).get('/api/me/inbox/')).status()).toBe(403);
});
