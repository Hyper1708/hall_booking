'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const L = require('../apps-script/KhmerLunar.js');

// Official lunar public holidays 2021-2027, from Google's "Holidays in Cambodia" calendar.
const HOLIDAYS = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'lunar-holidays.json'), 'utf8'));

test('the docs copy is the same file', () => {
  const a = fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'KhmerLunar.js'), 'utf8');
  const b = fs.readFileSync(path.join(__dirname, '..', 'docs', 'khmer-lunar.js'), 'utf8');
  assert.equal(a, b, 'copy apps-script/KhmerLunar.js to docs/khmer-lunar.js');
});

test('day counting starts at 1 Jan 1900 = ១កើត ខែបុស្ស', () => {
  assert.equal(L.format('1900-01-01'), '១កើត ខែបុស្ស');
  assert.equal(L.format('1899-12-31'), '', 'before 1900 is not supported');
  assert.equal(L.format('2026-02-30'), '');
  assert.equal(L.format('nonsense'), '');
});

test('official lunar holidays 2021-2027 fall on the right lunar days', () => {
  const expect = {
    'Visak Bochea Day': '១៥កើត ខែពិសាខ',
    'Royal Plowing Ceremony': '៤រោច ខែពិសាខ',
    'Water Festival Ceremony (Day 1)': '១៤កើត ខែកត្តិក',
    'Water Festival Ceremony (Day 2)': '១៥កើត ខែកត្តិក',
    'Water Festival Ceremony (Day 3)': '១រោច ខែកត្តិក',
  };
  let checked = 0;
  HOLIDAYS.forEach(h => {
    if (!expect[h.en]) return;
    assert.equal(L.format(h.date), expect[h.en], h.date + ' ' + h.en);
    checked++;
  });
  const pchumBen = {};
  HOLIDAYS.filter(h => h.en === 'Pchum Ben Festival').forEach(h => (pchumBen[h.date.slice(0, 4)] = pchumBen[h.date.slice(0, 4)] || []).push(h.date));
  Object.keys(pchumBen).forEach(y => {
    assert.deepEqual(pchumBen[y].sort().map(d => L.format(d)), ['១៤រោច ខែភទ្របទ', '១៥រោច ខែភទ្របទ', '១កើត ខែអស្សុជ'], 'Pchum Ben ' + y);
    checked += 3;
  });
  assert.equal(checked, 56);
});

test('every day moves exactly one lunar day forward, 2000-2060', () => {
  let prev = L.fromYmd('1999-12-31');
  const order = [];
  for (let t = Date.UTC(2000, 0, 1); t <= Date.UTC(2060, 11, 31); t += 86400000) {
    const s = new Date(t).toISOString().slice(0, 10);
    const p = L.fromYmd(s);
    if (p.month === prev.month) {
      assert.equal(p.dayNum, prev.dayNum + 1, s);
    } else {
      assert.equal(p.dayNum, 0, s + ' new month starts at ១កើត');
      assert.equal(prev.dayNum, prev.monthDays - 1, s + ' previous month was complete');
      assert.ok(prev.monthDays === 29 || prev.monthDays === 30, s);
      order.push(prev.month);
    }
    prev = p;
  }
  // Months follow the lunar order; the leap months (12, 13) come between ជេស្ឋ (6) and ស្រាពណ៍ (8).
  const next = { 6: [7, 12], 7: [8], 12: [13], 13: [8], 11: [0] };
  for (let i = 1; i < order.length; i++) {
    const allowed = next[order[i - 1]] || [order[i - 1] + 1];
    assert.ok(allowed.indexOf(order[i]) >= 0, 'month ' + order[i - 1] + ' -> ' + order[i]);
  }
});

test('Buddhist year changes the day after Visak Bochea; animal year at Khmer New Year', () => {
  assert.equal(L.format('2026-05-01', true), '១៥កើត ខែពិសាខ ឆ្នាំមមី ព.ស.២៥៦៩');
  assert.equal(L.format('2026-05-02', true), '១រោច ខែពិសាខ ឆ្នាំមមី ព.ស.២៥៧០');
  assert.equal(L.fromYmd('2026-04-13').animalName, 'ម្សាញ់');
  assert.equal(L.fromYmd('2026-04-14').animalName, 'មមី');
  assert.equal(L.fromYmd('2024-04-12').animalName, 'ថោះ');
  assert.equal(L.fromYmd('2024-04-13').animalName, 'រោង', '2024 New Year was on 13 April');
  assert.equal(L.fromYmd('2020-06-01').animalName, 'ជូត');
  assert.equal(L.fromYmd('2027-01-15').beYear, 2570);
  assert.equal(L.fromYmd('2026-12-31').beYear, 2570);
  assert.equal(L.format('2026-12-02', true), '៨រោច ខែកត្តិក ឆ្នាំមមី ព.ស.២៥៧០');
});
