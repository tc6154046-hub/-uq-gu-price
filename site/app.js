{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ntd = v => 'NT$' + Math.round(v).toLocaleString('zh-TW');
const yen = v => '¥' + Math.round(v).toLocaleString('ja-JP');
const KEY = 'uqgu-settings-v1';
const PAGE = 60;

let H = {}, R = {}, META = {}, items = [], shown = PAGE;
let S = { brand: 'all', filter: 'both', sort: 'pct', rate: null, tax: false, fee: 0 };
try { Object.assign(S, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} };

const lastPt = s => s && s.pts[s.pts.length - 1];
const rateDates = () => Object.keys(R).sort();
const latestRate = () => { const d = rateDates(); return d.length ? R[d[d.length - 1]].spotSell : 0.2069; };
const rateOn = date => { let r = null; for (const d of rateDates()) { if (d <= date) r = R[d].spotSell; else break; } return r ?? latestRate(); };
const conv = (jpy, rate) => jpy / (S.tax ? 1.1 : 1) * (rate ?? S.rate) * (1 + S.fee / 100);

function build() {
  const latestDay = META.updated;
  items = Object.entries(H).map(([key, h]) => {
    const tw = lastPt(h.tw), jp = lastPt(h.jp);
    const twOn = h.tw && h.tw.last === latestDay, jpOn = h.jp && h.jp.last === latestDay;
    const jn = jp ? conv(jp[1]) : null;
    const diff = tw && jn != null ? tw[1] - jn : null;
    const dropAt = Math.max(...['tw', 'jp'].map(s => {
      const p = h[s]?.pts || []; for (let i = p.length - 1; i > 0; i--) if (p[i][1] < p[i - 1][1]) return Date.parse(p[i][0]); return 0;
    }));
    return {
      key, h, tw, jp, jn, diff, pct: diff != null && tw[1] ? diff / tw[1] * 100 : null,
      name: h.tw?.name || h.jp?.name || h.code, img: h.tw?.img || h.jp?.img || '',
      sale: !!((tw && tw[3]) || (jp && jp[3])), on: twOn || jpOn, dropAt,
      hay: [h.tw?.name, h.jp?.name, h.code].join(' ').toLowerCase(),
    };
  });
}

function visible() {
  const q = $('q').value.trim().toLowerCase();
  let out = items.filter(x => x.on || !META.updated);
  if (S.brand !== 'all') out = out.filter(x => x.h.brand === S.brand);
  if (S.filter === 'both') out = out.filter(x => x.diff != null);
  if (S.filter === 'cheaper') out = out.filter(x => x.diff > 0);
  if (S.filter === 'sale') out = out.filter(x => x.sale);
  if (q) out = out.filter(x => q.split(/\s+/).every(w => x.hay.includes(w)));
  const by = {
    pct: (a, b) => (b.pct ?? -1e9) - (a.pct ?? -1e9),
    amt: (a, b) => (b.diff ?? -1e9) - (a.diff ?? -1e9),
    tw: (a, b) => (a.tw?.[1] ?? 1e9) - (b.tw?.[1] ?? 1e9),
    drop: (a, b) => b.dropAt - a.dropAt,
  }[S.sort];
  return out.sort(by);
}

function diffHtml(x) {
  if (x.diff == null) return '<div class="diff" style="color:var(--mute)">' + (x.tw ? '日本官網沒找到同款' : '台灣官網沒找到同款') + '</div>';
  if (Math.abs(x.diff) < 1) return '<div class="diff">台日差不多</div>';
  return x.diff > 0
    ? `<div class="diff save">日本便宜 ${ntd(x.diff)}（${x.pct.toFixed(0)}%）</div>`
    : `<div class="diff loss">台灣便宜 ${ntd(-x.diff)}</div>`;
}

function renderList() {
  const list = visible();
  $('status').textContent = `${list.length.toLocaleString()} 件商品` + (META.updated ? `，資料日期 ${META.updated}` : '');
  $('grid').innerHTML = list.slice(0, shown).map(x => `
    <li class="card"><a href="#p-${esc(x.key)}">
      <div class="ph">${x.img ? `<img loading="lazy" referrerpolicy="no-referrer" src="${esc(x.img)}" alt="" onerror="this.remove()">` : ''}<span class="tag ${esc(x.h.brand)}">${x.h.brand === 'uq' ? 'UNIQLO' : 'GU'}</span>${x.sale ? '<span class="sale">特價</span>' : ''}</div>
      <div class="nm">${esc(x.name)}</div>
      <div class="pr">
        ${x.tw ? `<span>台灣</span><span class="num">${ntd(x.tw[1])}</span>` : ''}
        ${x.jp ? `<span>日本</span><span class="num">${yen(x.jp[1])} ≈ ${ntd(x.jn)}</span>` : ''}
      </div>${diffHtml(x)}</a></li>`).join('');
  $('more').hidden = list.length <= shown;
}

function series(side, h) {
  const p = h[side]?.pts || []; if (!p.length) return [];
  const pts = p.map(([d, v]) => [d, side === 'jp' ? conv(v, rateOn(d)) : v, v]);
  const end = h[side].last; if (end && end > pts[pts.length - 1][0]) pts.push([end, pts[pts.length - 1][1], pts[pts.length - 1][2]]);
  return pts;
}

function drawChart(el, h) {
  const tw = series('tw', h), jp = series('jp', h);
  const draw = () => {
    const W = el.clientWidth, Ht = el.clientHeight, pad = { l: 64, r: 12, t: 12, b: 28 };
    const all = [...tw, ...jp]; if (!all.length) { el.innerHTML = ''; return; }
    const ts = all.map(p => Date.parse(p[0])), vs = all.map(p => p[1]);
    let t0 = Math.min(...ts), t1 = Math.max(...ts); if (t1 === t0) { t0 -= 864e5; t1 += 864e5; }
    let v0 = Math.min(...vs) * 0.85, v1 = Math.max(...vs) * 1.08;
    const X = t => pad.l + (t - t0) / (t1 - t0) * (W - pad.l - pad.r), Y = v => pad.t + (1 - (v - v0) / (v1 - v0)) * (Ht - pad.t - pad.b);
    const step = s => s.map((p, i) => { const x = X(Date.parse(p[0])), y = Y(p[1]); return i ? `H${x.toFixed(1)}V${y.toFixed(1)}` : `M${x.toFixed(1)},${y.toFixed(1)}`; }).join('');
    const ticks = 4, grid = [];
    for (let i = 0; i <= ticks; i++) { const v = v0 + (v1 - v0) * i / ticks, y = Y(v); grid.push(`<line x1="${pad.l}" x2="${W - pad.r}" y1="${y}" y2="${y}" stroke="var(--line)"/><text x="${pad.l - 8}" y="${y + 4}" text-anchor="end" font-size="12" fill="var(--mute)">${Math.round(v).toLocaleString()}</text>`); }
    const fmtD = t => new Date(t).toISOString().slice(5, 10).replace('-', '/');
    const xl = W < 520 ? '' : `<text x="${pad.l}" y="${Ht - 6}" font-size="12" fill="var(--mute)">${fmtD(t0)}</text><text x="${W - pad.r}" y="${Ht - 6}" text-anchor="end" font-size="12" fill="var(--mute)">${fmtD(t1)}</text>`;
    el.innerHTML = `<svg viewBox="0 0 ${W} ${Ht}" role="img" aria-label="台灣與日本價格歷史">${grid.join('')}${xl}
      ${tw.length ? `<path d="${step(tw)}" fill="none" stroke="var(--ink)" stroke-width="2.5"/>` : ''}
      ${jp.length ? `<path d="${step(jp)}" fill="none" stroke="var(--save)" stroke-width="2.5" stroke-dasharray="6 4"/>` : ''}</svg>`;
  };
  draw(); const ro = new ResizeObserver(draw); ro.observe(el);
}

function renderDetail(key) {
  const h = H[key]; const v = $('detail-view');
  if (!h) { v.innerHTML = '<a class="back" href="#">← 回到列表</a><p>找不到這件商品。</p>'; return; }
  const x = items.find(i => i.key === key);
  const low = s => h[s]?.pts.length ? Math.min(...h[s].pts.map(p => p[1])) : null;
  const twLow = low('tw'), jpLow = low('jp');
  const rows = [...(h.tw?.pts || []).map(p => [p[0], '台灣', ntd(p[1]) + (p[2] > p[1] ? `（原價 ${ntd(p[2])}）` : '')]),
    ...(h.jp?.pts || []).map(p => [p[0], '日本', `${yen(p[1])} ≈ ${ntd(conv(p[1], rateOn(p[0])))}`])].sort((a, b) => b[0].localeCompare(a[0]));
  v.innerHTML = `<a class="back" href="#">← 回到列表</a>
  <div class="dt">
    <div class="ph">${x.img ? `<img referrerpolicy="no-referrer" src="${esc(x.img)}" alt="" onerror="this.remove()">` : ''}<span class="tag ${esc(h.brand)}">${h.brand === 'uq' ? 'UNIQLO' : 'GU'}</span></div>
    <div>
      <h1>${esc(x.name)}</h1>
      <p class="code">商品編號 ${esc(h.code)}${h.jp?.name && h.tw?.name ? `・日本名稱：${esc(h.jp.name)}` : ''}</p>
      <div class="stats">
        <div class="stat"><small>台灣現價</small><b class="num">${x.tw ? ntd(x.tw[1]) : '—'}</b><small>${twLow != null ? '歷史最低 ' + ntd(twLow) : ''}</small></div>
        <div class="stat"><small>日本現價換台幣</small><b class="num">${x.jp ? ntd(x.jn) : '—'}</b><small>${x.jp ? yen(x.jp[1]) + (jpLow != null ? '，最低 ' + yen(jpLow) : '') : ''}</small></div>
        <div class="stat"><small>價差</small><b class="num ${x.diff > 0 ? 'save' : x.diff < 0 ? 'loss' : ''}">${x.diff == null ? '—' : (x.diff > 0 ? '日本省 ' : '台灣省 ') + ntd(Math.abs(x.diff))}</b><small>${x.pct != null ? Math.abs(x.pct).toFixed(0) + '%' : ''}</small></div>
      </div>
      <div class="legend"><span><i style="background:var(--ink)"></i>台灣（NT$）</span><span><i style="background:var(--save)"></i>日本換算台幣（當天匯率）</span></div>
      <div class="fig" id="chart"></div>
      <div class="links">${h.tw?.url ? `<a href="${esc(h.tw.url)}" target="_blank" rel="noopener">台灣官網 ↗</a>` : ''}${h.jp?.url ? `<a href="${esc(h.jp.url)}" target="_blank" rel="noopener">日本官網 ↗</a>` : ''}</div>
      <table><thead><tr><th>日期</th><th>地區</th><th>價格</th></tr></thead><tbody>${rows.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td><td class="num">${r[2]}</td></tr>`).join('')}</tbody></table>
      <p class="hint">只列出價格有變動的日子。</p>
    </div>
  </div>`;
  drawChart($('chart'), h);
}

function route() {
  const m = /^#p-(.+)$/.exec(location.hash);
  $('list-view').hidden = !!m; $('detail-view').hidden = !m;
  if (m) { renderDetail(decodeURIComponent(m[1])); window.scrollTo(0, 0); } else renderList();
}

function syncControls() {
  document.querySelectorAll('.seg button').forEach(b => b.classList.toggle('on', b.dataset.brand === S.brand));
  $('filter').value = S.filter; $('sort').value = S.sort; $('rate').value = S.rate; $('tax').checked = S.tax; $('fee').value = S.fee;
  $('rate-note').textContent = `臺灣銀行日圓即期賣出（${rateDates().slice(-1)[0] || '—'}）：${latestRate()}。商品頁的歷史圖用每天當時的匯率。`;
}

function refresh() { save(); build(); shown = PAGE; route(); }
document.querySelectorAll('.seg button').forEach(b => b.addEventListener('click', () => { S.brand = b.dataset.brand; syncControls(); refresh(); }));
$('filter').addEventListener('change', e => { S.filter = e.target.value; refresh(); });
$('sort').addEventListener('change', e => { S.sort = e.target.value; refresh(); });
$('rate').addEventListener('input', e => { S.rate = +e.target.value || latestRate(); S.userRate = true; refresh(); });
$('tax').addEventListener('change', e => { S.tax = e.target.checked; refresh(); });
$('fee').addEventListener('input', e => { S.fee = +e.target.value || 0; refresh(); });
$('q').addEventListener('input', () => { if (location.hash) location.hash = ''; shown = PAGE; renderList(); });
$('more').addEventListener('click', () => { shown += PAGE; renderList(); });
window.addEventListener('hashchange', route);

Promise.all(['data/history.json', 'data/rates.json', 'data/meta.json'].map(u => fetch(u, { cache: 'no-cache' }).then(r => r.ok ? r.json() : {}).catch(() => ({}))))
  .then(([h, r, m]) => {
    H = h; R = r; META = m;
    if (!S.userRate) S.rate = latestRate();
    $('updated').textContent = META.updated ? `最後更新 ${META.updated}，共 ${META.products} 件商品，其中 ${META.matched} 件台日都有。` : '';
    syncControls(); build(); route();
  });
}
