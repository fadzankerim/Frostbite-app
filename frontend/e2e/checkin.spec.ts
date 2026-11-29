// QR kod za prisustvo: planinar dobije kod u „Moje prijave“, vodič ga skenira kamerom.
// Kamera je lažna (Chromium --use-file-for-fake-video-capture): video s QR kodom planinara.
import { writeFileSync } from 'node:fs';

import { chromium, expect } from '@playwright/test';
import { encode } from 'uqr';

import { apiAs, BASE, clubId, statePath, type Json, test } from './helpers';

/** "YYYY-MM-DDTHH:MM" u Sarajevu (format forme za turu), `minutes` od sada. */
function sarajevo(minutes: number): string {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Sarajevo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(Date.now() + minutes * 60_000)).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

/** Y4M video (jedan kadar, Chrome ga ponavlja): QR kod na bijeloj podlozi. */
function qrVideo(path: string, text: string) {
  const W = 640, H = 480, scale = 8;
  const { data } = encode(text, { ecc: 'M', border: 4 });
  const size = data.length * scale;
  const ox = Math.floor((W - size) / 2), oy = Math.floor((H - size) / 2);
  const header = new TextEncoder().encode(`YUV4MPEG2 W${W} H${H} F10:1 Ip A1:1 C420jpeg\nFRAME\n`);
  const out = new Uint8Array(header.length + W * H * 1.5);
  out.set(header);
  const y = out.subarray(header.length, header.length + W * H).fill(235);
  out.subarray(header.length + W * H).fill(128);             // bez boje (U i V)
  data.forEach((row, r) => row.forEach((on, c) => {
    if (!on) return;
    for (let dy = 0; dy < scale; dy++) {
      const start = (oy + r * scale + dy) * W + ox + c * scale;
      y.fill(16, start, start + scale);
    }
  }));
  writeFileSync(path, out);
}

test('kamera je dozvoljena samo vlastitom originu', async () => {
  const r = await (await apiAs(null)).get('/');
  expect(r.headers()['permissions-policy']).toBe('geolocation=(), camera=(self), microphone=()');
});

test.describe('prisustvo QR kodom', () => {
  test.use({ storageState: statePath('hiker') });

test('planinar pokaže QR, vodič skenira, prisustvo je upisano', async ({ page }, testInfo) => {
  // tura za 2 sata (evidencija prisustva je otvorena od 12 h prije polaska), vodič Vedad Vodič
  const club = await clubId(await apiAs(null), 'PD Bjelašnica');
  const admin = await apiAs('admin');
  const name = `QR tura ${Date.now()}`;
  const created = await admin.post(`/api/manage/${club}/tours/`, {
    name, startAt: sarajevo(120), registrationDeadline: sarajevo(60), meetingPoint: 'Parking', difficulty: 'LAKA',
    lengthKm: 5, elevationGainM: 200, durationH: 3, maxParticipants: 10, price: 0, membersOnly: false, route: [],
  });
  expect(created.status(), await created.text()).toBe(201);
  const id = ((await created.json()) as Json).id as number;
  expect((await admin.post(`/api/manage/${club}/tours/${id}/transition/`, { action: 'publish' })).status()).toBe(200);
  const detail = (await (await admin.get(`/api/manage/${club}/tours/${id}/`)).json()) as Json;
  const guide = (detail.assignable as { id: number; name: string }[]).find((g) => g.name === 'Vedad Vodič')!;
  expect((await admin.post(`/api/manage/${club}/tours/${id}/guides/assign/`, { guideId: guide.id })).status()).toBe(200);

  // planinar se prijavi i otvori svoj QR kod
  const hiker = await apiAs('hiker');
  expect((await hiker.post(`/api/tours/${id}/register/`)).status()).toBe(201);
  const regs = (await (await hiker.get('/api/me/registrations/')).json()) as Json;
  const token = (regs.upcoming as { tour: { id: number }; checkin?: { token: string } }[])
    .find((r) => r.tour.id === id)!.checkin!.token;
  expect(token).toMatch(/^fbp:/);

  await page.goto('/moje-prijave');
  const row = page.getByRole('listitem').filter({ hasText: name });
  await row.getByRole('button', { name: 'QR za prisustvo' }).click();
  await expect(row.getByRole('img', { name: `QR kod za prisustvo na turi ${name}` })).toBeVisible();

  // vodič skenira: kamera "vidi" planinarov kod
  const video = testInfo.outputPath('qr.y4m');
  qrVideo(video, token);
  const browser = await chromium.launch({
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${video}`],
  });
  try {
    const ctx = await browser.newContext({
      baseURL: BASE, ignoreHTTPSErrors: true, storageState: statePath('guide'), permissions: ['camera'],
      locale: 'bs-BA', timezoneId: 'Europe/Sarajevo',
    });
    const guidePage = await ctx.newPage();
    await guidePage.goto(`/vodic/ture/${id}`);
    await guidePage.getByRole('button', { name: 'Skeniraj QR' }).click();
    const scanner = guidePage.getByRole('group', { name: 'Skener QR kodova za prisustvo' });
    await expect(scanner.getByRole('status')).toContainText('Dževad Planinar: prisutan/na', { timeout: 15_000 });
    // kvačica u listi je označena bez ručnog klika
    await expect(guidePage.getByRole('heading', { name: /Prisustvo/ })).toContainText('1/1');
    await scanner.getByRole('button', { name: 'Zatvori kameru' }).click();
    await expect(scanner).toBeHidden();
    await ctx.close();
  } finally {
    await browser.close();
  }

  // upisano na serveru i vidljivo planinaru
  const guideApi = await apiAs('guide');
  const participants = ((await (await guideApi.get(`/api/guide/tours/${id}/`)).json()) as Json).participants as { attendance: string | null }[];
  expect(participants.map((p) => p.attendance)).toEqual(['PRISUSTVOVAO']);
  await page.reload();
  await expect(page.getByRole('listitem').filter({ hasText: name }).getByText('Prisustvo potvrđeno ✓')).toBeVisible();
  // isti kod kod vodiča druge ture ne prolazi
  expect((await (await apiAs('guideB')).post(`/api/guide/tours/${id}/checkin/`, { code: token })).status()).toBe(404);
});
});
