import test from 'node:test';
import assert from 'node:assert/strict';
import { parseJpCard, parseTwCard, parseBotCsv, mergeDay, collapseJp } from './parse.mjs';

test('JP card with sale flag', () => {
  const r = parseJpCard('/jp/ja/products/E479790-000/00?colorDisplayCode=32',
    'ソフトニットフリースモックネックT, ¥1,290, 12/17まで期間限定価格, 男女兼用, リサイクル素材');
  assert.deepEqual(r.codes, ['479790']);
  assert.equal(r.name, 'ソフトニットフリースモックネックT');
  assert.equal(r.price, 1290);
  assert.equal(r.sale, true);
});

test('JP card regular', () => {
  const r = parseJpCard('/jp/ja/products/E361214-000/00?colorDisplayCode=08', '3Dバレルジーンズ(丈短め), ¥2,990, オンライン商品');
  assert.equal(r.price, 2990);
  assert.equal(r.sale, false);
});

test('JP non-product link ignored', () => {
  assert.equal(parseJpCard('/jp/ja/men/tops', 'トップス'), null);
});

test('TW card with original price', () => {
  const r = parseTwCard('/tw/zh_TW/product-detail.html?productCode=u0000000054936',
    'HEATTECH 圓領T恤(長袖) 478938 / 485811 489682',
    '女裝, XS-3XL HEATTECH 圓領T恤(長袖) 478938 / 485811 489682 原價：NT$490 NT$390 期間限定 截至 12/24 限定價格 4.9(251)');
  assert.deepEqual(r.codes, ['478938', '485811', '489682']);
  assert.equal(r.name, 'HEATTECH 圓領T恤(長袖)');
  assert.equal(r.price, 390);
  assert.equal(r.orig, 490);
  assert.equal(r.sale, true);
});

test('TW card regular', () => {
  const r = parseTwCard('/tw/zh_TW/product-detail.html?productCode=u0000000055085',
    'PUFFTECH 輕暖科技外套 486171', '男裝, XS-4XL PUFFTECH 輕暖科技外套 486171 NT$1,690 5.0(5)');
  assert.equal(r.price, 1690);
  assert.equal(r.orig, 1690);
  assert.equal(r.sale, false);
});

test('BOT csv', () => {
  const csv = '幣別,匯率,現金,即期,遠期10天,遠期30天,遠期60天,遠期90天,遠期120天,遠期150天,遠期180天,匯率,現金,即期,遠期10天\n' +
    'JPY,本行買入,0.19520,0.20290,0.2,0.2,0.2,0.2,0.2,0.2,0.2,本行賣出,0.20840,0.20690,0.2\n';
  assert.deepEqual(parseBotCsv(csv), { spotSell: 0.2069, cashSell: 0.2084 });
});

test('mergeDay records only changes', () => {
  const h = {};
  const it = [{ codes: ['486171'], name: 'x', price: 1690, orig: 1690, sale: false }];
  mergeDay(h, '2026-12-11', 'uq', 'tw', it);
  mergeDay(h, '2026-12-12', 'uq', 'tw', it);
  mergeDay(h, '2026-12-13', 'uq', 'tw', [{ ...it[0], price: 1490, sale: true }]);
  assert.equal(h['uq-486171'].tw.pts.length, 2);
  assert.equal(h['uq-486171'].tw.last, '2026-12-13');
});

test('collapseJp prefers variant 00', () => {
  const out = collapseJp([
    { codes: ['450195'], variant: '01', price: 1990 },
    { codes: ['450195'], variant: '00', price: 2990 },
  ]);
  assert.equal(out.length, 1);
  assert.equal(out[0].price, 2990);
  assert.equal(out[0].low, 1990);
});
