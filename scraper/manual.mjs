// Merge a hand-checked price file (data/manual/YYYY-MM-DD.json) into data/history.json.
// File shape: { "date": "2026-12-11", "rate": {"spotSell":0.2069,"cashSell":0.2084},
//   "items": [{ "brand":"uq", "code":"486171", "tw":{name,url,price,orig,sale}, "jp":{name,url,price,orig,sale} }] }
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mergeDay } from './parse.mjs';

const DATA = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const file = process.argv[2];
if (!file) { console.error('usage: node scraper/manual.mjs data/manual/YYYY-MM-DD.json'); process.exit(1); }
const day = JSON.parse(await fs.readFile(file, 'utf8'));
const read = async (f, d) => { try { return JSON.parse(await fs.readFile(path.join(DATA, f), 'utf8')); } catch { return d; } };
const history = await read('history.json', {});
const rates = await read('rates.json', {});
const meta = await read('meta.json', {});
if (day.rate) rates[day.date] = day.rate;
for (const it of day.items) {
  for (const side of ['tw', 'jp']) {
    if (it[side]) mergeDay(history, day.date, it.brand, side, [{ codes: [it.code], ...it[side] }]);
  }
}
Object.assign(meta, { updated: day.date, products: Object.keys(history).length, matched: Object.values(history).filter(h => h.tw && h.jp).length, source: 'manual' });
await fs.writeFile(path.join(DATA, 'history.json'), JSON.stringify(history));
await fs.writeFile(path.join(DATA, 'rates.json'), JSON.stringify(rates));
await fs.writeFile(path.join(DATA, 'meta.json'), JSON.stringify(meta, null, 2));
console.log(meta);
