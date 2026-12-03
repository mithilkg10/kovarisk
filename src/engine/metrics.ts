/**
 * Measurement. Scores are recomputed from stored point in time features with a
 * given config, then compared with ground truth. Everything on the Rules,
 * Fairness and Overview pages comes from these functions.
 */
import type { Features } from './features';
import { RULES } from './rules';
import { score, type EngineConfig } from './scoring';
import type { AgeBand, Customer, TruthLabel } from './types';
import { AGE_BANDS } from './types';

export interface ScoredRecord {
  txId: string;
  ts: number;
  features: Features;
  truth?: TruthLabel;
}

export interface Confusion {
  tp: number; fp: number; fn: number; tn: number;
  recall: number; precision: number; fpr: number;
  /** Genuine payments interrupted per 10,000 genuine payments. */
  disturbedPer10k: number;
  fraudValue: number; caughtValue: number; valueRecall: number;
}

const ratio = (a: number, b: number) => (b > 0 ? a / b : 0);

export function confusionAt(records: ScoredRecord[], cfg: EngineConfig, threshold = cfg.mediumAt, scores?: Map<string, number>): Confusion {
  let tp = 0, fp = 0, fn = 0, tn = 0, fraudValue = 0, caughtValue = 0;
  for (const r of records) {
    const s = scores?.get(r.txId) ?? score(r.features, cfg).score;
    const flagged = s >= threshold;
    const fraud = !!r.truth?.fraud;
    if (fraud) {
      fraudValue += r.features.amount;
      if (flagged) { tp++; caughtValue += r.features.amount; } else fn++;
    } else if (flagged) fp++; else tn++;
  }
  return {
    tp, fp, fn, tn,
    recall: ratio(tp, tp + fn), precision: ratio(tp, tp + fp), fpr: ratio(fp, fp + tn),
    disturbedPer10k: ratio(fp, fp + tn) * 10000,
    fraudValue, caughtValue, valueRecall: ratio(caughtValue, fraudValue),
  };
}

export function scoreAll(records: ScoredRecord[], cfg: EngineConfig): Map<string, number> {
  const m = new Map<string, number>();
  for (const r of records) m.set(r.txId, score(r.features, cfg).score);
  return m;
}

export interface CurvePoint { t: number; recall: number; fpr: number; precision: number; disturbedPer10k: number; valueRecall: number }

export function thresholdCurve(records: ScoredRecord[], cfg: EngineConfig): CurvePoint[] {
  const scores = scoreAll(records, cfg);
  const out: CurvePoint[] = [];
  for (let t = 5; t <= 95; t += 5) {
    const c = confusionAt(records, cfg, t, scores);
    out.push({ t, recall: c.recall, fpr: c.fpr, precision: c.precision, disturbedPer10k: c.disturbedPer10k, valueRecall: c.valueRecall });
  }
  return out;
}

export interface RuleStat {
  id: string; fires: number; fraudFires: number; precision: number; lift: number; recallContribution: number;
}

export function ruleStats(records: ScoredRecord[], cfg: EngineConfig): RuleStat[] {
  const base = ratio(records.filter((r) => r.truth?.fraud).length, records.length);
  const totalFraud = records.filter((r) => r.truth?.fraud).length;
  return RULES.map((rule) => {
    let fires = 0, fraudFires = 0;
    for (const r of records) {
      if (!rule.test(r.features)) continue;
      fires++;
      if (r.truth?.fraud) fraudFires++;
    }
    const precision = ratio(fraudFires, fires);
    return { id: rule.id, fires, fraudFires, precision, lift: base > 0 ? precision / base : 0, recallContribution: ratio(fraudFires, totalFraud) };
  });
}

export interface GroupRow {
  group: string; genuine: number; flaggedGenuine: number; fpr: number; ratioToOverall: number;
  fraud: number; caught: number; recall: number; warn: boolean;
}

export type FairnessDimension = 'ageBand' | 'region' | 'tenure';

const tenureBand = (m: number) => (m < 12 ? 'Under 1 year' : m < 60 ? '1 to 5 years' : m < 120 ? '5 to 10 years' : 'Over 10 years');
export const TENURE_BANDS = ['Under 1 year', '1 to 5 years', '5 to 10 years', 'Over 10 years'];

export function fairness(records: ScoredRecord[], cfg: EngineConfig, customers: Map<string, Customer>, dim: FairnessDimension, scores?: Map<string, number>): { overallFpr: number; rows: GroupRow[] } {
  const sc = scores ?? scoreAll(records, cfg);
  const groups = new Map<string, GroupRow>();
  let g = 0, fg = 0;
  for (const r of records) {
    const c = customers.get(r.features.customerId);
    if (!c) continue;
    const key = dim === 'ageBand' ? c.ageBand : dim === 'region' ? c.region : tenureBand(r.features.tenureMonths);
    const row = groups.get(key) ?? { group: key, genuine: 0, flaggedGenuine: 0, fpr: 0, ratioToOverall: 0, fraud: 0, caught: 0, recall: 0, warn: false };
    const flagged = (sc.get(r.txId) ?? 0) >= cfg.mediumAt;
    if (r.truth?.fraud) { row.fraud++; if (flagged) row.caught++; } else { row.genuine++; g++; if (flagged) { row.flaggedGenuine++; fg++; } }
    groups.set(key, row);
  }
  const overallFpr = ratio(fg, g);
  const order = dim === 'ageBand' ? [...AGE_BANDS] as string[] : dim === 'tenure' ? TENURE_BANDS : [...groups.keys()].sort();
  const rows = order.filter((k) => groups.has(k)).map((k) => {
    const row = groups.get(k)!;
    row.fpr = ratio(row.flaggedGenuine, row.genuine);
    row.recall = ratio(row.caught, row.fraud);
    row.ratioToOverall = overallFpr > 0 ? row.fpr / overallFpr : 0;
    row.warn = row.genuine >= 40 && row.ratioToOverall > 1.25 && row.flaggedGenuine >= 3;
    return row;
  });
  return { overallFpr, rows };
}

export const AGE_ORDER: readonly AgeBand[] = AGE_BANDS;
