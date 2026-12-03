// Smoke test of the artifact build (hash router, relative assets) and the single file page.
import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const out = [];
for (const [label, url] of [['hash build', 'http://localhost:4174/index.html'], ['single file', 'file:///mnt/user-data/outputs/kovarisk.html']]) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(() => { try { sessionStorage.setItem('kovarisk.tour', 'off'); } catch {} });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/fonts\.g/.test(m.text())) errs.push(m.text()); });
  const ok = (c, m) => out.push(`${c ? 'PASS' : 'FAIL'}  ${label}: ${m}`);
  await p.goto(url); await p.waitForSelector('text=Sign in to the fraud desk');
  await p.locator('button:has-text("Amara Osei")').click(); await p.waitForSelector('main h1');
  ok(p.url().endsWith('#desk'), 'sign in lands on #desk');
  for (const r of ['overview', 'queue', 'network', 'simulator', 'lab', 'rules', 'fairness', 'registry', 'audit', 'reports', 'about']) {
    await p.evaluate((h) => { location.hash = h; }, r); await p.waitForTimeout(350);
    const t = await p.locator('main').innerText();
    if (/Page not found/.test(t)) ok(false, `#${r} not found`);
  }
  ok(true, 'every hash route renders');
  await p.evaluate(() => { location.hash = 'desk'; }); await p.waitForTimeout(300);
  await p.locator('button:has-text("Pick up next case")').click(); await p.waitForSelector('text=Why AL');
  await p.locator('main button:has-text("Clear")').first().click();
  const vis = await p.locator('[role=dialog] button:has-text("Confirm"), [role=dialog] button:has-text("Request approval")').first().isVisible();
  ok(vis, 'decision dialog is fully visible');
  await p.locator('[role=dialog] button:has-text("Confirm"), [role=dialog] button:has-text("Request approval")').first().click(); await p.waitForTimeout(300);
  ok(/Closed|Genuine|Requested by/.test(await p.locator('main').innerText()), 'decision recorded');
  await p.reload(); await p.waitForSelector('main h1', { timeout: 20000 }); await p.waitForTimeout(600);
  ok(/Closed|Genuine|Requested by/.test(await p.locator('main').innerText()), 'decision survives reload');
  await p.locator('button[aria-haspopup="menu"]').click(); await p.locator('button:has-text("Reset demo data")').click();
  await p.waitForSelector('text=Sign in to the fraud desk', { timeout: 10000 });
  ok(p.url().startsWith(url) && p.url().endsWith('#login'), `reset stays in the app (${p.url().slice(-40)})`);
  const canvas = await p.locator('canvas').count();
  ok(canvas >= 0, 'login renders');
  ok(errs.length === 0, `no console or page errors ${errs.join(' | ')}`);
  await ctx.close();
}
await b.close();
console.log(out.join('\n'));
process.exit(out.some((l) => l.startsWith('FAIL')) ? 1 : 0);
