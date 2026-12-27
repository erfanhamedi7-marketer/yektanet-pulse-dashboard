const { JWT } = require('google-auth-library');
const auth = require('./_auth');
const {readPages} = require('../lib/dashboard-workbook');

// Whitelist of spreadsheet IDs this endpoint is allowed to read, so it can't
// be used as an open proxy to any sheet the service account happens to see.
// Add a new line here whenever a new project's Google Sheet is connected.
const ALLOWED_SPREADSHEETS = new Set([
  '1r9f3Vdl6ldgQeL50tHX4TxjVP0H_UxYeYFKhGFp0yeQ', // Talaeen (formerly Yektanet)
  '1DdhvkT6gVXKoDiicgXnXHTq32yZg3aGpJx97RT4wYeU', // Blue
  '1zBI8XWTlU0huKwd-_IQYvdwxAinvJjAnD7ZPwedO5UA', // Blue Junior
  '18ohsYVwngt7UJ5BwvBBWdhpQ2IOxO4b08-D4OMm2VEQ', // Wepod
  '1EvYoVf6HYp3Nbo02N47qYtaLesJBDVi9urQvOXVs1LQ', // Bankino
  '1sjDcBvUZhJKpBzBngCWmxOXURR0MzPdjs9p8v5CyUxU', // Shahr-e Lavazem Khanegi
  '1dgyCKN89-SF-3IANYg2F9F3tySvjnr4oyn9pbkukAFI', // Snapp Pay
  '1u3kf4CxRJNghQDk-0A7hbYEVktVbprlLfByF2X9gR_c', // Snapp Cab
  '1SUcOo8o0lwtSQH-HCtm8HipVqN52abbI-Ds77ZeotFg', // Snapp Bimeh
  '1wkhar01OJITwmoR8RhRBivVBJPG7PuylxMzrtDXx-o8', // Snapp Box
  '1VTHX_I9LBBYc0fpVBAUZm2Nn7ihtPqbpxLay_yDlUBE', // Tochal
  '18dU5hlkIxoqF000GjgkPlJ6EbBXU0b_TzP0DAMpiJzw', // Arzplus
  '1fOn7G0qGS98KL-hU2oNZBqoacTkuasmkDZEQGXLKzD0', // Ramzarz News
  '10hRbyK0f2x7jrzZ8vYgQA8GoG_xONdL73AwXAsPPYLI', // Firouzeh
  '1OJcJVwBH2qBftWC9W1ddVgnPXfRuQdzYjYWbGWPqv5Q', // Tara
  '1Gp30Q3tpfJw0Z8NNHOcCpvptyKZnh0ABw3P5Prf5BP8', // Talasea (Talasea / Noghresea / Meschi web)
  '1oG7M3zng4jG57tbKwGyUbfsNGFb_Vu-QQT_-_KBVSck', // Agah
  '1izpnAk0BM49IMTsBv1HTuEUh5dCTT61ukMA-fklLOgk'  // Technopay
]);

let cachedClient = null;
function getClient() {
  if (cachedClient) return cachedClient;
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const key = (process.env.GOOGLE_PRIVATE_KEY || '').replace(/\\n/g, '\n');
  if (!email || !key) {
    throw new Error('Missing GOOGLE_SERVICE_ACCOUNT_EMAIL or GOOGLE_PRIVATE_KEY environment variables');
  }
  cachedClient = new JWT({
    email,
    key,
    scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly']
  });
  return cachedClient;
}

// Google allows the service account 60 read requests a minute, and every
// dashboard load used to spend one per tab (about 40). Now the browser asks
// for all the tabs of a spreadsheet at once and they are read with one
// batchGet, which Google counts as a single request. On top of that each warm
// function instance keeps what it read for two minutes, and keeps it longer
// as a fallback for when Google refuses with a quota error.
const memo = new Map();             // key → { at, payload }
const FRESH_MS = 2 * 60 * 1000;
const FALLBACK_MS = 24 * 60 * 60 * 1000;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const isQuota = err => {
  const code = err && (err.code || (err.response && err.response.status));
  return Number(code) === 429 || /quota/i.test((err && err.message) || '');
};

// Rows go out as arrays under one header list rather than as objects that
// repeat every column name, which roughly halves what the browser has to
// download and parse; the front-end turns them back into objects. Rows with
// nothing in them (pre-formatted blank lines at the bottom of a sheet) are
// dropped here.
const AZKIVAM = '1fwSt6REkBos43znlHyUKupc3C5uKniX_ivOyn8ElaB0';
const LINE = '1o0u_q49MhuX1_LRs5U7jueeQ-NTOgiXQ0n54W0nORXM';
const WALLGOLD = '1y3WSl-nQ8Jxyf3llin9vQ99OmoCNnU-3cKT50fhmTDQ';
const TABDEAL = '1SNohtXlz3KuD0HHdsuwL5D0FjVd8ACTKpPfO0GiKSdM';
const TABDEAL_COLUMNS = new Map([
  ['CPA - Total UTM',['Date','UTM Campaign','UTM Term','UTM Content','Register','KYC']],
  ['CPA - Publishers',['date','campaign','publisher','cost']],
  ['CPA - Items',['date','campaign','ad_id','ad_text','cost']]
]);

function compact(values, columns){
  if(!values || !values.length) return { headers: [], rows: [] };
  const [source, ...rows] = values;
  const indices = source.map((_,i)=>i).filter(i=>!columns || columns.includes(source[i]));
  const headers = indices.map(i=>source[i]);
  const filled = rows
    .filter(row => row.some(v => v !== '' && v !== null && v !== undefined))
    .map(row => indices.map(i => row[i] !== undefined ? row[i] : ''));
  return { headers, rows: filled };
}

const KIAVIN = '1JQHde0TSnqJIJ7kPd7cg9q7E6iiwpXB7kCvDwWBxwWc';
const QUALITY = 'Lead Quality';

// Return daily counts only. No contact details or individual statuses reach the client.
function leadQuality(values){
  const [headers = [], ...rows] = values || [];
  const cols = ['تاریخ ثبت','utm_campaign','utm_content','وضعیت','شماره تماس'].map(h => headers.indexOf(h));
  if(cols.includes(-1)) throw Error('ستون‌های تب کیفیت لید کامل نیستند');
  const leads = new Map();
  const today = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tehran'}).format(new Date());
  for(const row of rows){
    const [stamp, campaign, content, status, raw] = cols.map(i => String(row[i] ?? '').trim());
    const phone = raw.replace(/[۰-۹٠-٩]/g, d => String(d.charCodeAt(0) & 15))
      .replace(/\D/g,'').replace(/^(?:0098|98|0)(?=9\d{9}$)/,'');
    if(!phone || !stamp || stamp >= today) continue;
    // Keep first-touch attribution even when a later row records the order.
    const prior = leads.get(phone);
    const lead = !prior || stamp < prior.stamp ? {stamp,campaign,content} : prior;
    lead.converted = prior?.converted || status === 'سفارش';
    leads.set(phone,lead);
  }
  const groups = new Map();
  for(const {stamp,campaign,content,converted} of leads.values()){
    const date = stamp.split('T')[0];
    const key = JSON.stringify([date,campaign,content]);
    if(!groups.has(key)) groups.set(key,[date,campaign,content,0,0]);
    const counts = groups.get(key);
    counts[3]++;
    if(converted) counts[4]++;
  }
  return {headers:['date','campaign','content','leads','orders'],rows:[...groups.values()]};
}

async function readSheets(spreadsheetId, sheets){
  const client = getClient();
  // UNFORMATTED_VALUE returns the cell's real number instead of the text the
  // sheet happens to display: a Cost column formatted as scientific
  // ("1.48E+08") or rounded for width would otherwise reach the dashboard
  // already mangled. Dates still come through as their displayed string
  // rather than a serial number, which is what the front-end parses.
  const ranges = sheets.map(sh => 'ranges=' + encodeURIComponent("'" + sh.replace(/'/g, "''") + "'")).join('&');
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchGet?${ranges}`
    + `&valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING`;
  // A quota refusal is retried twice, a moment apart, before giving up.
  for(let attempt = 0; ; attempt++){
    try{
      const response = await client.request({ url });
      const out = {};
      (response.data.valueRanges || []).forEach((vr, i) => { out[sheets[i]] = spreadsheetId === KIAVIN && sheets[i] === QUALITY
        ? leadQuality(vr.values) : compact(vr.values, spreadsheetId === TABDEAL ? TABDEAL_COLUMNS.get(sheets[i]) : null); });
      return out;
    }catch(err){
      if(!isQuota(err) || attempt >= 2) throw err;
      await sleep(attempt === 0 ? 1500 : 3000);
    }
  }
}

let registryCache;
async function registeredDeliverySource(report, kind, id, sheets){
  const store = process.env.STORE_SPREADSHEET_ID;
  if(!store || sheets.length !== 1 || typeof report !== 'string' || !/^[\w-]{1,120}$/.test(report) ||
     !['publishers','items'].includes(kind)) return false;
  const key = `delivery-source|${report}|${kind}`;
  const base = `https://sheets.googleapis.com/v4/spreadsheets/${store}/values/`;
  const get = range => getClient().request({url:base+encodeURIComponent(range)+'?valueRenderOption=UNFORMATTED_VALUE'});
  const keys = (await get("'Sheet1'!A:A")).data.values || [];
  const row = keys.map(([name]) => name).lastIndexOf(key) + 1;
  if(!row) return false;
  const cells = (await get(`'Sheet1'!D${row}:Z${row}`)).data.values?.[0] || [];
  const source = JSON.parse(cells.join('') || '{}');
  return source?.source === 'sheet' && source.workbook === id && source.tab === sheets[0];
}
async function registeredSource(id, sheets) {
  const store = process.env.STORE_SPREADSHEET_ID;
  if (!store || id === store) return false;
  if (!registryCache || Date.now()-registryCache.at > FRESH_MS) {
    const pages = await readPages(opts=>getClient().request(opts).then(r=>r.data),
      'https://sheets.googleapis.com/v4/spreadsheets/'+store);
    const sources = new Map();
    for (const row of pages) {
      const [page,enabled,,,,,book] = row;
      if (!page || !book || String(enabled).toLowerCase()==='false') continue;
      if (!sources.has(book)) sources.set(book,new Set(book === KIAVIN ? [QUALITY] : []));
      if (page === 'azkivam-web' && book === AZKIVAM) {
        sources.get(book).add('Looker Data').add('Yektanet - Web');
      }
      if (page === 'line' && book === LINE) {
        sources.get(book).add('Looker').add('Yektanet');
      }
      if (page === 'wallgold-web' && book === WALLGOLD) {
        sources.get(book).add('Wallgold - Web').add('Yektanet - Web');
      }
      if (page === 'tabdeal-cpa' && book === TABDEAL) {
        for (const tab of TABDEAL_COLUMNS.keys()) sources.get(book).add(tab);
      }
      for (const name of row.slice(7,9).filter(Boolean)) sources.get(book).add(name);
    }
    registryCache = {at:Date.now(),sources};
  }
  return sheets.every(s=>registryCache.sources.get(id)?.has(s));
}

module.exports = async (req, res) => {
  // Data only for someone signed in (see _auth.js).
  if (!auth.getSession(req)) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(401).json({ error: 'login required', code: 'auth' });
    return;
  }
  try {
    const { spreadsheetId, deliveryReport, deliveryKind } = req.query;
    const raw = req.query.sheet;
    const sheets = [...new Set([].concat(raw || []).filter(Boolean))];
    if (typeof spreadsheetId !== 'string' || !/^[\w-]{15,100}$/.test(spreadsheetId) || !sheets.length || sheets.some(s => typeof s !== 'string')) {
      res.status(400).json({ error: 'Missing spreadsheetId or sheet query param' });
      return;
    }
    if (spreadsheetId === process.env.STORE_SPREADSHEET_ID ||
        (!ALLOWED_SPREADSHEETS.has(spreadsheetId) && !(deliveryReport
          ? await registeredDeliverySource(deliveryReport,deliveryKind,spreadsheetId,sheets)
          : await registeredSource(spreadsheetId,sheets)))) {
      res.status(403).json({ error: 'This spreadsheet is not in the allowed list' });
      return;
    }

    const key = spreadsheetId + '|' + [...sheets].sort().join('|');
    const hit = memo.get(key);
    let payload;
    if (hit && Date.now() - hit.at < FRESH_MS) {
      payload = hit.payload;
    } else {
      try {
        payload = await readSheets(spreadsheetId, sheets);
        memo.set(key, { at: Date.now(), payload });
      } catch (err) {
        if (isQuota(err) && hit && Date.now() - hit.at < FALLBACK_MS) payload = hit.payload;
        else throw err;
      }
    }

    // Private: Vercel's shared edge cache keys on the URL alone and would hand
    // this data to someone who is not signed in, so only the signed-in
    // browser keeps a copy. Google is still spared by the memo above.
    res.setHeader('Cache-Control', 'private, max-age=120');
    // One tab asked for: that tab's {headers, rows}. Several: {sheets: {name: …}}.
    res.status(200).json(sheets.length === 1 && !Array.isArray(raw) ? payload[sheets[0]] : { sheets: payload });
  } catch (err) {
    const quota = isQuota(err);
    res.status(quota ? 429 : 500).json({ error: err.message || 'Unknown error', ...(quota ? { code: 'quota' } : {}) });
  }
};
