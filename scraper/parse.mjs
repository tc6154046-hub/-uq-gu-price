// Pure parsing helpers: turn product-card text from the four official sites
// into { codes, name, price, orig, sale }. Kept free of browser code so they can be unit-tested.

const num = s => Number(String(s).replace(/[^\d]/g, ''));

// Japan cards (uniqlo.com/jp, gu-global.com/jp). Link label looks like
// "フリースジャケット, ¥2,990, 12/17まで期間限定価格, 男女兼用" and href like
// /jp/ja/products/E450195-000/00?colorDisplayCode=09  (01 = reduced colour/size variant)
export function parseJpCard(href, label) {
  const m = /\/products\/E(\d{6})-\d{3}\/(\d{2})/.exec(href || '');
  if (!m) return null;
  const parts = String(label || '').split(/,\s+/);
  const priceIdx = parts.findIndex(p => /^¥[\d,]+$/.test(p.trim()));
  if (priceIdx < 0) return null;
  const name = parts.slice(0, priceIdx).join(', ').trim();
  const flags = parts.slice(priceIdx + 1).join(' ');
  const price = num(parts[priceIdx]);
  return {
    codes: [m[1]],
    variant: m[2],
    name,
    price,
    sale: /期間限定価格|値下げ/.test(flags),
    flags: flags.trim(),
  };
}

// Taiwan cards (uniqlo.com/tw, gu-global.com/tw). Card text looks like
// "女裝, XS-3XL HEATTECH 圓領T恤(長袖) 478938 / 485811 489682 原價：NT$490 NT$390 期間限定 截至 12/24 限定價格 4.9(251)"
// The title is the h2; it ends with one or more 6-digit product numbers.
export function parseTwCard(href, heading, text) {
  if (!/productCode=/.test(href || '')) return null;
  const head = String(heading || '').trim();
  const codes = [...new Set((head.match(/\b\d{6}\b/g) || []))];
  if (!codes.length) return null;
  const name = head.replace(/[\s/]*\b\d{6}\b/g, '').trim();
  const t = String(text || '');
  const orig = /原價[：:]\s*NT\$([\d,]+)/.exec(t);
  const all = [...t.matchAll(/NT\$([\d,]+)/g)].map(x => num(x[1]));
  if (!all.length) return null;
  let price, original;
  if (orig) {
    original = num(orig[1]);
    price = all.find(v => v !== original) ?? original;
  } else {
    price = original = all[0];
  }
  return {
    codes,
    name,
    price,
    orig: original,
    sale: price < original || /期間限定|特價商品/.test(t),
    flags: (t.match(/期間限定|特價商品|網路獨家|新品|新價格|指定店舖販售/g) || []).join(' '),
  };
}

// Bank of Taiwan daily CSV (https://rate.bot.com.tw/xrt/flcsv/0/day).
// Header has 現金 / 即期 columns twice: first for buying, second for selling.
export function parseBotCsv(csv) {
  const lines = String(csv).replace(/^﻿/, '').split(/\r?\n/).filter(Boolean);
  const header = lines[0].split(',').map(s => s.trim());
  const spot = header.map((h, i) => (h === '即期' ? i : -1)).filter(i => i >= 0);
  const cash = header.map((h, i) => (h === '現金' ? i : -1)).filter(i => i >= 0);
  const row = lines.find(l => l.startsWith('JPY'));
  if (!row) return null;
  const f = row.split(',').map(s => Number(s.trim()));
  const spotSell = f[spot[1] ?? 13];
  const cashSell = f[cash[1] ?? 12];
  return { spotSell: spotSell || null, cashSell: cashSell || null };
}

// Merge one day's observations into the change-only history.
// history[key] = { brand, code, tw?: {name, url, img, pts: [[date, price, orig, sale]]}, jp?: {...} }
export function mergeDay(history, date, brand, side, items) {
  for (const it of items) {
    for (const code of it.codes) {
      const key = `${brand}-${code}`;
      const h = (history[key] ||= { brand, code });
      const s = (h[side] ||= { pts: [] });
      s.name = it.name || s.name;
      s.url = it.url || s.url;
      s.img = it.img || s.img;
      s.last = date;
      const pt = [date, it.price, it.orig ?? it.price, it.sale ? 1 : 0];
      const prev = s.pts[s.pts.length - 1];
      if (prev && prev[0] === date) {
        s.pts[s.pts.length - 1] = pt;
      } else if (!prev || prev[1] !== pt[1] || prev[2] !== pt[2] || prev[3] !== pt[3]) {
        s.pts.push(pt);
      }
    }
  }
  return history;
}

// When the same JP code shows up as variant 00 and 01, keep 00 as the list price
// and remember the cheapest variant.
export function collapseJp(cards) {
  const by = new Map();
  for (const c of cards) {
    const k = c.codes[0];
    const cur = by.get(k);
    if (!cur) { by.set(k, { ...c, orig: c.price, low: c.price }); continue; }
    cur.low = Math.min(cur.low, c.price);
    if (c.variant === '00' && cur.variant !== '00') Object.assign(cur, { ...c, low: cur.low, orig: c.price });
  }
  return [...by.values()];
}
