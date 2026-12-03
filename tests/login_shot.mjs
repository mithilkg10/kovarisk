import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
for (const [w, h, n] of [[1440, 900, 'login_desktop'], [1920, 1080, 'login_wide'], [390, 844, 'login_mobile']]) {
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: w > 500 ? 1.5 : 2 });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:4173/login'); await p.waitForSelector('text=Sign in to the fraud desk'); await p.waitForTimeout(3500);
  await p.screenshot({ path: `/home/claude/shots/${n}.png`, fullPage: n === 'login_mobile' });
  console.log(n, errs, await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth));
  await p.close();
}
await b.close();
