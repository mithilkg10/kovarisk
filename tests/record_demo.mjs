// Records the 90 second KovaRisk demo (Challenge 10: AML compliance) to /home/claude/video/raw.
import { chromium } from 'playwright';
const BASE = process.env.BASE || 'http://localhost:4173';
const W = 1440, H = 900;
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, recordVideo: { dir: '/home/claude/video/raw', size: { width: W, height: H } } });
const page = await ctx.newPage();
const wait = (ms) => page.waitForTimeout(ms);
const t0 = Date.now();
const marks = [];

const caption = async (title, sub = '') => {
  marks.push([((Date.now() - t0) / 1000).toFixed(1), title]);
  await page.evaluate(([t, s]) => {
    let el = document.getElementById('demo-cap');
    if (!el) {
      el = document.createElement('div'); el.id = 'demo-cap';
      el.style.cssText = 'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:99999;max-width:980px;padding:14px 22px;border-radius:14px;background:rgba(6,20,16,.92);border:1px solid rgba(52,211,153,.45);box-shadow:0 12px 40px rgba(0,0,0,.45);font-family:Inter,system-ui,sans-serif;color:#ecfdf5;text-align:center;pointer-events:none;transition:opacity .25s';
      document.body.appendChild(el);
    }
    el.innerHTML = `<div style="font-size:21px;font-weight:650;letter-spacing:-.01em">${t}</div>` + (s ? `<div style="margin-top:4px;font-size:15px;color:#a7f3d0">${s}</div>` : '');
  }, [title, sub]);
};
const nav = async (label) => { const a = page.locator(`a.navlink:visible:has-text("${label}")`).first(); await a.scrollIntoViewIfNeeded(); await a.click(); await wait(700); };
const scrollBy = async (dy, steps = 12, pause = 45) => { for (let i = 0; i < steps; i++) { await page.mouse.wheel(0, dy / steps); await wait(pause); } };
const top = async () => { await page.evaluate(() => { window.scrollTo(0, 0); document.querySelector('main')?.scrollTo?.(0, 0); }); await wait(200); };
const switchTo = async (role) => { await page.locator('button[aria-haspopup="menu"]').click(); await wait(300); await page.locator(`[data-role="${role}"]`).first().click(); await wait(600); };

// 0. Sign in
await page.goto(BASE + '/login');
await page.evaluate(() => localStorage.clear());
await page.goto(BASE + '/login'); await wait(900);
await caption('KovaRisk: AML compliance for business customers', 'NatWest Challenge 10 · synthetic data, fictional bank');
await wait(3500);
await page.locator('button:has-text("Amara Osei")').click(); await wait(900);
if (await page.locator('[aria-label="Close tour"]').count()) { await page.locator('[aria-label="Close tour"]').click(); await wait(300); }
await caption('Amara, fraud investigator, opens AML compliance');
await nav('AML compliance'); await wait(800);

// 1. Run the check on Ashby Bullion
await caption('Load a business customer: Ashby Bullion Ltd, a gold dealer', 'Its own AML policy is read sentence by sentence');
await page.locator('button:has-text("Load demo customer")').click(); await wait(1600);
await page.locator('button:has-text("Run check")').click(); await wait(1200);
await caption('Score 66 of 100, amber: 15 legal obligations checked', 'Every result quotes the exact sentence it relies on');
await wait(4200);
await scrollBy(700, 16, 70); await wait(1800);
await caption('Gaps are specific: what is missing, and the regulation behind it', 'Vague or negated sentences do not count');
await scrollBy(700, 16, 70); await wait(3200);

// 2. Incident review
const inc = page.locator('text=AML incident review').first();
if (await inc.count()) { await inc.scrollIntoViewIfNeeded(); await page.mouse.wheel(0, -120); await wait(600); }
await caption('Declared activity versus what the account really did', 'Cash beyond the declared profile, and which controls were missed');
await wait(4500);
await scrollBy(450, 10, 60); await wait(2200);
await caption('Each missed rule comes with the fix');
await wait(2600);
const draft = page.locator('button:has-text("Draft SAR")').first();
if (await draft.count()) {
  await draft.scrollIntoViewIfNeeded(); await wait(400);
  await caption('One click drafts a Suspicious Activity Report', 'Built from the evidence; names masked until a reason is logged');
  await draft.click(); await wait(2200);
  const dlg = page.locator('[role=dialog]');
  if (await dlg.count()) { await wait(2500); await page.keyboard.press('Escape'); await wait(500); }
}
await wait(1200);

// 3. Real engine: a weak Word policy
await top();
await caption('Any customer policy works: PDF, Word or text', 'A weak two line policy uploaded as Word');
await page.locator('input[type=file]').setInputFiles('/tmp/docs/weak_policy.docx'); await wait(1800);
await page.locator('button:has-text("Run check")').click(); await wait(1200);
await caption('It scores low, with every gap listed', 'Same document, same result: no AI guesswork in the score');
await wait(4500);

// 4. Nominated officer signs off
await switchTo('LEAD');
await nav('My desk'); await wait(600);
await caption('Eleanor, the nominated officer, sees the SAR on her desk');
await wait(2500);
const appr = page.locator('main button:has-text("Approve")').first();
if (await appr.count()) { await appr.scrollIntoViewIfNeeded(); await wait(800); await appr.click(); await wait(1200); }
await caption('Approved with four eyes: the investigator cannot approve their own SAR');
await wait(2800);

// 5. Reports and audit
await nav('Reports and SARs'); await wait(700);
await caption('Every SAR in one register, ready for the NCA');
await scrollBy(500, 10, 60); await wait(3500);
await nav('Audit log'); await wait(700);
await page.locator('button:has-text("Verify chain")').click(); await wait(900);
await caption('Every action is in a hash chained audit log', 'Verify proves nothing was changed afterwards');
await wait(4500);

// 6. Rules governance
await nav('Rules studio'); await wait(700);
await caption('Rule changes need a reason and can be rolled back', 'Fairness is measured on every group before publishing');
await wait(4000);
await nav('Fairness and quality'); await wait(700);
await wait(3200);

// End card
await page.evaluate(() => {
  const d = document.createElement('div');
  d.style.cssText = 'position:fixed;inset:0;z-index:100000;display:grid;place-items:center;background:radial-gradient(circle at 50% 40%,#0b3b2e,#04110d 70%);font-family:Inter,system-ui,sans-serif;color:#ecfdf5;text-align:center';
  d.innerHTML = '<div><div style="font-size:64px;font-weight:750;letter-spacing:-.02em">Kova<span style="color:#34d399">Risk</span></div><div style="margin-top:14px;font-size:24px;color:#a7f3d0">Find the gaps before the regulator does</div><div style="margin-top:30px;font-size:18px;color:#d1fae5">kovarisk.vercel.app · Team Hexura · KovaRisk Global</div></div>';
  document.body.appendChild(d);
  document.getElementById('demo-cap')?.remove();
});
await wait(4500);
console.log(JSON.stringify(marks));
console.log('seconds', ((Date.now() - t0) / 1000).toFixed(1));
await ctx.close(); await browser.close();
