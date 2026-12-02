/**
 * Khmer lunar date (ចន្ទគតិ / Chhankitek) for a Gregorian date.
 * The same file is used by Apps Script and by the mini app (docs/khmer-lunar.js
 * is an exact copy; a test checks that they match).
 *
 * The month and year rules (Aharkun, Avoman, Bodithey, Kromthupul, leap month
 * អធិកមាស, leap day ចន្ទ្រាធិមាស) and the day count from 1 January 1900
 * (១កើត ខែបុស្ស) follow momentkh by ThyrithSor, rewritten here without
 * dependencies:
 *
 *   MIT License. Copyright (c) 2018 ThyrithSor.
 *   Permission is hereby granted, free of charge, to any person obtaining a copy
 *   of this software and associated documentation files (the "Software"), to deal
 *   in the Software without restriction, including without limitation the rights
 *   to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 *   copies of the Software, and to permit persons to whom the Software is
 *   furnished to do so, subject to the following conditions:
 *   The above copyright notice and this permission notice shall be included in all
 *   copies or substantial portions of the Software.
 *   THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 *   IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 *   FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 *   AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 *   LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 *   OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 *   SOFTWARE.
 *
 * Not taken over: the astronomical Khmer New Year moment. The animal year changes
 * on Khmer New Year Day 1 from NEW_YEAR_DAY1 (the official holiday dates), else 14 April.
 * Checked against the official lunar holidays 2021-2027 (test/lunar.test.js).
 */
var KhmerLunar = (function () {
  'use strict';

  const MONTHS = ['មិគសិរ', 'បុស្ស', 'មាឃ', 'ផល្គុន', 'ចេត្រ', 'ពិសាខ', 'ជេស្ឋ', 'អាសាឍ',
    'ស្រាពណ៍', 'ភទ្របទ', 'អស្សុជ', 'កត្តិក', 'បឋមាសាឍ', 'ទុតិយាសាឍ'];
  const ANIMALS = ['ជូត', 'ឆ្លូវ', 'ខាល', 'ថោះ', 'រោង', 'ម្សាញ់', 'មមី', 'មមែ', 'វក', 'រកា', 'ច', 'កុរ'];
  const JESTH = 6, PISAKH = 5, KADEUK = 11, PATHAMASADH = 12, TUTIYASADH = 13, SRAP = 8;
  /** Khmer New Year Day 1 (official public holiday). Other years: 14 April. */
  const NEW_YEAR_DAY1 = {
    2021: '04-14', 2022: '04-14', 2023: '04-14', 2024: '04-13', 2025: '04-14', 2026: '04-14',
    2027: '04-14', 2028: '04-14', 2029: '04-14', 2030: '04-14', 2031: '04-14',
  };
  const KH_DIGITS = '០១២៣៤៥៦៧៨៩';
  const kh = n => String(n).replace(/[0-9]/g, d => KH_DIGITS[d]);

  // ---------------------------------------------------------- Julian day number
  function toJdn(y, m, d) {
    const a = Math.floor((14 - m) / 12), yy = y + 4800 - a, mm = m + 12 * a - 3;
    return d + Math.floor((153 * mm + 2) / 5) + 365 * yy + Math.floor(yy / 4) - Math.floor(yy / 100) + Math.floor(yy / 400) - 32045;
  }
  function fromJdn(j) {
    const a = j + 32044, b = Math.floor((4 * a + 3) / 146097), c = a - Math.floor((146097 * b) / 4);
    const d = Math.floor((4 * c + 3) / 1461), e = c - Math.floor((1461 * d) / 4), m = Math.floor((5 * e + 2) / 153);
    return { year: 100 * b + d - 4800 + Math.floor(m / 10), month: m + 3 - 12 * Math.floor(m / 10), day: e - Math.floor((153 * m + 2) / 5) + 1 };
  }

  // ---------------------------------------------- year rules, by Buddhist Era year
  const aharkun = be => Math.floor((be * 292207 + 499) / 800) + 4;
  const kromthupul = be => 800 - ((be * 292207 + 499) % 800);
  const avoman = be => (aharkun(be) * 11 + 25) % 692;
  const bodithey = be => { const a = aharkun(be); return (Math.floor((a * 11 + 25) / 692) + a + 29) % 30; };

  function leapDayByCalc(be) {
    const av = avoman(be);
    if (av === 0 && avoman(be - 1) === 137) return true;
    if (kromthupul(be) <= 207) return av < 127;
    if (av === 137 && avoman(be + 1) === 0) return false;
    return av < 138;
  }
  function leapMonth(be) {
    const b = bodithey(be), next = bodithey(be + 1);
    if (b === 25 && next === 5) return false;
    return (b === 24 && next === 6) || b >= 25 || b < 6;
  }
  /** 1: leap month (អធិកមាស, 384 days); 2: leap day (ចន្ទ្រាធិមាស, 355 days); 0: normal (354 days). */
  function leapType(be) {
    if (leapMonth(be)) return 1;
    if (leapDayByCalc(be)) return 2;
    if (leapMonth(be - 1)) {
      for (let y = be - 1; ;) {
        if (leapDayByCalc(y)) return 2;
        y -= 1;
        if (!leapMonth(y)) return 0;
      }
    }
    return 0;
  }
  function daysInMonth(month, be) {
    const type = leapType(be);
    if (month === JESTH && type === 2) return 30;
    if (month === PATHAMASADH || month === TUTIYASADH) return type === 1 ? 30 : 0;
    return month % 2 === 0 ? 29 : 30;
  }
  const daysInYear = be => [354, 384, 355][leapType(be)];
  function nextMonth(month, be) {
    if (month === JESTH && leapType(be) === 1) return PATHAMASADH;
    if (month === KADEUK) return 0;
    if (month === PATHAMASADH) return TUTIYASADH;
    if (month === TUTIYASADH) return SRAP;
    return month + 1;
  }
  /** The Buddhist Era year whose rules a Gregorian date falls under, as momentkh counts it. */
  const roughBe = (y, m) => (m <= 4 ? y + 543 : y + 544);

  // --------------------------------------------------------------- conversion
  const EPOCH = toJdn(1900, 1, 1); // ១កើត ខែបុស្ស

  /**
   * 'YYYY-MM-DD' -> { day: 1-15, waning, month: 0-13, monthName, animalName, beYear },
   * or null for an invalid date or one before 1900.
   */
  function fromYmd(s) {
    const mt = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
    if (!mt) return null;
    const y = Number(mt[1]), m = Number(mt[2]), d = Number(mt[3]);
    const g = fromJdn(toJdn(y, m, d));
    if (g.year !== y || g.month !== m || g.day !== d || y < 1900) return null;

    let epoch = EPOCH, month = 1, diff = toJdn(y, m, d) - EPOCH;
    for (;;) { // whole lunar years
      const eg = fromJdn(epoch), len = daysInYear(roughBe(eg.year + 1, eg.month));
      if (diff > len) { diff -= len; epoch += len; } else break;
    }
    while (diff > 0) { // whole lunar months
      const eg = fromJdn(epoch), be = roughBe(eg.year, eg.month), len = daysInMonth(month, be);
      if (diff > len) { diff -= len; epoch += len; month = nextMonth(month, be); } else break;
    }
    let dayNum = diff; // 0-29
    const finalBe = roughBe(y, m), total = daysInMonth(month, finalBe);
    if (dayNum >= total) { dayNum %= total; month = nextMonth(month, finalBe); }

    // The Buddhist year changes on ១រោច ខែពិសាខ, the day after Visak Bochea (always April to June).
    let beYear;
    if (m <= 3) beYear = y + 543;
    else if (m >= 7) beYear = y + 544;
    else if (month === PISAKH) beYear = dayNum >= 15 ? y + 544 : y + 543;
    else beYear = (month === JESTH || month === 7 || month === PATHAMASADH || month === TUTIYASADH || month === SRAP) ? y + 544 : y + 543;

    // The animal year changes at Khmer New Year.
    const ny = NEW_YEAR_DAY1[y] || '04-14';
    const afterNewYear = mt[2] + '-' + mt[3] >= ny;
    const animal = ((afterNewYear ? y + 548 : y + 547) % 12 + 12) % 12;

    return {
      day: dayNum < 15 ? dayNum + 1 : dayNum - 14,
      waning: dayNum >= 15,
      month: month,
      monthName: MONTHS[month],
      animalName: ANIMALS[animal],
      beYear: beYear,
      dayNum: dayNum,
      monthDays: daysInMonth(month, finalBe),
    };
  }

  /** '១៣កើត ខែមិគសិរ'; with full: '១៣កើត ខែមិគសិរ ឆ្នាំមមី ព.ស.២៥៧០'. '' if no date. */
  function format(s, full) {
    const p = fromYmd(s);
    if (!p) return '';
    let out = kh(p.day) + (p.waning ? 'រោច' : 'កើត') + ' ខែ' + p.monthName;
    if (full) out += ' ឆ្នាំ' + p.animalName + ' ព.ស.' + kh(p.beYear);
    return out;
  }

  return { fromYmd: fromYmd, format: format, MONTHS: MONTHS };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = KhmerLunar;
