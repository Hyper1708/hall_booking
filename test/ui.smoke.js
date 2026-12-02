'use strict';
// Browser smoke test for the mini app, with a fake API. Needs Playwright:
//   npm i -D playwright && npx playwright install chromium
// Usage: node test/ui.smoke.js [screenshot-dir]
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..', 'docs');
const SHOTS = process.argv[2];
const API = 'https://api.example.test/exec';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

const halls = [
  { id: 'H1', name_en: 'Hall 1', name_km: 'សាល ១' },
  { id: 'H2', name_en: 'Hall 2', name_km: 'សាល ២' },
  { id: 'H3', name_en: 'Hall 3', name_km: 'សាល ៣' },
];
const bookings = [
  { id: 'a', hall: 'H2', date: '2026-11-27', start: '09:00', end: '11:00', name: 'Dara', department: 'Finance', mine: false,
    audience: 'Ms. Lina (guest)\nFinance staff', event: 'Budget meeting with partners\n- 40 people\n- Projector and microphone' },
  { id: 'b', hall: 'H1', date: '2026-11-27', start: '13:00', end: '15:00', name: 'Me', department: 'IT', mine: true },
  { id: 'c', hall: 'H1', date: '2026-12-15', start: '08:00', end: '09:00', name: 'Sok', department: 'Library', mine: false },
];
const holidays = { '2026-11-28': { en: 'Test Holiday', km: 'ថ្ងៃឈប់សាកល្បង' } };
const calls = [];
const listCalls = () => calls.filter(c => c.action === 'list').map(c => c.from + '..' + c.to);

function fakeApi(body) {
  calls.push(body);
  if (body.action === 'list') {
    const inRange = d => d >= body.from && d <= body.to;
    const hol = {};
    Object.keys(holidays).forEach(d => { if (inRange(d)) hol[d] = holidays[d]; });
    return {
      ok: true,
      now: { date: '2026-11-27', minutes: 8 * 60 + 30 },
      settings: { openHour: 7, closeHour: 18, maxDaysAhead: 180 },
      halls,
      holidays: hol,
      bookings: bookings.filter(b => inRange(b.date)),
      mine: bookings.filter(b => b.mine),
    };
  }
  if (body.action === 'book') {
    if (body.booking.hall === 'H2') {
      return { ok: false, status: 'incomplete', reasons: [
        { code: 'HOLIDAY', en: 'Test Holiday', km: 'ថ្ងៃឈប់សាកល្បង' },
        { code: 'CLASH', start: '09:00', end: '11:00', department: 'Finance', name: 'Dara' },
      ] };
    }
    const b = Object.assign({ id: 'new' + calls.length, mine: true }, body.booking);
    bookings.push(b);
    return { ok: true, booking: b };
  }
  if (body.action === 'cancel') return { ok: true };
  return { ok: false, error: 'BAD_ACTION' };
}

(async () => {
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(req.url.split('?')[0]);
    const file = path.join(ROOT, rel === '/' ? 'index.html' : rel);
    if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(fs.readFileSync(file));
  }).listen(0);
  const base = 'http://127.0.0.1:' + server.address().port + '/';

  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, locale: 'en-US' });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  // 08:30 on 27 Nov 2026 in Phnom Penh (UTC+7), same as the fake server.
  await page.clock.setFixedTime(new Date('2026-11-27T01:30:00Z'));

  await page.route('https://telegram.org/**', r => r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
  await page.route('https://fonts.googleapis.com/**', r => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await page.route('**/config.js*', r => r.fulfill({ status: 200, contentType: 'text/javascript', body: 'window.APP_CONFIG={apiUrl:' + JSON.stringify(API) + '};' }));
  await page.route(API, async r => {
    const out = fakeApi(JSON.parse(r.request().postData() || '{}'));
    await r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(out) });
  });

  await page.goto(base);
  await page.waitForSelector('#grid tbody tr');
  await page.waitForFunction(() => document.querySelectorAll('#grid tbody tr').length === 11);
  await page.waitForTimeout(200); // let the background next-month request finish

  // One request for the month, one for next month in the background.
  assert.deepEqual(listCalls(), ['2026-11-01..2026-11-30', '2026-12-01..2026-12-31']);

  // Opens in Khmer, with Khmer digits for dates, times and counts; typed text is untouched.
  assert.equal(await page.textContent('h1'), 'ការកក់សាល');
  assert.equal(await page.textContent('#dayLabel'), 'សុក្រ ២៧ វិច្ឆិកា ២០២៦');
  assert.equal(await page.textContent('#dayLunar'), '៣រោច ខែកត្តិក ឆ្នាំមមី ព.ស.២៥៧០');
  assert.equal(await page.textContent('#grid tbody tr:first-child th'), '០៧:០០');
  assert.match(await page.textContent('#grid td.busy'), /^Finance.*០៩:០០–១១:០០$/);
  await page.click('#dayBtn');
  assert.equal(await page.textContent('#calTitle'), 'វិច្ឆិកា ២០២៦');
  assert.equal(await page.textContent('#calGrid .day >> nth=26'), '២៧');
  await page.click('#dayBtn');
  await page.click('#openForm');
  assert.equal(await page.textContent('#f-dateText'), '២៧/១១/២០២៦ (សុក្រ) · ៣រោច ខែកត្តិក');
  assert.equal(await page.$eval('#f-start option', o => o.textContent + '|' + o.value), '០៧:០០|07:00');
  await page.click('#f-close');
  await page.click('#lang'); // English for the checks below
  assert.equal(await page.isVisible('#dayLunar'), false, 'no lunar date in English mode');

  assert.equal(await page.textContent('#dayLabel'), 'Fri 27 Nov 2026');

  // Grid: 3 halls, 11 hours (07-17), Finance block spans 2 rows, past hours closed.
  assert.deepEqual(await page.$$eval('#grid thead th', ths => ths.map(t => t.textContent)), ['Time', 'Hall 1', 'Hall 2', 'Hall 3']);
  assert.equal(await page.$eval('#grid td.busy', td => td.getAttribute('rowspan')), '2');
  assert.match(await page.textContent('#grid'), /Finance/);
  assert.equal(await page.$$eval('#grid tbody tr:first-child td.closed', t => t.length), 3, '07:00 is past');
  assert.match(await page.textContent('#mine'), /IT/);

  // Tap a booking: details card with who it is for and the full event text (line breaks kept).
  await page.click('#grid td.busy');
  assert.equal(await page.isVisible('#details'), true);
  assert.match(await page.textContent('#d-list'), /HallHall 2Date27\/11\/2026 \(Fri\)Time09:00–11:00DepartmentFinanceBooked byDaraGuest \/ Management team \/ StaffMs\. Lina \(guest\)\nFinance staff/);
  assert.equal(await page.$eval('#d-event', n => n.innerText), 'Budget meeting with partners\n- 40 people\n- Projector and microphone');
  await page.click('#d-close');
  assert.equal(await page.isVisible('#details'), false);

  // Calendar: open, marks, jump to another month and day with no new request.
  await page.click('#dayBtn');
  assert.equal(await page.isVisible('#cal'), true);
  assert.equal(await page.textContent('#calTitle'), 'Nov 2026');
  assert.equal(await page.$$eval('#calGrid .day', d => d.length), 30);
  assert.equal(await page.$$eval('#calGrid .blank', d => d.length), 0, '1 Nov 2026 is a Sunday');
  const day = n => '#calGrid .day >> nth=' + (n - 1);
  assert.match(await page.getAttribute(day(27), 'class'), /\btoday\b.*\bsel\b|\bsel\b.*\btoday\b/);
  assert.match(await page.getAttribute(day(28), 'class'), /\bhol\b/);
  assert.equal(await page.$$eval('#calGrid .day:nth-of-type(n) .dot', d => d.length), 1);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'ui-calendar.png') });
  await page.click('#calNext');
  assert.equal(await page.textContent('#calTitle'), 'Dec 2026');
  assert.equal(await page.$$eval('#calGrid .blank', d => d.length), 2, '1 Dec 2026 is a Tuesday');
  await page.click(day(15));
  assert.equal(await page.isVisible('#cal'), false, 'calendar closes after a pick');
  assert.equal(await page.textContent('#dayLabel'), 'Tue 15 Dec 2026');
  assert.match(await page.textContent('#grid'), /Library/);
  await page.click('#prev');
  assert.equal(await page.textContent('#dayLabel'), 'Mon 14 Dec 2026');
  assert.equal(listCalls().length, 2, 'moving inside loaded months needs no request');
  await page.click('#today');
  assert.equal(await page.textContent('#dayLabel'), 'Fri 27 Nov 2026');

  // Tap Hall 2 at 11:00 -> form prefilled -> server says incomplete with reasons.
  const row11 = (await page.$$('#grid tbody tr'))[4];
  const cells = await row11.$$('td.free');
  await cells[1].click();
  assert.equal(await page.isVisible('#formbox'), true);
  assert.equal(await page.inputValue('#f-hall'), 'H2');
  assert.equal(await page.inputValue('#f-start'), '11:00');
  assert.equal(await page.inputValue('#f-end'), '12:00');
  await page.fill('#f-name', 'Vanna');
  await page.fill('#f-dept', 'HR');
  assert.equal(await page.inputValue('#f-aud'), '', 'names box starts empty');
  await page.fill('#f-aud', 'Mr. Sok (guest)\nBoard of directors');
  const longEvent = 'Board meeting\n' + 'Agenda item. '.repeat(400);
  await page.fill('#f-event', longEvent);
  const h = await page.$eval('#f-event', n => n.getBoundingClientRect().height);
  assert.ok(h > 100, 'event box grows with text: ' + h);
  await page.click('#f-submit');
  await page.waitForSelector('#result:not([hidden])');
  assert.match(await page.textContent('#result'), /^Incomplete/);
  assert.equal(await page.$$eval('#result li', l => l.length), 2);
  assert.match(await page.textContent('#result'), /Already booked 09:00–11:00 by Finance \(Dara\)/);
  const sent = calls.filter(c => c.action === 'book')[0].booking;
  assert.deepEqual(sent, { hall: 'H2', date: '2026-11-27', start: '11:00', end: '12:00', name: 'Vanna', department: 'HR', audience: 'Mr. Sok (guest)\nBoard of directors', event: longEvent });
  assert.equal(longEvent.length, 5214, 'long text is sent whole');

  // Language button: everything, including the open reasons and the calendar, switches to Khmer.
  assert.equal(await page.textContent('#lang'), 'ខ្មែរ');
  await page.click('#lang');
  assert.equal(await page.textContent('h1'), 'ការកក់សាល');
  assert.match(await page.textContent('#result'), /^មិនពេញលេញ/);
  assert.match(await page.textContent('#result'), /ថ្ងៃឈប់សាកល្បង/);
  assert.match(await page.textContent('#grid thead'), /សាល ២/);
  assert.equal(await page.textContent('#lang'), 'English');
  await page.click('#dayBtn');
  assert.equal(await page.textContent('#calTitle'), 'វិច្ឆិកា ២០២៦');
  await page.click('#dayBtn');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'ui-km-incomplete.png'), fullPage: true });

  // Successful booking: form closes, notice shows, the booking is on the grid at once.
  await page.selectOption('#f-hall', 'H3');
  await page.click('#f-submit');
  await page.waitForSelector('#notice.ok:not([hidden])');
  assert.equal(await page.isVisible('#formbox'), false);
  assert.match(await page.textContent('#grid'), /HR/);

  // Next day is a holiday: banner shown, no free cells.
  await page.click('#next');
  await page.waitForSelector('#holiday:not([hidden])');
  assert.match(await page.textContent('#holiday'), /ថ្ងៃឈប់សាកល្បង/);
  assert.equal(await page.$$eval('#grid td.free', t => t.length), 0);

  // Form date picker: dd/mm/yyyy, past days disabled, a pick sets the date that is sent.
  await page.click('#lang'); // back to English
  await page.click('#openForm');
  assert.equal(await page.textContent('#f-dateText'), '28/11/2026 (Sat)');
  assert.equal(await page.isVisible('#f-cal'), false);
  await page.click('#f-dateBtn');
  assert.equal(await page.isVisible('#f-cal'), true);
  assert.equal(await page.textContent('#f-calTitle'), 'Nov 2026');
  assert.equal(await page.$$eval('#f-calGrid .day:disabled', d => d.length), 26, '1-26 Nov are past');
  assert.equal(await page.isDisabled('#f-calPrev'), true, 'cannot go to a past month');
  await page.click('#f-calGrid .day >> nth=29');
  assert.equal(await page.isVisible('#f-cal'), false, 'picker closes after a pick');
  assert.equal(await page.inputValue('#f-date'), '2026-11-30');
  assert.equal(await page.textContent('#f-dateText'), '30/11/2026 (Mon)');
  await page.click('#f-dateBtn');
  await page.click('#f-calNext');
  assert.equal(await page.textContent('#f-calTitle'), 'Dec 2026');
  await page.click('#f-calGrid .day >> nth=0');
  assert.equal(await page.textContent('#f-dateText'), '01/12/2026 (Tue)');
  await page.click('#f-submit');
  await page.waitForSelector('#notice.ok:not([hidden])');
  assert.equal(calls.filter(c => c.action === 'book').pop().booking.date, '2026-12-01');
  if (SHOTS) {
    await page.click('#openForm');
    await page.click('#f-dateBtn');
    await page.screenshot({ path: path.join(SHOTS, 'ui-form-date.png'), fullPage: true });
  }

  // Every request carried initData (empty outside Telegram) and an action.
  calls.forEach(c => assert.ok('initData' in c && c.action));

  assert.deepEqual(errors, []);
  await browser.close();
  server.close();
  console.log('UI smoke test passed (' + calls.length + ' API calls: ' + listCalls().length + ' list).');
})().catch(e => { console.error(e); process.exit(1); });
