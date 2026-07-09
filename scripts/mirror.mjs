// Static mirror of amritpalace.com (Webflow published site)
// Fetches all pages, downloads every referenced asset, rewrites URLs to local paths.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const ROOT = new URL('../', import.meta.url).pathname;
const ORIGIN = 'https://amritpalace.com';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

const PAGES = ['', 'about', 'menu', 'catering', 'contact', 'gift-cards', 'store',
  'privacy-policy', 'terms-and-conditions', 'cookie-policy'];

// remote URL -> local relative path (from site root)
const assetMap = new Map();
const downloadQueue = new Map(); // localPath -> remoteUrl

function sanitize(name) {
  return decodeURIComponent(name).replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/-+/g, '-');
}

function localPathFor(remoteUrl) {
  if (assetMap.has(remoteUrl)) return assetMap.get(remoteUrl);
  const u = new URL(remoteUrl);
  let base = sanitize(u.pathname.split('/').pop() || 'index');
  // unpkg.com/split-type has no filename
  if (!base.includes('.')) base += '.js';
  let sub = 'misc';
  if (/\.(css)$/i.test(base)) sub = 'css';
  else if (/\.(js|txt)$/i.test(base)) sub = 'js';
  else if (/\.(woff2?|ttf|otf|eot)$/i.test(base)) sub = 'fonts';
  else if (/\.(mp4|webm)$/i.test(base)) sub = 'video';
  else if (/\.(avif|webp|png|jpe?g|gif|svg|ico)$/i.test(base)) sub = 'images';
  let local = `assets/${sub}/${base}`;
  // collision check
  const taken = new Set(assetMap.values());
  if (taken.has(local)) {
    const h = Buffer.from(remoteUrl).toString('base64url').slice(-6);
    local = `assets/${sub}/${h}-${base}`;
  }
  assetMap.set(remoteUrl, local);
  downloadQueue.set(local, remoteUrl);
  return local;
}

const EXTERNAL_HOSTS = /^https:\/\/(cdn\.prod\.website-files\.com|d3e54v103j8qbb\.cloudfront\.net|cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com|ajax\.googleapis\.com|fonts\.gstatic\.com)\//;

async function fetchText(url) {
  const r = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.text();
}

function rewriteHtml(html) {
  // 1. Google Fonts css2 via WebFont loader stays (handled separately below)
  // 2. Rewrite every external asset URL (also %2F-encoded ones) in src/href/srcset/content
  html = html.replace(/https:\/\/(?:cdn\.prod\.website-files\.com|d3e54v103j8qbb\.cloudfront\.net|cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com|ajax\.googleapis\.com)[^"'\s)>,]*/g,
    (m) => '/' + localPathFor(m));
  // 3. Drop <base> tag so relative/absolute paths resolve locally
  html = html.replace(/<base href="[^"]*"\/?>/, '');
  // 4. Remove SRI integrity attrs (content unchanged, but path changed; keep safe)
  html = html.replace(/\s+integrity="[^"]*"/g, '').replace(/\s+crossorigin="anonymous"/g, '');
  // 5. Internal absolute links to own domain -> relative
  html = html.replace(/https:\/\/amritpalace\.com\//g, '/');
  return html;
}

function rewriteCss(css, cssRemoteUrl) {
  return css.replace(/url\((['"]?)([^)'"]+)\1\)/g, (m, q, u) => {
    if (u.startsWith('data:') || u.startsWith('#')) return m;
    const abs = new URL(u, cssRemoteUrl).href;
    if (!EXTERNAL_HOSTS.test(abs)) return m;
    return `url(/${localPathFor(abs)})`;
  });
}

async function downloadAll() {
  const entries = [...downloadQueue.entries()];
  downloadQueue.clear();
  let done = 0;
  const CONC = 6;
  async function worker(list) {
    for (const [local, remote] of list) {
      const fp = join(ROOT, local);
      await mkdir(dirname(fp), { recursive: true });
      try {
        const r = await fetch(remote, { headers: { 'User-Agent': UA } });
        if (!r.ok) { console.error('FAIL', r.status, remote); continue; }
        let buf = Buffer.from(await r.arrayBuffer());
        if (/\.css$/i.test(local)) {
          const css = rewriteCss(buf.toString('utf8'), remote);
          buf = Buffer.from(css, 'utf8');
        }
        await writeFile(fp, buf);
        done++;
      } catch (e) { console.error('ERR', remote, e.message); }
    }
  }
  const chunks = Array.from({ length: CONC }, (_, i) => entries.filter((_, j) => j % CONC === i));
  await Promise.all(chunks.map(worker));
  console.log(`downloaded ${done}/${entries.length}`);
}

// ---- Google Fonts: fetch css2 for families used, localize woff2 ----
async function localizeGoogleFonts(families) {
  if (!families.length) return '';
  const fam = families.map(f => {
    const [name, weights] = f.split(':');
    return 'family=' + encodeURIComponent(name).replace(/%20/g, '+') + (weights ? `:wght@${weights.split(',').join(';')}` : '');
  }).join('&');
  const cssUrl = `https://fonts.googleapis.com/css2?${fam}&display=swap`;
  let css = await fetchText(cssUrl);
  css = css.replace(/https:\/\/fonts\.gstatic\.com[^)'"\s]*/g, (m) => '/' + localPathFor(m));
  const fp = join(ROOT, 'assets/css/google-fonts.css');
  await mkdir(dirname(fp), { recursive: true });
  await writeFile(fp, css);
  return '/assets/css/google-fonts.css';
}

async function main() {
  await mkdir(join(ROOT, 'assets'), { recursive: true });
  const htmlByPage = {};
  const familySet = new Set();

  for (const p of PAGES) {
    const url = p ? `${ORIGIN}/${p}` : ORIGIN;
    let html = await fetchText(url);
    // capture WebFont families before rewriting
    const wf = html.match(/WebFont\.load\(\s*{\s*google:\s*{\s*families:\s*\[([^\]]*)\]/);
    if (wf) for (const f of wf[1].match(/"([^"]+)"/g) || []) familySet.add(f.slice(1, -1));
    htmlByPage[p || 'index'] = html;
    console.log('fetched', url, html.length);
  }

  // localize google fonts and swap the WebFont loader for a plain stylesheet
  const gfCss = await localizeGoogleFonts([...familySet]);

  for (const [name, raw] of Object.entries(htmlByPage)) {
    let html = rewriteHtml(raw);
    if (gfCss) {
      // replace webfont.js loader script + config with local stylesheet link
      html = html.replace(/<script[^>]*webfont\.js[^>]*><\/script>/, '');
      html = html.replace(/<script[^>]*>\s*WebFont\.load\([\s\S]*?\);?\s*<\/script>/, `<link rel="stylesheet" href="${gfCss}"/>`);
    }
    await writeFile(join(ROOT, `${name}.html`), html);
    console.log('wrote', `${name}.html`);
  }

  await downloadAll();
  // CSS rewriting may have queued new assets (fonts/images inside css)
  while (downloadQueue.size) await downloadAll();

  console.log('total assets:', assetMap.size);
}

main().catch(e => { console.error(e); process.exit(1); });
