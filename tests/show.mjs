import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 });
const o = '/mnt/user-data/outputs/shots/';
await p.goto('http://localhost:4173/'); await p.waitForTimeout(2500); await p.screenshot({ path: o+'1_login.png' });
await p.locator('button:has-text("Amara Osei")').click(); await p.waitForTimeout(3500); await p.screenshot({ path: o+'2_analyst_desk.png' });
await p.goto('http://localhost:4173/overview'); await p.waitForTimeout(4500); await p.screenshot({ path: o+'3_overview.png' });
await b.close();
