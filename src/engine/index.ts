/**
 * KovaRisk engine public API.
 *
 * Plugging KovaRisk into a real bank:
 *   1. Implement DataSource.load() to map your tables into BankSnapshot.
 *   2. Create the engine with createEngine(snapshot, config).
 *   3. For each new record call engine.ingest({...}); for each outbound push
 *      payment call engine.evaluate(tx, watchlist) before releasing it.
 * The UI only ever talks to this API, so swapping the synthetic source for a
 * real one changes the numbers, not the code.
 */
import { FeatureStore, type Features } from './features';
import { score, type EngineConfig, type ScoreResult } from './scoring';
import type { BankSnapshot, Transaction } from './types';

export interface DataSource {
  readonly name: string;
  load(): BankSnapshot | Promise<BankSnapshot>;
}

/** Example adapter: a JSON export with the BankSnapshot shape served from your API. */
export class JsonDataSource implements DataSource {
  readonly name = 'JSON export';
  constructor(private url: string) {}
  async load(): Promise<BankSnapshot> {
    const res = await fetch(this.url, { credentials: 'include' });
    if (!res.ok) throw new Error(`DataSource ${this.url} returned ${res.status}`);
    return (await res.json()) as BankSnapshot;
  }
}

export interface Evaluation {
  features: Features;
  result: ScoreResult;
}

export interface KovaEngine {
  readonly store: FeatureStore;
  config: EngineConfig;
  ingest(part: Partial<BankSnapshot>): void;
  evaluate(tx: Transaction, watchlist: ReadonlySet<string>): Evaluation;
  rescore(features: Features, config?: EngineConfig): ScoreResult;
}

export function createEngine(snapshot: BankSnapshot, config: EngineConfig): KovaEngine {
  const store = new FeatureStore(snapshot);
  return {
    store,
    config,
    ingest(part) {
      store.ingest(part);
    },
    evaluate(tx, watchlist) {
      const features = store.compute(tx, watchlist);
      return { features, result: score(features, this.config) };
    },
    rescore(features, cfg) {
      return score(features, cfg ?? this.config);
    },
  };
}

export * from './types';
export * from './scoring';
export * from './rules';
export * from './metrics';
export type { Features } from './features';
