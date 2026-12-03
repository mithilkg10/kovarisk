/**
 * Scoring: fired rule weights summed into a raw score, then mapped onto 0 to 100
 * with a saturating curve, banded, and classified into a typology.
 * Pure functions of (Features, EngineConfig): rescoring with a new config is exact.
 */
import type { Features } from './features';
import { RULES } from './rules';
import type { Typology } from './types';

export type Band = 'low' | 'medium' | 'high';

export interface EngineConfig {
  version: number;
  publishedAt: number;
  publishedBy: string;
  weights: Record<string, number>;
  enabled: Record<string, boolean>;
  mediumAt: number;
  highAt: number;
  fourEyesAmount: number;
  /** Curve constant: raw points that take the score to 63. */
  curve: number;
}

export function defaultConfig(): EngineConfig {
  return {
    version: 1,
    publishedAt: 0,
    publishedBy: 'System',
    weights: Object.fromEntries(RULES.map((r) => [r.id, r.weight])),
    enabled: Object.fromEntries(RULES.map((r) => [r.id, true])),
    mediumAt: 40,
    highAt: 75,
    fourEyesAmount: 10000,
    curve: 42,
  };
}

export interface Contribution {
  id: string;
  weight: number;
  /** Share of the final score this rule accounts for, in score points. */
  points: number;
  reason: string;
}

export interface ScoreResult {
  score: number;
  raw: number;
  band: Band;
  fired: Contribution[];
  trust: Contribution[];
  typology: Typology;
}

export const toScore = (raw: number, curve: number) => (raw <= 0 ? 0 : Math.round(100 * (1 - Math.exp(-raw / curve))));

export function bandOf(score: number, cfg: Pick<EngineConfig, 'mediumAt' | 'highAt'>): Band {
  return score >= cfg.highAt ? 'high' : score >= cfg.mediumAt ? 'medium' : 'low';
}

export function classify(ids: Set<string>): Typology {
  if (ids.has('N01') || ids.has('N02')) return 'mule';
  if (ids.has('S03') || (ids.has('S01') && ids.has('S02')) || (ids.has('S01') && ids.has('S07') && ids.has('P06'))) return 'account_takeover';
  if (ids.has('Y06')) return 'invoice_redirection';
  if (ids.has('S04') || ids.has('C01') || (ids.has('S05') && (ids.has('P07') || ids.has('S06') || ids.has('Y01')))) return 'impersonation';
  if (ids.has('C02') || ids.has('B03')) return 'romance_investment';
  return 'unusual_payment';
}

export function score(f: Features, cfg: EngineConfig): ScoreResult {
  const fired: Contribution[] = [];
  const trust: Contribution[] = [];
  let pos = 0;
  let raw = 0;
  for (const r of RULES) {
    if (!cfg.enabled[r.id]) continue;
    if (!r.test(f)) continue;
    const w = cfg.weights[r.id] ?? r.weight;
    raw += w;
    const c: Contribution = { id: r.id, weight: w, points: 0, reason: r.reason(f) };
    if (w >= 0) { pos += w; fired.push(c); } else trust.push(c);
  }
  const s = toScore(raw, cfg.curve);
  for (const c of fired) c.points = pos > 0 ? Math.round((c.weight / pos) * s * 10) / 10 : 0;
  fired.sort((a, b) => b.weight - a.weight);
  return { score: s, raw, band: bandOf(s, cfg), fired, trust, typology: classify(new Set(fired.map((x) => x.id))) };
}
