// Evaluacija ture nakon povratka: ocjenu daje samo prisutni učesnik; društvo je vidi bez imena, a
// komentar postaje javna recenzija na profilu vodiča samo uz izričit pristanak (P36).
// Demo podaci: „Jahorina: Ogorjelica“ (PD Bjelašnica) održana je prije 25 dana; planinar1 i
// planinar2 su bili prisutni.
import { expect } from '@playwright/test';

import { apiAs, clubId, statePath, type Json, test } from './helpers';

const TOUR = 'Jahorina: Ogorjelica';

async function registrationId(role: 'hiker' | 'hiker2'): Promise<number> {
  const d = (await (await (await apiAs(role)).get('/api/me/registrations/')).json()) as Json;
  const r = (d.history as { id: number; tour: { name: string } }[]).find((x) => x.tour.name === TOUR);
  if (!r) throw new Error(`Nema prijave na ${TOUR}`);
  return r.id;
}

async function adminTourUrl(): Promise<{ api: Awaited<ReturnType<typeof apiAs>>; path: string; apiPath: string }> {
  const club = await clubId(await apiAs(null), 'PD Bjelašnica');
  const api = await apiAs('admin');
  const past = ((await (await api.get(`/api/manage/${club}/tours/`)).json()) as Json).past as { id: number; name: string }[];
  const t = past.find((x) => x.name === TOUR)!;
  return { api, path: `/upravljanje/${club}/ture/${t.id}`, apiPath: `/api/manage/${club}/tours/${t.id}/` };
}

test.describe('planinar ocjenjuje turu', () => {
  test.use({ storageState: statePath('hiker') });

  test('prisutni planinar ocijeni turu, admin vidi zbir bez imena', async ({ page }) => {
    // drugi prisutni učesnik ocjenjuje preko API-ja, s komentarom
    const hiker2 = await apiAs('hiker2');
    const r2 = await hiker2.post(`/api/me/registrations/${await registrationId('hiker2')}/feedback/`,
      { rating: 3, comment: 'Spust je bio predug za početnike.' });
    expect(r2.status()).toBe(200);

    await page.goto('/moje-prijave');
    const row = page.getByRole('listitem').filter({ hasText: TOUR });
    await row.getByRole('button', { name: 'Ocijeni turu' }).click();
    const form = row.getByRole('form', { name: 'Ocjena ture' });
    await expect(form.getByRole('button', { name: 'Pošalji ocjenu' })).toBeDisabled();
    const five = form.getByRole('radio', { name: '5 – Odlično' });
    await form.locator('label').filter({ hasText: '5 – Odlično' }).click();   // klik na zvjezdicu
    await expect(five).toBeChecked();
    await form.getByLabel('Komentar (nije obavezan)').fill('Odličan vodič i pogled s vrha!');
    await form.locator('label').filter({ hasText: 'Teža' }).click();          // težina po osjećaju (P24)
    await expect(form.getByRole('radio', { name: 'Teža' })).toBeChecked();
    await expect(form.getByRole('checkbox', { name: /Objavi komentar na profilu vodiča/ })).not.toBeChecked();   // zadano privatno
    await form.getByRole('checkbox', { name: /Objavi komentar na profilu vodiča/ }).check();
    await form.getByRole('button', { name: 'Pošalji ocjenu' }).click();
    await expect(row.getByText('Hvala! Komentar je objavljen na profilu vodiča.')).toBeVisible();
    await expect(row.getByRole('img', { name: 'Ocjena 5 od 5' })).toBeVisible();
    await expect(row.getByRole('button', { name: 'Izmijeni' })).toBeVisible();

    const { api, path, apiPath } = await adminTourUrl();
    const fb = ((await (await api.get(apiPath)).json()) as Json).feedback;
    expect(fb.count).toBeGreaterThanOrEqual(2);
    expect(JSON.stringify(fb)).not.toMatch(/Dževad|planinar1|planinar2|Planinar/);
    expect((fb.difficulty as { code: string; count: number }[]).find((d) => d.code === 'TEZA')!.count).toBeGreaterThanOrEqual(1);

    const admin = await page.context().browser()!.newContext({ storageState: statePath('admin'), ignoreHTTPSErrors: true });
    const adminPage = await admin.newPage();
    await adminPage.goto(path);
    const section = adminPage.getByRole('region', { name: 'Ocjene učesnika ture' });
    await expect(section.getByText('Odličan vodič i pogled s vrha!')).toBeVisible();
    await expect(section.getByText('Spust je bio predug za početnike.')).toBeVisible();
    await expect(section.getByText('Težina po osjećaju učesnika')).toBeVisible();
    await expect(section).not.toContainText('Dževad');
    await admin.close();

    // javna recenzija na profilu vodiča ture; privatni komentar (planinar2, bez pristanka) se ne vidi
    const apps = ((await (await api.get(apiPath)).json()) as Json).guideApplications as { status: { code: string }; person: { id: number } }[];
    const guideId = apps.find((a) => a.status.code === 'ODOBREN')!.person.id;
    await page.goto(`/planinari/${guideId}`);
    await page.getByRole('tab', { name: /Recenzije/ }).click();
    await expect(page.getByText('Odličan vodič i pogled s vrha!')).toBeVisible();
    await expect(page.getByText('Spust je bio predug za početnike.')).toHaveCount(0);
  });
});

test('ocjena: odsutni i tuđi ne mogu, rok i vrijednost se provjeravaju', async () => {
  const id = await registrationId('hiker');
  // tuđa prijava: 404 (bez otkrivanja da postoji)
  expect((await (await apiAs('guide')).post(`/api/me/registrations/${id}/feedback/`, { rating: 5 })).status()).toBe(404);
  // bez CSRF tokena: odbijeno
  expect((await (await apiAs('hiker')).post(`/api/me/registrations/${id}/feedback/`, { rating: 5 }, { csrf: false })).status()).toBe(403);
  // neispravna ocjena
  const hiker = await apiAs('hiker');
  for (const rating of [0, 6, '4', 2.5]) {
    expect((await hiker.post(`/api/me/registrations/${id}/feedback/`, { rating })).status()).toBe(400);
  }
  // ture starije od 30 dana se više ne mogu ocijeniti
  const d = (await (await hiker.get('/api/me/registrations/')).json()) as Json;
  const old = (d.history as { id: number; tour: { name: string }; feedback: Json }[]).find((x) => x.tour.name === 'Visočica: Džamija')!;
  expect(old.feedback).toBeNull();
  expect((await hiker.post(`/api/me/registrations/${old.id}/feedback/`, { rating: 4 })).status()).toBe(400);
});
