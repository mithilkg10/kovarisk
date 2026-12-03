import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => console.log('pageerror', e.message));
await page.goto('http://localhost:4173/login'); await page.locator('button:has-text("Senior Analyst")').click();
await page.goto('http://localhost:4173/network'); await page.waitForTimeout(600);
await page.screenshot({ path: '/home/claude/shots/06_network.png', fullPage: true });
await browser.close();
