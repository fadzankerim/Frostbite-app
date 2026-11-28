// Faza B: "Podijeli turu". Tekst iz šablona, izmjena prije dijeljenja, linkovi za dijeljenje,
// slika kartice (PNG) u pregledaču; ništa se ne objavljuje automatski. Tuđa tura nije dostupna.
import { expect } from '@playwright/test';

import { apiAs, clubId, statePath, type Json, test } from './helpers';

test.use({ storageState: statePath('admin'), permissions: ['clipboard-read', 'clipboard-write'] });

type Row = { id: number; name: string; status: { code: string } };

async function publishedTour(): Promise<{ club: number; tour: Row }> {
  const club = await clubId(await apiAs(null), 'PD Bjelašnica');
  const admin = await apiAs('admin');
  const rows = (await (await admin.get(`/api/manage/${club}/tours/`)).json() as Json).upcoming as Row[];
  const tour = rows.find((t) => t.status.code === 'OBJAVLJENA');
  if (!tour) throw new Error('Nema objavljene ture PD Bjelašnica');
  return { club, tour };
}

test('admin priprema objavu: tekst, izmjena, linkovi za dijeljenje i slika', async ({ page }) => {
  const { club, tour } = await publishedTour();
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

  await page.goto(`/upravljanje/${club}/ture/${tour.id}`);
  await page.getByRole('link', { name: 'Podijeli turu' }).click();
  await expect(page).toHaveURL(new RegExp(`/upravljanje/${club}/ture/${tour.id}/podijeli$`));
  await expect(page.getByText('Ništa se ne objavljuje automatski.', { exact: false })).toBeVisible();

  // šablon: naziv ture i link s izvorom mreže
  const tabs = page.getByRole('tablist', { name: 'Mreža' });
  await expect(tabs.getByRole('tab')).toHaveCount(5);
  const text = page.getByLabel('Tekst za Facebook');
  await expect(text).toContainText(tour.name);
  await expect(text).toContainText(`/ture/${tour.id}?izvor=facebook`);
  const fb = page.getByRole('link', { name: /Podijeli na Facebook/ });
  await expect(fb).toHaveAttribute('href', new RegExp(`^https://www\\.facebook\\.com/sharer/sharer\\.php\\?u=https%3A%2F%2F.+%2Fture%2F${tour.id}%3Fizvor%3Dfacebook$`));
  await expect(fb).toHaveAttribute('rel', 'noopener noreferrer');

  // WhatsApp: izmijenjen tekst ide u link za dijeljenje; kopiranje radi
  await tabs.getByRole('tab', { name: 'WhatsApp' }).click();
  const wa = page.getByLabel('Tekst za WhatsApp');
  await wa.fill('Idemo na Bjelašnicu & Vlašić!');
  await expect(page.getByRole('link', { name: /Podijeli na WhatsApp/ }))
    .toHaveAttribute('href', `https://wa.me/?text=${encodeURIComponent('Idemo na Bjelašnicu & Vlašić!')}`);
  await page.getByRole('button', { name: 'Kopiraj tekst' }).click();
  await expect(page.getByText('Tekst je kopiran.')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('Idemo na Bjelašnicu & Vlašić!');
  await page.getByRole('button', { name: 'Vrati prijedlog' }).click();
  await expect(wa).toContainText(tour.name);

  // Instagram: nema linka za dijeljenje ni linka u tekstu (nije klikabilan)
  await tabs.getByRole('tab', { name: 'Instagram' }).click();
  await expect(page.getByLabel('Tekst za Instagram')).not.toContainText('https://');
  await expect(page.getByRole('link', { name: /Podijeli na Instagram/ })).toHaveCount(0);

  // slika kartice: pregled je PNG 1080×1080, preuzimanje daje tura-<id>.png
  const img = page.getByRole('img', { name: /Kartica ture/ });
  await expect(img).toBeVisible();
  const info = await img.evaluate((el: HTMLImageElement) => ({ src: el.src.slice(0, 22), w: el.naturalWidth, h: el.naturalHeight }));
  expect(info).toEqual({ src: 'data:image/png;base64,', w: 1080, h: 1080 });
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /Preuzmi sliku/ }).click(),
  ]);
  expect(download.suggestedFilename()).toBe(`tura-${tour.id}.png`);
  expect(await download.failure()).toBeNull();

  // priča: 1080×1920, posebno ime fajla
  await page.getByText('Priča 1080 × 1920').click();
  const story = page.getByRole('img', { name: /Kartica ture .*Priča/ });
  await expect(story).toBeVisible();
  expect(await story.evaluate((el: HTMLImageElement) => [el.naturalWidth, el.naturalHeight])).toEqual([1080, 1920]);
  const [storyDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /Preuzmi sliku \(PNG, 1080 × 1920\)/ }).click(),
  ]);
  expect(storyDownload.suggestedFilename()).toBe(`tura-${tour.id}-prica.png`);

  // CSP i ostalo: bez grešaka u konzoli
  expect(errors).toEqual([]);
});

test('podijeli turu: tuđe društvo i neobjavljena tura', async () => {
  const { club, tour } = await publishedTour();
  const adminB = await apiAs('adminB');
  expect((await adminB.get(`/api/manage/${club}/tours/${tour.id}/share/`)).status()).toBe(404);
  const prenj = await clubId(await apiAs(null), 'PD Prenj');
  expect((await adminB.get(`/api/manage/${prenj}/tours/${tour.id}/share/`)).status()).toBe(404);
  const hiker = await apiAs('hiker');
  expect((await hiker.get(`/api/manage/${club}/tours/${tour.id}/share/`)).status()).toBe(404);

  const admin = await apiAs('admin');
  const rows = (await (await admin.get(`/api/manage/${club}/tours/`)).json() as Json).upcoming as Row[];
  const draft = rows.find((t) => t.status.code === 'NACRT');
  if (draft) {
    const r = await admin.get(`/api/manage/${club}/tours/${draft.id}/share/`);
    expect(r.status()).toBe(400);
  }
});
