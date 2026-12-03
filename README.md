# KovaRisk

Stop the scam, not the customer.

KovaRisk is a financial crime triage and AML compliance platform for bank fraud and financial crime teams, built by KovaRisk Global (Team Hexura) for NatWest challenge 10. It brings payments, app sessions, device and SIM events, payee changes and contact centre notes onto one screen. It scores every outbound payment with rules an investigator can read, and it only interrupts the customer when the evidence says so. Every decision stays with a person.

Built as an answer to NatWest Venture Banking Challenge 10: *Fighting Financial Crime Without Disrupting Customers*.

> Research prototype on synthetic data. Larkfield Bank and every customer are fictional. The engine runs in the browser and nothing leaves the visitor's tab.

## Two minute demo

1. Open the site and sign in as Amara Osei, the investigator. No password.
2. Press Pick up next case. The Reasons tab lists each rule that fired, its weight, its share of the score and the evidence behind it.
3. Escalate the case, log out and sign in as Dev Raman. The case is waiting on his desk with a notification.
4. Open the Customer app, choose "Bank" calls about fraud and send. The payment is held and a new case appears.
5. Sign in as Eleanor Price, open the Rules studio, move the threshold and watch fraud caught against genuine customers disturbed.
6. Open the Audit log, verify the hash chain, then press Try to tamper.

## What it does

| Area | Detail |
| --- | --- |
| Detection engine | 35 weighted rules (payment, payee, session, behaviour, contact centre, network, trust) over 45 point in time features. Score 0 to 100 on a saturating curve, banded low, medium, high. |
| Explainability | Every alert stores the fired rules, their weights, their share of the score and the raw evidence. The score formula is shown on screen. |
| Routing | Medium band: the customer sees one in app scam question and a human reviews. High band: the payment is held. Above £10,000: four eyes approval. |
| Three desks | Investigator, Senior Analyst and Financial Crime Lead each get their own desk, colour and notifications. Escalations, approval requests, returns and SAR sign off move between them. |
| Case registry | Every case is filed with its full history, rebuilt from the audit chain, with a chain of custody and a JSON export. |
| Case workspace | Unified timeline across all source systems, money flow network, customer baseline, similar closed cases, decision panel, copilot drafts, notes. |
| Mule network | Accounts receiving from several unrelated customers and forwarding fast, laid out as clusters. Restricted accounts have further payments stopped automatically. |
| Customer app | A mock banking app. Payments are scored with the customer's real 90 day history; the customer's answer to the scam question scores the payment again. |
| Scenario lab | Six patterns (safe account, account takeover, mule, investment scam, invoice redirection, genuine house deposit) played event by event into the live bank. |
| Rules studio | Edit weights, switches and thresholds as a draft, see recall, value caught, precision, friction and alerts per day before publishing. Publishing scores open alerts again and is logged. |
| Fairness | Interruption rate by age band, region and tenure with a 1.25x warning. Protected traits are never used as inputs. Confusion matrix and model card. |
| Audit | Append only, SHA256 hash chained. Verify the chain, export it, or tamper with a copy to see detection. |
| Privacy | Personal data masked by default; revealing it needs a reason, is audited and hides again after 60 seconds. |
| Reports | Daily operations summary, SAR register, printable case pack. |

## Architecture

```
DataSource adapter  ->  Feature store  ->  Rules and scoring  ->  Platform  ->  Interface
(synthetic or API)      (point in time)    (pure functions)       (cases,       (selectors only)
                                                                   audit, RBAC)
```

* Engine (`src/engine`): types, seeded synthetic bank, feature store, rules, scoring, metrics, copilot templates, SHA256. No React, no DOM.
* Platform (`src/app/platform.ts`): alerts, cases, decisions, watchlist, four eyes, roles and the audit chain. Every change is an action, so a session replays exactly after a refresh. Role checks live here, not in the buttons.
* Selectors (`src/app/selectors.ts`): every number on screen is derived here from platform state.
* Interface (`src/app/pages`): React 19 and Tailwind 4.

### Plugging into a real bank

```ts
interface DataSource { name: string; load(): BankSnapshot | Promise<BankSnapshot> }

const snapshot = await new JsonDataSource('/api/snapshot').load();
const engine = createEngine(snapshot, publishedConfig);
engine.ingest({ transactions: [tx], sessions: [session] });
const { features, result } = engine.evaluate(tx, watchlist);
if (result.band === 'high') holdPayment(tx);
```

Ground truth labels live in a separate map read only by the measurement code, so the scores cannot leak the answer.

## Measured on the synthetic bank (rule set v1, 30 days)

* Every account takeover payment is held.
* About 88% of fraud payments and 97% of fraud value are flagged.
* Between 1% and 2% of genuine payments see a scam check; large genuine purchases are never held.
* Slow romance and investment scams are caught late: the first small payment usually scores low.

Figures are recomputed live on the Fairness and Rules pages.

## Tests

```
npm test               # 91 unit, integration and fuzz tests
npm run test:e2e       # 102 browser checks across all three accounts
npm run test:artifact  # the hash routed build and the single file build
```

The unit tests cover the synthetic data, all 35 rules and the scoring maths, metrics, the audit chain, every action under every role, each case path from pick up to SAR, the customer app, the six lab scenarios, two hours of live traffic and exact replay after a refresh. The fuzz tests fire 3,000 random actions, valid and invalid, and check the data still holds together after every batch.

The browser suite opens every page as every account, works real cases from start to finish, hands work between accounts, checks downloads, reloads, resets and phone layouts, and fails on any console error.

## Run and deploy

```
npm install
npm run build
```

The built site is in `dist/` and is committed, so Vercel serves it as it is. `vercel.json` at the root sets the output folder, clean URLs and the security headers: a Content Security Policy with a hash for the one inline script, HSTS, frame denial, nosniff, a strict referrer policy and a permissions policy.

## Limits

* Synthetic data; weights would need recalibration on real data.
* The demo engine runs in the browser; production would sit behind the payment API with a persistent store.
* The copilot uses templates built from case evidence, not a language model, so it cannot invent facts.

## Author

Mithil K Gowda, MSc Cyber Security Engineering, University of Warwick (WMG).


## AML compliance

The AML compliance page checks a business customer's AML policy against 15 obligations in the Money Laundering Regulations 2017 and the Proceeds of Crime Act 2002. Every Met or Partial result quotes the exact sentence from the policy. It compares the activity the customer declared with what the account shows and, when money laundering shows up, lists which rules were missed and the fix for each. A Senior Analyst or the Financial Crime Lead signs off each result, and every action goes into the hash chained audit log.

## Rights

© 2026 KovaRisk Global. All rights reserved.
