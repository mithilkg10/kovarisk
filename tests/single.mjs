import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.goto('file:///mnt/user-data/outputs/kovarisk.html'); await p.waitForTimeout(2000);
await p.locator('button:has-text("Eleanor Price")').click(); await p.waitForTimeout(2500);
console.log(await p.locator('h1').first().innerText(), 'errors', errs);
await b.close();
