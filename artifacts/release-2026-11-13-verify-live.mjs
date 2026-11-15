import fs from 'node:fs/promises';
import crypto from 'node:crypto';

const root = new URL('../', import.meta.url);
const origin = 'https://edicut.com';
const packagePaths = ['creator', 'creator-plus', 'creator-pro', 'short-form-video-editing', 'single-creator', 'single-feature'].map(slug => `/pricing/${slug}`);
const pages = ['/', '/pricing', ...packagePaths, '/portfolio', '/why-hire-us', '/affiliate-signup', '/sitemap.xml', '/robots.txt'];
const video = '/media/short-form-editing-hero-45s-v8-720p.mp4';
const poster = '/media/short-form-editing-hero-poster-v8-720p.webp';
const results = await Promise.all(pages.map(async path => {
  const response = await fetch(origin + path, { signal: AbortSignal.timeout(30000) });
  const html = await response.text();
  return { path, status: response.status, cacheControl: response.headers.get('cache-control'),
    ...(packagePaths.includes(path) ? { sharedVideo: html.includes(video), sharedPoster: html.includes(poster) } : {}) };
}));
const healthResponse = await fetch(origin + '/health', { signal: AbortSignal.timeout(30000) });
const health = { status: healthResponse.status, body: await healthResponse.json() };
const assets = await Promise.all([video, poster].map(async path => {
  const response = await fetch(origin + path, { signal: AbortSignal.timeout(30000) });
  const data = Buffer.from(await response.arrayBuffer());
  const local = await fs.readFile(new URL('apps/web/public' + path, root));
  const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
  return { path, status: response.status, contentType: response.headers.get('content-type'), bytes: data.length, sha256: sha(data), matchesLocal: sha(data) === sha(local) };
}));
const www = await fetch('https://www.edicut.com/', { redirect: 'manual', signal: AbortSignal.timeout(30000) });
const redirect = { status: www.status, location: www.headers.get('location') };
const passed = results.every(page => page.status === 200 && page.sharedVideo !== false && page.sharedPoster !== false)
  && health.status === 200 && health.body.ok === true
  && assets.every(asset => asset.status === 200 && asset.matchesLocal)
  && [301, 308].includes(redirect.status) && redirect.location === 'https://edicut.com/';
const report = { verifiedAt: new Date().toISOString(), origin, pages: results, health, assets, wwwRedirect: redirect, passed };
await fs.writeFile(new URL('release-2026-11-13-final-verification.json', import.meta.url), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ passed, pageCount: results.length, health, assets, wwwRedirect: redirect }, null, 2));
if (!passed) process.exitCode = 1;
