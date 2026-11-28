const express = require('express');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8'));
const loadPrices = () => JSON.parse(fs.readFileSync(path.join(__dirname, 'prices.json'), 'utf8'));
const cache = {};

// we scrape
function walk(node, out) {
  if (Array.isArray(node)) return node.forEach(n => walk(n, out));
  if (node && typeof node === 'object') {
    if (typeof node.title === 'string' && 'price' in node && (node.slug || node.id)) out.push(node);
    Object.values(node).forEach(v => walk(v, out));
  }
}

function pickImage(a) {
  let u = a.defaultMedia?.mediaUrl || a.medias?.[0]?.mediaUrl || a.media?.url || a.image || a.thumbnail || '';
  if (u && u.startsWith('//')) u = 'https:' + u;
  return u || null;
}

function toDZD(price, unit) {
  const p = Number(price);
  if (!p) return null;
  const u = String(unit || '').toLowerCase();
  // Ouedkniss sometimes quotes in "millions" of old centimes: 1 million = 10,000 DA
  if (u.startsWith('m')) return p * 10000;
  if (u.startsWith('mil') && u.includes('ard')) return p * 10000000;
  return p;
}

async function scrape(category) {
  const tpl = cfg.categories[category];
  if (!tpl) throw new Error(`No URL set for "${category}" in config.json`);
  const browser = await chromium.launch({ headless: true });
  const seen = new Map();
  try {
    const ctx = await browser.newContext({ locale: 'fr-DZ' });
    for (let pg = 1; pg <= cfg.pagesPerCategory; pg++) {
      const page = await ctx.newPage();
      page.on('response', async r => {
        if (!r.url().includes('graphql')) return;
        try {
          const found = [];
          walk(await r.json(), found);
          for (const a of found) {
            const dzd = toDZD(a.price, a.priceUnit);
            if (!dzd) continue;
            seen.set(a.id || a.slug, {
              id: String(a.id || a.slug),
              title: a.title.trim(),
              priceDZD: dzd,
              url: `https://www.ouedkniss.com/${a.slug}-d${a.id}`,
              city: a.cities?.[0]?.name || a.city?.name || '',
              image: pickImage(a),
              createdAt: a.createdAt || a.refreshedAt || a.date || null,
            });
          }
        } catch {}
      });
      await page.goto(tpl.replace('{page}', pg), { waitUntil: 'networkidle', timeout: 60000 });
      await page.waitForTimeout(1500);
      await page.close();
    }
  } finally { await browser.close(); }
  return [...seen.values()];
}

// price matching
function nearest(n, list) {
  return list.reduce((b, x) => Math.abs(Math.log(x / n)) < Math.abs(Math.log(b / n)) ? x : b);
}

function parseGB(t) {
  const kit = t.match(/(\d+)\s?x\s?(\d+)\s?(go|gb|g)\b/);
  if (kit) return Number(kit[1]) * Number(kit[2]);
  const m = t.match(/(\d+(?:[.,]\d+)?)\s?(go|gb|g|to|tb)\b/);
  if (!m) return null;
  return Math.round(Number(m[1].replace(',', '.')) * (m[2][0] === 't' ? 1000 : 1));
}

function derivedKeys(title) {
  const t = title.toLowerCase();
  const gb = parseGB(t);
  const keys = [];
  if (!gb) return keys;
  const ddr = t.match(/ddr\s?([345])/);
  if (ddr) {
    const so = /so-?dimm|laptop|portable|notebook/.test(t) ? '-sodimm' : '';
    keys.push(`ram-ddr${ddr[1]}-${gb}${so}`);
  }
  if (/extern|usb|boitier|boîtier/.test(t)) return keys;
  if (/nvme|m\.?2|pcie/.test(t)) keys.push(`ssd-nvme-${nearest(gb, [128, 256, 512, 1000, 2000, 4000])}`);
  else if (/ssd/.test(t)) keys.push(`ssd-sata-${nearest(gb, [128, 256, 512, 1000, 2000, 4000])}`);
  else if (/hdd|disque dur|rpm|7200|5400|sata/.test(t)) keys.push(`hdd-${nearest(gb, [500, 1000, 2000, 4000, 8000])}`);
  return keys;
}

function match(title, items) {
  const squashed = title.toLowerCase().replace(/[^a-z0-9]/g, '');
  const keys = derivedKeys(title);
  let best = null;
  for (const it of items) {
    let score = 0;
    if (it.key) score = keys.includes(it.key) ? 1 : 0;
    else for (const m of [].concat(it.match)) if (squashed.includes(m)) score = Math.max(score, m.length);
    if (score && (!best || score > best.score)) best = { it, score };
  }
  return best?.it || null;
}

function verdict(ratio) {
  if (ratio < 0.5) return 'suspicious';
  if (ratio < 0.85) return 'good';
  if (ratio <= 1.25) return 'fair';
  return 'overpriced';
}

function enrich(offers, rate, items) {
  return offers.map(o => {
    const ref = match(o.title, items);
    const priceUSD = o.priceDZD / rate;
    const out = { ...o, priceUSD: +priceUSD.toFixed(2) };
    const h = history[o.id];
    if (h) { out.firstSeen = h.first; if (h.prices[0][1] !== o.priceDZD) out.wasDZD = h.prices[0][1]; if (h.prices.length > 1) out.prices = h.prices.slice(-30); }
    if (ref) {
      const ratio = priceUSD / ref.usd;
      Object.assign(out, { refName: ref.name, refUSD: ref.usd, ratio: +ratio.toFixed(2), verdict: ref.legacy ? 'legacy' : verdict(ratio) });
    } else out.verdict = 'unknown';
    return out;
  });
}

// price history and saved deals
const DATA = path.join(__dirname, 'data');
fs.mkdirSync(DATA, { recursive: true });
const rj = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8')); } catch { return d; } };
const wj = (f, v) => fs.writeFileSync(path.join(DATA, f), JSON.stringify(v));
let history = rj('history.json', {});
let idx = rj('index.json', {});
const status = { last: {}, nextAt: 0 };
const sched = cfg.schedule || {};
const TTL = (sched.enabled === false ? cfg.cacheMinutes : Math.max(cfg.cacheMinutes, (sched.intervalMinutes || 45) * 2)) * 60000;
for (const id of Object.keys(history)) if (history[id].last < Date.now() - 60 * 86400000) delete history[id];

function record(category, offers) {
  const now = Date.now();
  for (const o of offers) {
    const h = history[o.id] || (history[o.id] = { cat: category, first: now, prices: [] });
    const last = h.prices[h.prices.length - 1];
    if (!last || last[1] !== o.priceDZD) h.prices.push([now, o.priceDZD]);
    h.last = now;
  }
  wj('history.json', history);
  // market index
  const items = loadPrices().items.filter(i => i.category === category);
  const vals = offers.map(o => { const r = match(o.title, items); return r && !r.legacy ? o.priceDZD / r.usd : null; }).filter(Boolean).sort((a, b) => a - b);
  if (vals.length >= 3) {
    (idx[category] = idx[category] || []).push([now, Math.round(vals[Math.floor(vals.length / 2)] * 10) / 10, vals.length]);
    if (idx[category].length > 600) idx[category].shift();
    wj('index.json', idx);
  }
}

// check if saved listings are still available
let checking = null;
const GONE = /annonce (introuvable|expir|supprim)|n.existe plus|plus disponible|page introuvable|page not found/;
function checkSaved() {
  if (checking) return checking;
  checking = (async () => {
    const saved = rj('saved.json', []);
    if (!saved.length) return saved;
    const browser = await chromium.launch({ headless: true });
    try {
      const ctx = await browser.newContext({ locale: 'fr-DZ' });
      for (const sv of saved) {
        const page = await ctx.newPage();
        let price = null;
        page.on('response', async r => {
          if (!r.url().includes('graphql')) return;
          try {
            const f = []; walk(await r.json(), f);
            const m = f.find(a => String(a.id) === sv.id);
            if (m) { const d = toDZD(m.price, m.priceUnit); if (d) price = d; }
          } catch {}
        });
        try {
          const resp = await page.goto(sv.url, { waitUntil: 'networkidle', timeout: 45000 });
          await page.waitForTimeout(1000);
          const body = ((await page.textContent('body')) || '').toLowerCase();
          const gone = (resp && resp.status() >= 400) || !page.url().includes(`-d${sv.id}`) || GONE.test(body);
          sv.status = gone ? 'gone' : 'ok';
          if (!gone && price) sv.nowDZD = price;
        } catch (e) { /* network problem, keep previous status without an error (intentional)*/ }
        sv.checkedAt = Date.now();
        await page.close();
      }
    } finally { await browser.close(); }
    const cur = rj('saved.json', []);   // merge, in case something was deleted meanwhile
    cur.forEach(c => { const sv = saved.find(x => x.id === c.id); if (sv) Object.assign(c, { status: sv.status, nowDZD: sv.nowDZD, checkedAt: sv.checkedAt }); });
    wj('saved.json', cur);
    return cur;
  })().finally(() => { checking = null; });
  return checking;
}

// server code
const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/categories', (req, res) => res.json(Object.keys(cfg.categories)));

app.get('/api/offers', async (req, res) => {
  const { category = 'ram', refresh } = req.query;
  const prices = loadPrices();
  const rate = Number(req.query.rate) || prices.usdToDzd;
  try {
    const c = cache[category];
    if (!c || refresh || Date.now() - c.at > TTL) {
      cache[category] = { at: Date.now(), offers: await scrape(category) };
      record(category, cache[category].offers);
      status.last[category] = cache[category].at;
    }
    const items = prices.items.filter(i => i.category === category);
    res.json({ rate, fetchedAt: cache[category].at, offers: enrich(cache[category].offers, rate, items) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// scrolling news feed
const ncfg = cfg.news || {};
let newsCache = { at: 0, data: null };

const decode = s => s
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, '')
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

function parseFeed(xml, source) {
  const out = [];
  for (const m of xml.matchAll(/<(item|entry)[\s>][\s\S]*?<\/\1>/g)) {
    const b = m[0];
    const title = (b.match(/<title[^>]*>([\s\S]*?)<\/title>/) || [])[1];
    let link = (b.match(/<link[^>]*>([\s\S]*?)<\/link>/) || [])[1];
    link = link ? decode(link) : (b.match(/<link[^>]*href="([^"]+)"/) || [])[1];
    const date = (b.match(/<(?:pubDate|published|updated|dc:date)[^>]*>([\s\S]*?)<\/(?:pubDate|published|updated|dc:date)>/) || [])[1];
    if (!title || !link || !/^https?:/.test(link)) continue;
    const d = date ? Date.parse(decode(date)) : NaN;
    out.push({ title: decode(title), link, source, date: isNaN(d) ? 0 : d });
  }
  return out;
}

async function fetchText(url) {
  const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (PartTracker)' }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.text();
}

const WX = { 0: 'clear sky', 1: 'mostly clear', 2: 'partly cloudy', 3: 'overcast', 45: 'foggy', 48: 'foggy',
  51: 'light drizzle', 53: 'drizzle', 55: 'heavy drizzle', 61: 'light rain', 63: 'rain', 65: 'heavy rain',
  71: 'light snow', 73: 'snow', 75: 'heavy snow', 80: 'rain showers', 81: 'rain showers', 82: 'violent showers',
  95: 'thunderstorm', 96: 'thunderstorm', 99: 'thunderstorm' };

async function getWeather(w) {
  if (!w) return null;
  const j = JSON.parse(await fetchText(`https://api.open-meteo.com/v1/forecast?latitude=${w.lat}&longitude=${w.lon}&current=temperature_2m,weather_code,wind_speed_10m`));
  const c = j.current;
  return `${w.name}: ${Math.round(c.temperature_2m)}°C, ${WX[c.weather_code] || 'unsettled'}, wind ${Math.round(c.wind_speed_10m)} km/h`;
}

app.get('/api/news', async (req, res) => {
  const mins = ncfg.cacheMinutes || 15;
  if (!newsCache.data || Date.now() - newsCache.at > mins * 60000) {
    const feeds = ncfg.feeds || [];
    const [rs, weather] = await Promise.all([
      Promise.allSettled(feeds.map(async f => parseFeed(await fetchText(f.url), f.name).slice(0, 10))),
      getWeather(ncfg.weather).catch(() => null),
    ]);
    const cutoff = Date.now() - 14 * 86400000;
    const headlines = rs.filter(r => r.status === 'fulfilled').flatMap(r => r.value)
      .filter(h => !h.date || h.date > cutoff).sort((a, b) => b.date - a.date).slice(0, 40);
    const empty = !headlines.length && !weather;
    newsCache = { at: empty ? Date.now() - (mins - 1) * 60000 : Date.now(), data: { headlines, weather } };
  }
  res.json(newsCache.data);
});

app.get('/api/status', (req, res) => res.json({ now: Date.now(), nextAt: status.nextAt, last: status.last }));
app.get('/api/index', (req, res) => res.json(idx));
app.get('/api/watch', (req, res) => res.json(rj('watch.json', [])));
app.post('/api/watch', (req, res) => {
  const { part, maxUSD } = req.body || {};
  if (!part || !(Number(maxUSD) > 0)) return res.status(400).json({ error: 'need part and max price' });
  const l = rj('watch.json', []);
  l.push({ id: Date.now().toString(36), part: String(part).slice(0, 60), maxUSD: Number(maxUSD) });
  wj('watch.json', l); res.json(l);
});
app.delete('/api/watch/:id', (req, res) => {
  const l = rj('watch.json', []).filter(w => w.id !== req.params.id);
  wj('watch.json', l); res.json(l);
});
app.put('/api/saved/:id/note', (req, res) => {
  const l = rj('saved.json', []);
  const sv = l.find(x => x.id === req.params.id);
  if (sv) { sv.note = String((req.body || {}).note || '').slice(0, 300); wj('saved.json', l); }
  res.json(l);
});
app.get('/api/ui', (req, res) => res.json(cfg.ui || {}));
app.get('/api/saved', (req, res) => res.json(rj('saved.json', [])));
app.post('/api/saved', (req, res) => {
  const o = req.body || {};
  if (!o.id || !o.url) return res.status(400).json({ error: 'bad listing' });
  const list = rj('saved.json', []);
  if (!list.find(x => x.id === String(o.id))) {
    list.unshift({ id: String(o.id), title: o.title, url: o.url, image: o.image, city: o.city, category: o.category,
      createdAt: o.createdAt, priceDZD: o.priceDZD, nowDZD: o.priceDZD, refName: o.refName, refUSD: o.refUSD,
      savedAt: Date.now(), status: 'ok', checkedAt: Date.now() });
    wj('saved.json', list);
  }
  res.json(list);
});
app.delete('/api/saved/:id', (req, res) => {
  const list = rj('saved.json', []).filter(x => x.id !== req.params.id);
  wj('saved.json', list);
  res.json(list);
});
app.post('/api/saved/check', async (req, res) => {
  try { res.json(await checkSaved()); } catch (e) { res.status(500).json({ error: e.message }); }
});

// in-app browser
const listCache = new Map(), inflight = new Map();
const okUrl = u => /^https:\/\/(www\.)?ouedkniss\.com\//.test(u || '');
const stripHtml = t => String(t || '').replace(/<br\s*\/?>|<\/p>|<\/li>|<p[^>]*>|<li[^>]*>/gi, '\n').replace(/<[^>]+>/g, '')
  .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
  .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
function collectImgs(n, out) {
  if (typeof n === 'string') { if (/^https?:\/\/\S+\.(jpe?g|png|webp)(\?\S*)?$/i.test(n)) out.add(n); }
  else if (Array.isArray(n)) n.forEach(x => collectImgs(x, out));
  else if (n && typeof n === 'object') Object.values(n).forEach(x => collectImgs(x, out));
}
async function loadListing(url) {
  const id = (url.match(/-d(\d+)(?:[/?#]|$)/) || [])[1];
  const browser = await chromium.launch({ headless: true });
  try {
    const ctx = await browser.newContext({ locale: 'fr-DZ', viewport: { width: 1100, height: 900 } });
    const page = await ctx.newPage();
    let obj = null;
    page.on('response', async r => {
      if (!r.url().includes('graphql')) return;
      try {
        const f = []; walk(await r.json(), f);
        const m = f.filter(a => String(a.id) === id).sort((a, b) => Object.keys(b).length - Object.keys(a).length)[0];
        if (m && (!obj || Object.keys(m).length > Object.keys(obj).length)) obj = m;
      } catch {}
    });
    await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForTimeout(1500);
    const dom = await page.evaluate(() => {
      const m = p => (document.querySelector(`meta[property="${p}"]`) || {}).content || '';
      return { title: m('og:title') || document.title, desc: m('og:description') || ((document.querySelector('meta[name=description]') || {}).content || ''),
        og: m('og:image'), imgs: [...document.images].filter(i => i.naturalWidth >= 300).map(i => i.currentSrc || i.src) };
    });
    const set = new Set(); if (obj) collectImgs(obj, set);
    if (!set.size) { [dom.og, ...dom.imgs].filter(Boolean).forEach(u => set.add(u)); }
    const h = Math.min(await page.evaluate(() => document.documentElement.scrollHeight), 7000);
    const shot = await page.screenshot({ type: 'jpeg', quality: 60, fullPage: true, clip: { x: 0, y: 0, width: 1100, height: h } }).catch(() => null);
    const data = {
      url, title: (obj && obj.title) || dom.title || url,
      description: stripHtml((obj && typeof obj.description === 'string' && obj.description) || dom.desc),
      city: obj ? ((obj.cities && obj.cities[0] && obj.cities[0].name) || (obj.city && obj.city.name) || '') : '',
      createdAt: (obj && (obj.createdAt || obj.refreshedAt)) || null,
      seller: obj ? ((obj.store && obj.store.name) || (obj.user && (obj.user.username || obj.user.name)) || '') : '',
      images: [...set].slice(0, 12),
    };
    const rec = { at: Date.now(), data, shot };
    listCache.set(url, rec);
    if (listCache.size > 40) listCache.delete(listCache.keys().next().value);
    return rec;
  } finally { await browser.close(); }
}
function getListing(url, force) {
  const hit = listCache.get(url);
  if (hit && !force && Date.now() - hit.at < 30 * 60000) return Promise.resolve(hit);
  if (!inflight.has(url)) inflight.set(url, loadListing(url).finally(() => inflight.delete(url)));
  return inflight.get(url);
}
app.get('/api/listing', async (req, res) => {
  const url = String(req.query.url || '');
  if (!okUrl(url)) return res.status(400).json({ error: 'only ouedkniss.com listings can be opened here' });
  try { const r = await getListing(url, !!req.query.refresh); res.json({ ...r.data, shot: !!r.shot, fetchedAt: r.at }); }
  catch (e) { res.status(500).json({ error: e.message }); }
});
app.get('/api/listing/shot', (req, res) => {
  const r = listCache.get(String(req.query.url || ''));
  if (!r || !r.shot) return res.sendStatus(404);
  res.type('jpeg').send(r.shot);
});

// background scrape schedule
function startSchedule() {
  if (sched.enabled === false) return;
  const ms = (sched.intervalMinutes || 45) * 60000;
  const run = async () => {
    status.nextAt = Date.now() + ms;
    for (const category of Object.keys(cfg.categories)) {
      if (!cfg.categories[category]) continue;
      try {
        const offers = await scrape(category);
        cache[category] = { at: Date.now(), offers };
        record(category, offers);
        status.last[category] = cache[category].at;
      } catch (e) { console.log('[schedule]', category, e.message); }
      await new Promise(r => setTimeout(r, 15000));
    }
  };
  status.nextAt = Date.now() + 3000;
  setTimeout(run, 3000);
  setInterval(run, ms);
}
startSchedule();

app.listen(cfg.port, () => console.log(`Part tracker: http://localhost:${cfg.port}`));
