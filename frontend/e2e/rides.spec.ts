// Dijeljenje prevoza (P29): oglas, javljanje, prihvatanje i poruke među učesnicima iste ture;
// ko nije na turi ne vidi ništa (404).
import { expect } from '@playwright/test';

import { apiAs, statePath, test, tourId } from './helpers';

test('prevoz: planinar nudi, drugi traži mjesto, dogovor porukama', async ({ browser }, testInfo) => {
  const id = await tourId(await apiAs(null), 'Bjelašnica: Opservatorija');
  const open = async (state: Parameters<typeof statePath>[0]) => {
    const ctx = await browser.newContext({ storageState: statePath(state), ignoreHTTPSErrors: true });
    const page = await ctx.newPage();
    const badge = page.getByRole('dialog').filter({ has: page.getByRole('button', { name: 'Super!' }) });
    await page.addLocatorHandler(badge, async (d) => { await d.getByRole('button', { name: 'Super!' }).click(); });
    return { ctx, page };
  };

  const a = await open('hiker');                       // planinar1, prijavljen na turu
  await a.page.goto(`/prevoz/${id}`);
  await expect(a.page.getByRole('heading', { name: 'Prevoz: Bjelašnica: Opservatorija' })).toBeVisible();
  const form = a.page.getByRole('form', { name: 'Novi oglas za prevoz' });
  await form.getByLabel('Odakle').fill('Sarajevo, Ilidža');
  await form.getByLabel('Slobodnih mjesta').fill('2');
  await form.getByRole('button', { name: 'Objavi oglas' }).click();
  await expect(a.page.getByText('Vaš oglas', { exact: true })).toBeVisible();
  await expect(form).toHaveCount(0);                   // jedan oglas po turi

  const b = await open('hiker2');                      // planinar2, prijavljen na istu turu
  await b.page.goto(`/prevoz/${id}`);
  const card = b.page.getByRole('listitem').filter({ hasText: 'Sarajevo, Ilidža' });
  await card.getByRole('button', { name: 'Tražim mjesto' }).click();
  await expect(card.getByText('Čeka odgovor')).toBeVisible();

  await a.page.getByRole('button', { name: 'Osvježi' }).click();
  await a.page.getByRole('button', { name: 'Prihvati' }).click();
  await expect(a.page.getByText('Prihvaćeno')).toBeVisible();
  const thread = a.page.getByRole('region', { name: /Dogovor:/ });
  await thread.getByLabel('Poruka').fill('Polazim u 6:30 s pumpe na Stupu.');
  await thread.getByRole('button', { name: 'Pošalji' }).click();
  await expect(thread.getByText('Polazim u 6:30 s pumpe na Stupu.')).toBeVisible();

  await b.page.reload();
  await expect(b.page.getByText('Polazim u 6:30 s pumpe na Stupu.')).toBeVisible();
  const members = b.page.locator('.ride-members');
  await expect(members).toContainText('U dogovoru');
  await expect(members.getByRole('link', { name: 'Profil: Dževad P.' })).toBeVisible();      // ime vodi na profil
  await expect(members).toContainText('Kerim P.');
  await b.page.screenshot({ path: testInfo.outputPath('prevoz.png'), fullPage: true });

  const c = await open('guideB');                      // vodič drugog društva: nije na turi
  const r = await c.page.request.get(`/api/tours/${id}/rides/`);
  expect(r.status()).toBe(404);

  // čišćenje: uklanjanje oglasa briše i dogovor
  await a.page.getByRole('button', { name: 'Ukloni oglas' }).click();
  await a.page.getByRole('button', { name: 'Da' }).click();
  await expect(a.page.getByText('Još nema oglasa. Budite prvi!')).toBeVisible();
  for (const x of [a, b, c]) await x.ctx.close();
});
