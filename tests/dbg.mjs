import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => console.log('pageerror:', e.message, e.stack?.split('\n').slice(0,3).join(' | ')));
page.on('console', (m) => { if (m.type() === 'error') console.log('console:', m.text().slice(0, 400)); });
await page.goto('http://localhost:4173/login'); await page.waitForSelector('text=See it working');
await page.locator('button:has-text("Senior Analyst")').click(); await page.waitForTimeout(2500);
console.log('url', page.url()); console.log((await page.locator('body').innerText()).slice(0, 500));
await browser.close();
