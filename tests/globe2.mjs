import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
await page.goto('http://localhost:4174/index.html'); await page.locator('button:has-text("Eleanor Price")').click();
await page.waitForSelector('text=Financial Crime Lead desk'); await page.goto('http://localhost:4174/index.html#overview'); await page.waitForTimeout(4200);
await page.screenshot({ path: '/home/claude/shots/g3.png', clip: { x: 850, y: 60, width: 590, height: 420 } });
await page.screenshot({ path: '/home/claude/shots/g4.png' });
await browser.close();
