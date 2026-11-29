// Javnost (bez prijave): šta se vidi, a šta ne, i da zaštićene stranice traže prijavu.
import { expect } from '@playwright/test';

import { apiAs, type Json, test } from './helpers';

test('početna: vodič u koracima radi mišem i tastaturom', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Četiri koraka za svaku ulogu' })).toBeVisible();
  const tabs = page.getByRole('tablist', { name: 'Uloga' });
  await tabs.getByRole('tab', { name: 'Vodič' }).click();
  await expect(tabs.getByRole('tab', { name: 'Vodič' })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowRight');
  await expect(tabs.getByRole('tab', { name: 'Društvo' })).toHaveAttribute('aria-selected', 'true');
  await expect(tabs.getByRole('tab', { name: 'Društvo' })).toBeFocused();
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: /Dalje/ }).click();
  await expect(page.getByRole('link', { name: /Registruj društvo/ })).toBeVisible();
});

test('početna: galerija bedževa i često postavljana pitanja', async ({ page }) => {
  const api = await apiAs(null);
  const catalog = (await (await api.get('/api/badges/')).json() as Json).results as unknown[];
  await page.goto('/');
  await expect(page.locator('.badge-gallery li')).toHaveCount(catalog.length);
  const q = page.locator('details').filter({ hasText: 'Ko vidi moje zdravstvene napomene' });
  await q.locator('summary').click();
  await expect(q).toHaveAttribute('open', '');
});

test('ture: objavljene su javne, nacrt nije', async ({ page }) => {
  await page.goto('/ture');
  await expect(page.getByText('Bjelašnica: Opservatorija').first()).toBeVisible();
  await expect(page.getByText('Nacrt: Visočica')).toHaveCount(0);
});

test('društva: društvo na čekanju nije javno', async ({ page }) => {
  await page.goto('/drustva');
  await expect(page.getByText('PD Bjelašnica').first()).toBeVisible();
  await expect(page.getByText('PD Na čekanju')).toHaveCount(0);
});

for (const path of ['/profil', '/moje-prijave', '/moja-clanstva', '/vodic', '/upravljanje', '/sistem', '/drustva/novo']) {
  test(`zaštićena stranica traži prijavu: ${path}`, async ({ page }) => {
    await page.goto(path);
    await expect(page).toHaveURL(`/prijava?next=${encodeURIComponent(path)}`);
  });
}

test('nepostojeća stranica daje 404 prikaz', async ({ page }) => {
  await page.goto('/ova-stranica-ne-postoji');
  await expect(page.getByRole('heading', { name: 'Ova staza ne postoji.' })).toBeVisible();
});

test('prijava na turu bez naloga vodi na prijavu i nazad na turu', async ({ page }) => {
  await page.goto('/ture');
  await page.getByText('Igman zimska šetnja').first().click();
  await page.getByRole('link', { name: /Prijavi se/ }).click();
  await expect(page).toHaveURL(/\/prijava\?next=%2Fture%2F\d+$/);
});

test.describe('podijeli turu (bez naloga)', () => {
  test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

  test('linkovi za dijeljenje i kopiranje linka', async ({ page, baseURL }) => {
    await page.goto('/ture');
    await page.getByText('Igman zimska šetnja').first().click();
    await expect(page).toHaveURL(/\/ture\/\d+$/);
    const id = Number(new URL(page.url()).pathname.split('/').pop());
    const share = page.getByRole('region', { name: 'Podijeli turu' });
    const link = (net: string) => `${baseURL}/ture/${id}?izvor=${net}`;

    const wa = share.getByRole('link', { name: /WhatsApp/ });
    const href = await wa.getAttribute('href');
    expect(href).toMatch(/^https:\/\/wa\.me\/\?text=/);
    const text = decodeURIComponent(href!.split('text=')[1]!);
    expect(text).toContain('Igman zimska šetnja');
    expect(text).toContain(link('whatsapp'));
    await expect(wa).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(share.getByRole('link', { name: /Facebook/ }))
      .toHaveAttribute('href', `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(link('facebook'))}`);
    await expect(share.getByRole('link', { name: /Viber/ })).toHaveAttribute('href', /^viber:\/\/forward\?text=/);
    await expect(share.getByRole('link', { name: /Email/ })).toHaveAttribute('href', /^mailto:\?subject=/);

    await share.getByRole('button', { name: 'Kopiraj link' }).click();
    await expect(share.getByText('Link je kopiran.')).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`${baseURL}/ture/${id}`);

    // link s ?izvor= otvara istu turu
    await page.goto(`/ture/${id}?izvor=whatsapp`);
    await expect(page.getByRole('heading', { level: 1, name: 'Igman zimska šetnja' })).toBeVisible();
  });
});

test('profil visine na stranici ture: crosshair, tastatura i tabela', async ({ page }, testInfo) => {
  const api = await apiAs(null);
  const list = (await (await api.get('/api/tours/')).json() as Json).results as { id: number; name: string }[];
  const tour = list.find((t) => t.name.includes('Treskavica'));
  expect(tour).toBeTruthy();
  const detail = await (await api.get(`/api/tours/${tour!.id}/`)).json() as Json;
  // visine postoje samo ako su HGT pločice u data/dem (dem_download); bez njih profila nema
  test.skip(detail.elevation === null, 'nema pločica visina u data/dem');

  await page.goto(`/ture/${tour!.id}`);
  const fig = page.getByRole('figure', { name: 'Profil visine' });
  await expect(fig).toBeVisible();
  await expect(fig).toContainText(`↑ ${String(detail.elevation.gainM).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} m`);
  await expect(fig.getByRole('img', { name: /Profil visine: od/ })).toBeVisible();
  await expect(fig.getByText(/najstrmija dionica: \d+ %/)).toBeVisible();

  const hit = fig.locator('.elev-hit');
  await fig.scrollIntoViewIfNeeded();
  const box = (await hit.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height / 2);
  await expect(fig.locator('.elev-tip')).toContainText(' m');
  await page.waitForTimeout(1300);                    // animacija iscrtavanja linije
  await fig.screenshot({ path: testInfo.outputPath('profil-visine.png') });
  await page.mouse.move(0, 0);
  await expect(fig.locator('.elev-tip')).toHaveCount(0);
  await page.emulateMedia({ colorScheme: 'dark' });
  await fig.screenshot({ path: testInfo.outputPath('profil-visine-tamno.png') });
  await page.emulateMedia({ colorScheme: 'light' });

  await hit.focus();
  await expect(fig.locator('.elev-tip .label-mono')).toHaveText('0 km');
  await page.keyboard.press('End');
  await expect(fig.locator('.elev-tip .label-mono')).not.toHaveText('0 km');

  await fig.getByRole('button', { name: 'Tabela' }).click();
  await expect(fig.getByRole('table')).toBeVisible();
  await expect(fig.getByRole('row').nth(1)).toContainText('0 km');
});
