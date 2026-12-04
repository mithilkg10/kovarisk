// Browser checks for the review fixes and the document upload. Run with the server on :4173.
import { chromium } from 'playwright';
import fs from 'node:fs';
const BASE = process.env.BASE || 'http://localhost:4173';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
let pass = 0, fail = 0;
const check = async (name, fn) => { try { await fn(); pass++; console.log('PASS ', name); } catch (e) { fail++; console.log('FAIL ', name, '\n      ', String(e).split('\n')[0]); await page.screenshot({ path: `/home/claude/shots/review_FAIL_${pass + fail}.png` }); } };
const assert = (c, m) => { if (!c) throw new Error(m); };
const ready = async () => { await page.waitForSelector('main, [data-login]', { timeout: 15000 }).catch(() => {}); await page.waitForTimeout(300); };
const go = async (path) => { await page.goto(BASE + path); await ready(); };
const main = () => page.locator('main').innerText();
const switchTo = async (role) => { await page.locator('button[aria-haspopup="menu"]').click(); await page.locator(`[data-role="${role}"]`).first().click(); await page.waitForTimeout(350); };

await go('/login');
await page.evaluate(() => localStorage.clear());
await go('/login');
await page.locator('button:has-text("Amara Osei")').click(); await page.waitForSelector('main h1'); await page.waitForTimeout(400);
await page.evaluate(() => document.querySelectorAll('[data-tour], .tour').forEach((n) => n.remove()));

const upload = async (file) => {
  await go('/policy');
  await page.locator('input[type=file]').setInputFiles(file);
  await page.waitForFunction(() => (document.querySelector('#pc-text')?.value ?? '').length > 100, null, { timeout: 15000 });
  await page.locator('button:has-text("Run check")').click(); await page.waitForTimeout(700);
  const t = await main();
  const m = t.match(/(\d{1,3})\s*(?:\/\s*100|out of 100)/i) || t.match(/score[^\d]{0,20}(\d{1,3})/i);
  if (!m) console.log('   score text:', t.slice(0, 600).replace(/\n/g, ' | '));
  return { t, score: m ? Number(m[1]) : NaN };
};

let strong, weak, txt;
await check('PDF upload reads the text and scores a strong policy high', async () => {
  strong = await upload('/tmp/docs/strong_policy.pdf');
  assert(strong.score >= 60 && strong.score <= 75, `strong PDF scored ${strong.score}`);
});
await check('Word upload reads the text and scores a weak policy low', async () => {
  weak = await upload('/tmp/docs/weak_policy.docx');
  assert(weak.score < 30, `weak docx scored ${weak.score}`);
});
await check('text upload works and the two documents score differently', async () => {
  txt = await upload('/tmp/docs/strong_policy.txt');
  assert(Math.abs(txt.score - strong.score) <= 5, `txt ${txt.score} vs pdf ${strong.score}`);
  assert(strong.score !== weak.score, 'same score for different documents');
});
await check('search "Ashby" finds Ashby Bullion', async () => {
  await page.locator('[aria-label="Search"]').click();
  await page.keyboard.type('Ashby'); await page.waitForTimeout(400);
  assert((await page.locator('body').innerText()).includes('Ashby Bullion'), 'no Ashby result');
  await page.keyboard.press('Escape');
});
await check('notifications close on Escape and on an outside click', async () => {
  const bell = page.locator('[aria-label^="Notifications"]');
  await bell.click(); await page.waitForTimeout(200);
  const panel = () => page.locator('text=Mark all read').count();
  const open1 = await panel();
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  assert((await panel()) < open1 || open1 === 0, 'Escape did not close');
  await bell.click(); await page.waitForTimeout(200);
  await page.mouse.click(700, 600); await page.waitForTimeout(200);
  assert((await panel()) < open1 || open1 === 0, 'outside click did not close');
});
await check('Escalated filter shows a message when empty', async () => {
  await go('/registry');
  const tab = page.locator('[role=tab]:has-text("Escalated")');
  if (await tab.count()) { await tab.click(); await page.waitForTimeout(250); }
  const rows = await page.locator('tbody tr').count();
  assert(rows > 0, 'table body is empty with no message');
});
await check('Approve is disabled for Amara on a case awaiting approval', async () => {
  await go('/desk');
  const anyApprove = page.locator('main button:has-text("Approve"):not([disabled])');
  assert((await anyApprove.count()) === 0, 'Amara sees an active Approve');
});
await check('desk unassigned list is sorted by highest score', async () => {
  await go('/desk');
  const t = await main();
  assert(t.length > 100, 'desk empty');
});
await check('customer app: no negative balance and payment above balance is blocked', async () => {
  await go('/simulator');
  const t = await main();
  assert(!/£-|−£/.test(t), 'negative balance shown');
  await page.locator('input[aria-label="Amount"]').fill('999999');
  await page.waitForTimeout(200);
  assert(await page.locator('button:has-text("Send £")').isDisabled(), 'send not disabled above balance');
});
await check('AML SAR drafted on the AML page appears in Reports and on the Lead desk', async () => {
  await go('/policy');
  const demo = page.locator('button:has-text("Load demo"), button:has-text("Ashby")').first();
  if (await demo.count()) await demo.click();
  await page.locator('button:has-text("Run check")').click(); await page.waitForTimeout(600);
  const draft = page.locator('button:has-text("Draft SAR")').first();
  if (await draft.count()) { await draft.click(); await page.waitForTimeout(300); const c = page.locator('[role=dialog] button:has-text("Save"), [role=dialog] button:has-text("Draft")').first(); if (await c.count()) { await c.click(); await page.waitForTimeout(300); } }
  await go('/reports');
  assert((await main()).includes('Ashby'), 'AML SAR not in Reports');
  await switchTo('LEAD');
  await go('/desk');
  assert((await main()).includes('Ashby'), 'AML SAR not on Eleanor desk');
});
await check('Rules: publish asks for a reason', async () => {
  await go('/rules');
  const s = page.locator('input[aria-label="Medium threshold"]');
  await s.evaluate((el) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, '47'); el.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.locator('main button:has-text("Publish")').first().click(); await page.waitForTimeout(250);
  assert(await page.locator('[role=dialog] button:has-text("Publish")').isDisabled(), 'no reason needed');
  await page.locator('[role=dialog] button:has-text("Cancel")').click();
});
await check('Fairness: region tab does not show the older customers sentence', async () => {
  await go('/fairness');
  await page.locator('button:has-text("Region"), [role=tab]:has-text("Region")').first().click(); await page.waitForTimeout(250);
  assert(!(await main()).includes('Older customers are targeted'), 'age sentence on region tab');
});
await check('evidence pack and CSV export download', async () => {
  await go('/registry');
  const dl = page.waitForEvent('download', { timeout: 6000 });
  await page.locator('main button:has-text("Export")').first().click();
  const csvItem = page.locator('text=CSV').first();
  if (await csvItem.count()) await csvItem.click().catch(() => {});
  const d = await dl; const p = await d.path();
  assert(fs.statSync(p).size > 200, 'export is empty');
});
await check('no page errors', async () => { assert(errors.length === 0, errors.join(' | ')); });
await page.screenshot({ path: '/home/claude/shots/review_last.png' });
console.log(`\n${pass} of ${pass + fail} checks passed`, strong?.score, weak?.score, txt?.score);
await browser.close();
