// Daily price collector for UNIQLO / GU, Taiwan and Japan.
// Opens each site's public category pages in a headless browser, reads the product cards,
// and appends any price change to data/history.json. Also records the Bank of Taiwan JPY rate.
import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseJpCard, parseTwCard, parseBotCsv, mergeDay, collapseJp } from './parse.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'data');
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei' }).format(new Date());
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null; // e.g. ONLY=uq-tw for debugging
const MAX_LISTINGS = Number(process.env.MAX_LISTINGS || 40);
const SITE_MINUTES = Number(process.env.SITE_MINUTES || 25); // time budget per site

const SITES = [
  {
    id: 'uq-jp', brand: 'uq', side: 'jp', kind: 'jp', origin: 'https://www.uniqlo.com',
    roots: ['/jp/ja/women', '/jp/ja/men', '/jp/ja/kids', '/jp/ja/baby'],
    cat: /^\/jp\/ja\/(women|men|kids|baby)\/[a-z0-9-]+$/,
    search: q => `/jp/ja/search?q=${encodeURIComponent(q)}`,
    seeds: ['ヒートテック', 'ダウン', 'フリース', 'ジーンズ', 'エアリズム', 'セーター', 'パンツ', 'シャツ', 'ジャケット', 'ワンピース'],
  },
  {
    id: 'gu-jp', brand: 'gu', side: 'jp', kind: 'jp', origin: 'https://www.gu-global.com',
    roots: ['/jp/ja/women', '/jp/ja/men', '/jp/ja/kids'],
    cat: /^\/jp\/ja\/(women|men|kids)\/[a-z0-9-]+$/,
    search: q => `/jp/ja/search?q=${encodeURIComponent(q)}`,
    seeds: ['バレル', 'スウェット', 'ジーンズ', 'ニット', 'ジャケット', 'コート', 'スカート', 'シャツ', 'パンツ', 'ワンピース'],
  },
  {
    id: 'uq-tw', brand: 'uq', side: 'tw', kind: 'tw', origin: 'https://www.uniqlo.com',
    roots: ['/tw/zh_TW/'],
    cat: /^\/tw\/zh_TW\/c\/[^?#]+\.html$/,
    search: q => `/tw/zh_TW/search.html?description=${encodeURIComponent(q)}`,
    seeds: ['HEATTECH', '羽絨', '刷毛', '牛仔褲', 'AIRism', '毛衣', '長褲', '襯衫', '外套', '洋裝', 'PUFFTECH', 'T恤'],
  },
  {
    id: 'gu-tw', brand: 'gu', side: 'tw', kind: 'tw', origin: 'https://www.gu-global.com',
    roots: ['/tw/zh_TW/'],
    cat: /^\/tw\/zh_TW\/c\/[^?#]+\.html$/,
    search: q => `/tw/zh_TW/search.html?description=${encodeURIComponent(q)}`,
    seeds: ['重磅', '牛仔褲', '針織', '外套', '大衣', '裙', '襯衫', '長褲', '洋裝', '休閒', 'T恤', 'Barrel'],
  },
];

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function readJson(file, fallback) {
  try { return JSON.parse(await fs.readFile(file, 'utf8')); } catch { return fallback; }
}

async function discover(page, site) {
  const found = new Set();
  for (const r of site.roots) {
    try {
      await page.goto(site.origin + r, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await sleep(4000);
      const hrefs = await page.$$eval('a[href]', as => as.map(a => a.getAttribute('href')));
      for (const h of hrefs) {
        let p;
        try { p = new URL(h, site.origin).pathname; } catch { continue; }
        if (site.cat.test(p)) found.add(p);
      }
    } catch (e) { console.warn(`[${site.id}] discover ${r}: ${e.message}`); }
  }
  return [...found];
}

async function collectListing(page, site, url, bag) {
  const sel = site.kind === 'jp' ? 'a[href*="/products/E"]' : 'a[href*="product-detail.html?productCode="]';
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  try { await page.waitForSelector(sel, { timeout: 25000 }); } catch {
    const info = await page.evaluate(() => ({ t: document.title, b: (document.body?.innerText || '').slice(0, 200).replace(/\s+/g, ' ') })).catch(() => ({}));
    console.warn(`[${site.id}] no product cards on ${url} — title: ${info.t} — text: ${info.b}`);
    return 0;
  }
  const grab = () => page.$$eval(sel, as => as.map(a => ({
    href: a.getAttribute('href'),
    label: a.getAttribute('aria-label') || '',
    heading: a.querySelector('h2,h3')?.innerText || '',
    text: a.innerText || '',
    img: a.querySelector('img')?.currentSrc || a.querySelector('img')?.src || '',
  })));
  let stable = 0, last = 0;
  for (let i = 0; i < 30 && stable < 2; i++) {
    for (const c of await grab()) bag.set(c.href, c);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.getByRole('button', { name: /もっと見る|顯示更多|查看更多|載入更多|More/ }).first().click({ timeout: 800 }).catch(() => {});
    await sleep(1200);
    stable = bag.size === last ? stable + 1 : 0;
    last = bag.size;
  }
  return bag.size;
}

async function scrapeSite(browser, site) {
  const ctx = await browser.newContext({ locale: site.side === 'jp' ? 'ja-JP' : 'zh-TW', viewport: { width: 1366, height: 900 } });
  const page = await ctx.newPage();
  const cats = await discover(page, site);
  const listings = [...cats.map(p => site.origin + p), ...site.seeds.map(q => site.origin + site.search(q))].slice(0, MAX_LISTINGS);
  const deadline = Date.now() + SITE_MINUTES * 60000;
  console.log(`[${site.id}] ${cats.length} categories found, ${listings.length} listings to read`);
  const bag = new Map();
  for (const url of listings) {
    if (Date.now() > deadline) { console.warn(`[${site.id}] time budget used, skipping the rest`); break; }
    const before = bag.size;
    try { await collectListing(page, site, url, bag); } catch (e) { console.warn(`[${site.id}] ${url}: ${e.message}`); }
    console.log(`[${site.id}] ${url} +${bag.size - before} (total ${bag.size})`);
  }
  await ctx.close();
  const raw = [...bag.values()];
  let items;
  if (site.kind === 'jp') {
    items = collapseJp(raw.map(c => {
      const label = c.label || [c.heading.trim(), ...c.text.split('\n').map(s => s.trim()).filter(l => /^¥[\d,]+$|期間限定|値下げ/.test(l))].join(', ');
      const r = parseJpCard(c.href, label);
      return r && { ...r, url: new URL(c.href, site.origin).href.replace(/\?.*$/, ''), img: c.img };
    }).filter(Boolean));
  } else {
    items = raw.map(c => {
      const r = parseTwCard(c.href, c.heading, c.text.replace(/\s+/g, ' '));
      return r && { ...r, url: new URL(c.href, site.origin).href, img: c.img };
    }).filter(Boolean);
  }
  console.log(`[${site.id}] ${raw.length} cards, ${items.length} parsed`);
  for (const c of raw.slice(0, 2)) console.log(`[${site.id}] sample card`, JSON.stringify(c).slice(0, 400));
  for (const it of items.slice(0, 3)) console.log(`[${site.id}] sample item`, JSON.stringify(it).slice(0, 300));
  return items;
}

async function fetchRate() {
  try {
    const res = await fetch('https://rate.bot.com.tw/xrt/flcsv/0/day');
    const txt = await res.text();
    const r = parseBotCsv(txt);
    if (!r) console.warn('rate: HTTP', res.status, txt.slice(0, 200).replace(/\s+/g, ' '));
    return r;
  } catch (e) { console.warn('rate:', e.message); return null; }
}

async function main() {
  await fs.mkdir(DATA, { recursive: true });
  const history = await readJson(path.join(DATA, 'history.json'), {});
  const rates = await readJson(path.join(DATA, 'rates.json'), {});
  const meta = await readJson(path.join(DATA, 'meta.json'), {});

  const rate = await fetchRate();
  if (rate?.spotSell) rates[today] = rate;
  console.log('JPY rate', rate);

  // On a personal computer, BROWSER_CHANNEL=chrome uses the installed Google Chrome; HEADFUL=1 shows the window.
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || undefined, headless: !process.env.HEADFUL });
  const counts = {};
  for (const site of SITES) {
    if (ONLY && !ONLY.includes(site.id)) continue;
    try {
      const items = await scrapeSite(browser, site);
      counts[site.id] = items.length;
      if (items.length) mergeDay(history, today, site.brand, site.side, items);
    } catch (e) {
      console.error(`[${site.id}] failed: ${e.message}`);
      counts[site.id] = 0;
    }
  }
  await browser.close();

  const both = Object.values(history).filter(h => h.tw && h.jp).length;
  Object.assign(meta, { updated: today, counts, products: Object.keys(history).length, matched: both });
  await fs.writeFile(path.join(DATA, 'history.json'), JSON.stringify(history));
  await fs.writeFile(path.join(DATA, 'rates.json'), JSON.stringify(rates, null, 0));
  await fs.writeFile(path.join(DATA, 'meta.json'), JSON.stringify(meta, null, 2));
  console.log('done', meta);
  if (!Object.values(counts).some(Boolean)) process.exitCode = 1;
}

main();
