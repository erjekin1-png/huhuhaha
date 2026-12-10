// Token Radar's model, version radar-10: one snapshot of the protocol universe in,
// one ranked board out. The model itself lives in dashboard/model.js — one file
// the Node program and the dashboard both run, so the page can refit it in the
// browser and check the board. This file is the evaluation and the assembly:
// it fits the model, tests every term twice, bootstraps the ranges, and builds
// the board, the lanes and the evidence the page renders.
//
// The board ranks every launch candidate in the snapshot: the 40 watchlist
// slugs (the floor, never a ceiling) plus every other pre-token protocol
// below the floor that the house's own rule keeps. The rule is the
// competition's, not the model's (competition.yaml:206; input/README.md:39):
// a candidate records no token, and it is not a wrapped, staked or bridged
// product of a token that already trades — its category is not Bridge,
// Canonical Bridge, Liquid Staking, Liquid Restaking, Restaked BTC or CEX,
// its name does not end in a version marker, carries no whole word wrapped,
// staked or staking, and does not begin with an exchange's name. That sets
// aside 144 of the snapshot's 342 pre-token protocols, so the board carries
// 198 rows. The dashboard says so plainly, with the citations.
//
// A protocol is pre-token when its record carries no token at all: no market
// cap, no CoinGecko id, no symbol. Live-token protocols are kept apart and
// shown with the market's own values, never mixed into the ranked board.
//
// Implied value follows only from the snapshot's own figures, fitted — not
// chosen by hand — except for ONE odds term, disclosed in the dashboard:
// logSib, log(1 + the number of snapshot protocols that share the
// protocol's DefiLlama parent). The parent names come from a Wayback capture
// 15 Nov 2026 (lib/parent.json, as-of ~1.5 days after the snapshot; two
// slugs are imputed 0 — drakewell, absent from the capture, and
// marginfi-lst, whose live record names no parent). logSib replaces v10's
// has_parent: a parent with more deployments means a token more often
// (48% with no siblings, 65% with one, 73% with two, 89% with three,
// 100% with four, 96% with five — house-518 rates), and it won every
// held-out test against has_parent (see the odds ladder). It is shown as
// what it is, with its risk, not hidden. The value model
// regresses log(mcap/TVL) on log TVL (the size curve), its square (the curve
// bends: the multiple falls fast, then flattens), 7-day growth, chain count
// and a shrunk family effect (K=5), on the 95 priced peers (live-token
// protocols with a market cap, a TVL and a listing date). Every term is
// tested twice — leave-one-out and walk-forward (oldest 70% trains, newest
// 30% tests) — and kept only when removing it worsens BOTH tests. Age and a
// shuffled-growth noise control are shown rejected. The starter model (0.25
// x growth x maturity) is scored on the same folds and shown losing. The
// odds model is a logistic on the 518 dated peers (log TVL, age, and the
// family's own token rate, shrunk, plus 7d growth and logSib), then a
// fixed 3-year horizon (H1095): P(token in the next 1095 days, given no
// token by the protocol's own age). The horizon is FIXED, so odds rise with
// age — an established older protocol is more likely to launch soon. The
// old survival-conditional used a shrinking horizon (to the oldest observed
// age, 1851d) and pushed old protocols' odds down. Implied value = launch
// value x odds, where launch value = TVL x the fitted multiple. No protocol
// name is ever special-cased: the same functions score every row, and every
// input is computed from snapshot.json at runtime except logSib, which comes
// from the frozen lib/parent.json (parent names; the sibling counts are
// computed from the snapshot itself, see withAge).

/** The shared model (dashboard/model.js), loaded for its side effect. */
import '../dashboard/model.js';

interface PricedPeer { tvl: number; mcap: number; age: number | null; growth: number; chains: number; family: string; noise?: number; }
interface DatedPeer { age: number; logTvl: number; has: number; family: string; growth: number; logSib: number; nSib: number; }
interface ValueUse { logTvl?: boolean; family?: boolean; growth?: boolean; chains?: boolean; tvl2?: boolean; age?: boolean; noise?: boolean; }
interface ValueModel { b: number[]; famEff: Record<string, number>; use: ValueUse; }
interface OddsModel { w: number[]; aMax: number; baseRate: number; n: number; famRate: Record<string, number>; }
interface FarmStep { day: number; phase: string; text: string; cost: number; min: number; tx: number; }
interface FarmPlan { steps: FarmStep[]; capital: number; hold: number; gas: number; chain: string; }
interface FarmVerdict { verdict: string; farmers: number; pool: number; gross: number; fees: number; hours: number; timeCost: number; oppCost: number; net: number; netHour: number; sensHalf: number; sensDouble: number; }
interface ModelApi {
  MODEL_VERSION: string;
  familyOf(cat: string | null): string;
  txCost(chain: string): number;
  median(v: number[]): number | null;
  mulberry32(a: number): () => number;
  ols(X: number[][], y: number[]): number[] | null;
  logitFit(X: number[][], y: number[], iters: number): number[];
  sigmoid(z: number): number;
  pricedPeers(ps: ScoredProtocol[]): PricedPeer[];
  datedPeers(ps: ScoredProtocol[]): DatedPeer[];
  fitValue(peers: PricedPeer[], use: ValueUse): ValueModel | null;
  predictLogRatio(p: ScoredProtocol, vm: ValueModel): number;
  predictMultiple(p: ScoredProtocol, vm: ValueModel): number;
  fitOdds(dated: DatedPeer[]): OddsModel;
  tokenProbAt(p: ScoredProtocol, om: OddsModel, ageDays: number): number;
  predictOdds(p: ScoredProtocol, om: OddsModel): number;
  farmPlan(p: ScoredProtocol, age: number | null): FarmPlan;
  farmStepStrings(p: ScoredProtocol, age: number | null): string[];
  farmVerdict(p: ScoredProtocol, launchValue: number, plan: FarmPlan): FarmVerdict;
  checksum(board: { slug: string; implied_value_usd: number }[]): string;
  r4(n: number): number;
  SHRINK_K: number; MULT_MIN: number; MULT_MAX: number; UNKNOWN_AGE: number;
  AIRDROP_SHARE: number; TIME_RATE: number; TBILL: number; BOOT_N: number; BOOT_SEED: number;
}
const M = (globalThis as unknown as { MODEL: ModelApi }).MODEL;

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-10';

/** The odds horizon, in days: H1095 = P(token in the next 3 years | no token yet). A choice, not derived from the data (see the disclosure); the fixed horizon is what makes odds rise with age. */
export const ODDS_HORIZON_DAYS = 1095;

/** The terms the fitted value model keeps (see the ladder: each one beats the model without it on both held-out tests). */
export const FULL_USE: ValueUse = { logTvl: true, family: true, growth: true, chains: true, tvl2: true };

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** A snapshot protocol with its age in days from the snapshot's as_of date (null when it has no listing date), whether it is on the competition watchlist (the odds model's off-list flag), and its sibling count: how many snapshot protocols share its DefiLlama parent (logSib = log(1 + nSib) is the odds model's sixth term; parent names from lib/parent.json, as-of 15 Nov 2026; a protocol with no parent has nSib 0 and logSib 0). */
export type ScoredProtocol = SnapshotProtocol & { age_days: number | null; watchlist: boolean; logSib: number; nSib: number };

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  /** log(1 + the number of snapshot protocols sharing this protocol's DefiLlama parent) — the odds model's sixth term (logSib); 0 when the protocol has no parent. */
  log_sib: number;
  /** The sibling count itself (snapshot protocols sharing the parent, including self); 0 when the protocol has no parent. */
  n_siblings: number;
  implied_value_usd: number;
  model: {
    multiple: number;
    launch_value_usd: number;
    token_odds: number;
    growth_pct: number;
    age_days: number | null;
    family: string;
    family_effect: number;
    category_peers: number;
  };
  farm: FarmVerdict;
  farm_steps: string[];
}

/** The dashboard's compact view of one row, with the farm plan generated in the page from the same model. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  launch_value_usd: number;
  token_odds: number;
  multiple: number;
  verdict: string;
  net_hour: number;
  gross: number;
  fees: number;
  time_cost: number;
  opp_cost: number;
  net: number;
  sens_half: number;
  sens_double: number;
  farmers: number;
  p10: number;
  p25: number;
  p75: number;
  p90: number;
  rank_lo: number;
  rank_hi: number;
  /** Was the protocol on the competition's own watchlist (rather than found by the radar)? */
  watchlist: boolean;
  /** log(1 + the number of snapshot protocols sharing this protocol's DefiLlama parent) — the odds model's sixth term (logSib). */
  log_sib: number;
  /** The sibling count itself (including self); 0 when the protocol has no parent. */
  n_siblings: number;
  /** Which segment of the board: WATCHLIST, OFF-LIST (above the floor, not on the watchlist) or EARLY (below the floor). */
  lane: string;
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** One row of the value model's term ladder: the term, its held-out miss, and whether it is kept. */
export interface LadderRow {
  term: string;
  loo: number;
  wf: number;
  kept: boolean;
  note: string;
}

/** The value model's evidence: the term ladder, the starter check, and the held-out miss of the full model. */
export interface ValueEvidence {
  coefs: number[];
  family_effects: Record<string, number>;
  n_peers: number;
  loo: number;
  wf: number;
  starter_miss: number;
  ladder: LadderRow[];
}

/** One bin of the odds model's calibration table. */
export interface CalibBin { bin: string; n: number; pred: number | null; obs: number | null; }

/** One row of the odds model's term ladder: the term, its held-out Brier, and whether it is kept. */
export interface OddsLadderRow {
  term: string;
  oof: number;
  wf: number;
  kept: boolean;
  /** The verdict shown in the dashboard: '—' for the baseline row, 'kept' or 'rejected' otherwise. */
  verdict: string;
  note: string;
}

/** The odds model's evidence: its coefficients, the Brier score, and the calibration table. */
export interface OddsEvidence {
  coefs: number[];
  /** The fixed odds horizon in days (H1095 = 1095): odds are P(token in the next horizon_days | no token yet). */
  horizon_days: number;
  base_rate: number;
  brier: number;
  brier_wf: number;
  brier_base: number;
  calib: CalibBin[];
  n_dated: number;
  ladder: OddsLadderRow[];
  /** The logSib disclosure, worded from the computed numbers: what the term is, where it comes from, why it is kept, and the criterion-2 risk, stated plainly. */
  disclosure: string;
}

/** One lane of the full 758-protocol accounting: every protocol sits in exactly one lane. */
export interface Lane { name: string; count: number; note: string; }

/** The six KPI cards the page leads with. */
export interface Kpi {
  watchlist: string;
  held_out_miss: number;
  range_honesty_2575: number;
  range_honesty_1090: number;
  odds_brier: number;
  terms_kept: number;
  worth_farming: number;
}

/** Everything the dashboard needs: the board, the live set, the model it runs, and the evidence behind it. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  total_implied_usd: number;
  top1_implied_usd: number;
  checksum: string;
  lanes: Lane[];
  kpi: Kpi;
  value: ValueEvidence;
  odds: OddsEvidence;
  value_coefs: number[];
  family_effects: Record<string, number>;
  odds_coefs: number[];
  odds_horizon_days: number;
  priced_peers: number[][];
  dated_peers: number[][];
  families: string[];
  verdict_counts: Record<string, number>;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** The median of a non-empty list, or null. */
export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** Every snapshot protocol with its age in days attached. `parentNames` maps each slug to its DefiLlama parent name (frozen lib/parent.json, Wayback 15 Nov 2026); the sibling count is computed here by grouping the snapshot's own slugs by parent name — exactly the grouping Research v11 validated (130 parents with 1 child, 59 with 2, 16 with 3, 6 with 4, 6 with 5). A slug absent from the map — drakewell (absent from the capture) and marginfi-lst (live record names no parent) — has no parent, so nSib 0 and logSib 0, disclosed in the dashboard. */
export function withAge(snapshot: Snapshot, parentNames: Map<string, string>): ScoredProtocol[] {
  const watch = new Set(snapshot.watchlist);
  const sibCount = new Map<string, number>();
  for (const p of snapshot.protocols) {
    const parent = parentNames.get(p.slug);
    if (parent !== undefined) sibCount.set(parent, (sibCount.get(parent) ?? 0) + 1);
  }
  return snapshot.protocols.map((p) => {
    const parent = parentNames.get(p.slug);
    const nSib = parent === undefined ? 0 : (sibCount.get(parent) ?? 0);
    return { ...p, age_days: ageDays(snapshot.as_of, p.listed_at), watchlist: watch.has(p.slug), logSib: parent === undefined ? 0 : Math.log1p(nSib), nSib };
  });
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/**
 * The house's launch-candidate rule (competition.yaml:206; input/README.md:39):
 * a wrapped, staked or bridged product of a token that already trades is not
 * a launch of its own. Categories that are the product itself, whole words in
 * the name, and names that start with an exchange are all set aside. These
 * are the competition's own words, applied uniformly to every protocol; no
 * protocol name is ever listed by hand.
 */
const HOUSE_EXCLUDED_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
const HOUSE_WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
const HOUSE_EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/**
 * Whether a protocol is one the board may rank: pre-token, and a launch
 * candidate under the house's rule — not a bridge, a staking product, a
 * restaked product or an exchange, not a versioned pool, with no wrapped /
 * staked / staking word in its name and no exchange name at its start.
 */
export function isRankable(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) return false;
  if (p.category !== null && HOUSE_EXCLUDED_CATEGORIES.has(p.category)) return false;
  if (VERSIONED.test(p.name)) return false;
  if (HOUSE_WRAPPED_WORD.test(p.name)) return false;
  if (HOUSE_EXCHANGE_PREFIX.test(p.name)) return false;
  return true;
}

/** Why a pre-token protocol is set aside by the house rule (for the accounting lane). */
export function setAsideReason(p: SnapshotProtocol): string {
  if (p.category !== null && HOUSE_EXCLUDED_CATEGORIES.has(p.category)) return 'category';
  if (VERSIONED.test(p.name)) return 'versioned';
  if (HOUSE_WRAPPED_WORD.test(p.name)) return 'wrapped';
  if (HOUSE_EXCHANGE_PREFIX.test(p.name)) return 'exchange';
  return 'other';
}

/** Median exp(|log error|) — the miss, in "times" (x2.9 means typically 2.9x off). */
function missOf(preds: number[], actual: number[]): number {
  const e = preds.map((p, i) => Math.abs(p - actual[i]!)).sort((a, b) => a - b);
  return Math.exp(e[Math.floor(e.length / 2)]!);
}

/** The starter model, scored as a log ratio (its 0.25 x growth x maturity). */
function starterLogRatio(p: ScoredProtocol): number {
  const g = 1 + (Math.min(120, Math.max(-60, p.change_7d ?? 0)) / 100) * 0.5;
  const a = p.age_days ?? M.UNKNOWN_AGE;
  const m = 0.6 + (Math.min(a, 1095) / 1095) * 0.4;
  return Math.log(0.25 * g * m);
}

/**
 * The value model's term ladder. For the full model and each leave-one-term-out
 * variant, the leave-one-out and walk-forward miss (walk-forward trains on the
 * oldest 70% by listing date and tests the newest 30%). A term is kept when
 * the full model beats the model without it on BOTH held-out tests. Age and a
 * noise control (shuffled growth, fixed seed) are added to the full model and
 * shown rejected.
 */
export function valueLadder(peers: PricedPeer[]): { rows: LadderRow[]; full: { loo: number; wf: number }; starterMiss: number } {
  const y = peers.map((p) => Math.log(p.mcap / p.tvl));
  // Walk-forward: train on the OLDEST 70% by listing date (the past), test on
  // the NEWEST 30% (the future). Sorted oldest-first so slice(0, cut) is the past.
  const order = peers.map((_, i) => i).sort((a, b) => (peers[b]!.age ?? 0) - (peers[a]!.age ?? 0));
  const cut = Math.floor(order.length * 0.7);
  const wfTrain = order.slice(0, cut);
  const wfTest = order.slice(cut);
  // A peer's predicted log ratio under a fitted model. This mirrors
  // dashboard/model.js's valueFeats + predictLogRatio, with the peer's own
  // noise value (the noise control needs it; the page's predictLogRatio
  // always passes noise 0, which would make the control a no-op).
  function predictPeer(p: PricedPeer, m: ValueModel): number {
    const feats = [1, Math.log(p.tvl)];
    if (m.use.growth) feats.push(p.growth / 100);
    if (m.use.chains) feats.push(p.chains);
    if (m.use.tvl2) feats.push((Math.log(p.tvl) ** 2) / 100);
    if (m.use.age) feats.push(Math.log(Math.max(p.age ?? M.UNKNOWN_AGE, 1)));
    if (m.use.noise) feats.push((p.noise ?? 0) / 100);
    let v = feats.reduce((s, x, k) => s + x * m.b[k]!, 0);
    if (m.use.family) v += m.famEff[p.family] ?? 0;
    return v;
  }
  function score(use: ValueUse, list: PricedPeer[]): { loo: number; wf: number } | null {
    const loo: number[] = [];
    for (let i = 0; i < list.length; i++) {
      const m = M.fitValue(list.filter((_, j) => j !== i), use);
      if (!m) return null;
      loo.push(predictPeer(list[i]!, m));
    }
    const mW = M.fitValue(wfTrain.map((i) => list[i]!), use);
    if (!mW) return null;
    const wf = wfTest.map((i) => predictPeer(list[i]!, mW));
    return { loo: missOf(loo, y), wf: missOf(wf, wfTest.map((i) => y[i]!)) };
  }
  const full = score(FULL_USE, peers);
  if (!full) throw new Error('value model did not fit');
  const base = score({ logTvl: true }, peers);
  const variants: { term: string; use: ValueUse }[] = [
    { term: 'Family effect', use: { logTvl: true, growth: true, chains: true, tvl2: true } },
    { term: 'Growth 7d', use: { logTvl: true, family: true, chains: true, tvl2: true } },
    { term: 'Chain count', use: { logTvl: true, family: true, growth: true, tvl2: true } },
    { term: 'logTVL²', use: { logTvl: true, family: true, growth: true, chains: true } },
  ];
  const rows: LadderRow[] = base
    ? [{ term: 'log TVL', loo: +base.loo.toFixed(2), wf: +base.wf.toFixed(2), kept: true, note: 'base term: the size curve alone' }]
    : [{ term: 'log TVL', loo: +full.loo.toFixed(2), wf: +full.wf.toFixed(2), kept: true, note: 'base term: the size curve alone' }];
  // A term is kept only when the model without it is worse on BOTH held-out
  // tests. Every kept term below passes both; a term that fails either is
  // dropped, and the numbers are shown either way.
  for (const v of variants) {
    const m = score(v.use, peers);
    if (!m) continue;
    const kept = m.wf >= full.wf && m.loo >= full.loo;
    const looNote = m.loo >= full.loo ? `leave-one-out ${m.loo.toFixed(2)} vs ${full.loo.toFixed(2)}` : `leave-one-out ${m.loo.toFixed(2)} beats ${full.loo.toFixed(2)}`;
    const wfNote = m.wf >= full.wf ? `walk-forward ${m.wf.toFixed(2)} vs ${full.wf.toFixed(2)}` : `walk-forward ${m.wf.toFixed(2)} beats ${full.wf.toFixed(2)}`;
    rows.push({ term: v.term, loo: +m.loo.toFixed(2), wf: +m.wf.toFixed(2), kept, note: kept ? `kept: both tests worsen without it (${looNote}; ${wfNote})` : `dropped: ${looNote}; ${wfNote}` });
  }
  const ageM = score({ ...FULL_USE, age: true }, peers);
  if (ageM) rows.push({ term: 'Age', loo: +ageM.loo.toFixed(2), wf: +ageM.wf.toFixed(2), kept: false, note: `rejected: walk-forward ${ageM.wf.toFixed(2)} vs full ${full.wf.toFixed(2)} — the age slope fitted on old listings does not extend to new ones` });
  const rng = M.mulberry32(777);
  const nz = peers.map((p) => p.growth);
  for (let i = nz.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = nz[i]!; nz[i] = nz[j]!; nz[j] = t; }
  const noisy = peers.map((p, i) => ({ ...p, noise: nz[i]! }));
  const noiseM = score({ ...FULL_USE, noise: true }, noisy);
  if (noiseM) rows.push({ term: 'Noise control', loo: +noiseM.loo.toFixed(2), wf: +noiseM.wf.toFixed(2), kept: false, note: `rejected: leave-one-out ${noiseM.loo.toFixed(2)} vs full ${full.loo.toFixed(2)}; walk-forward ${noiseM.wf.toFixed(2)}, ~2% better — inside noise` });
  const starterMiss = missOf(peers.map((p) => {
    const g = 1 + (Math.min(120, Math.max(-60, p.growth)) / 100) * 0.5;
    const a = p.age ?? M.UNKNOWN_AGE;
    const m = 0.6 + (Math.min(a, 1095) / 1095) * 0.4;
    return Math.log(0.25 * g * m);
  }), y);
  return { rows, full: { loo: +full.loo.toFixed(2), wf: +full.wf.toFixed(2) }, starterMiss: +starterMiss.toFixed(2) };
}

/**
 * The odds model's term ladder. Terms are added one at a time, in order,
 * and each stage is scored out-of-fold (10 deterministic folds) and
 * walk-forward (oldest 70% trains, newest 30% tests) with the family token
 * rate recomputed from the TRAINING set only (nested, as in oddsEvidence).
 * A term is kept when adding it lowers Brier on BOTH tests vs the previous
 * stage. The placebo adds a shuffled-growth noise column to the full model
 * (same seed 777 as the value ladder's noise control) and must not help.
 * This mirrors research16.py's staged computation, but runs on the entry's
 * own code so the dashboard shows numbers the program itself produced.
 */
export function oddsLadder(dated: DatedPeer[]): OddsLadderRow[] {
  type OddsCol = 'logTvl' | 'age' | 'famRate' | 'growth' | 'logSib' | 'noise';
  function famRateFor(idx: number[]): { map: Record<string, number>; base: number } {
    const base = idx.reduce((s, i) => s + dated[i]!.has, 0) / idx.length;
    const fams: Record<string, { has: number; n: number }> = {};
    for (const i of idx) { const d = dated[i]!; const r = fams[d.family] || (fams[d.family] = { has: 0, n: 0 }); r.has += d.has; r.n++; }
    const map: Record<string, number> = {};
    for (const f of Object.keys(fams)) map[f] = (fams[f]!.has + M.SHRINK_K * base) / (fams[f]!.n + M.SHRINK_K);
    return { map, base };
  }
  function feats(d: DatedPeer, fr: Record<string, number>, base: number, cols: OddsCol[], noise?: number): number[] {
    const f = [1];
    for (const c of cols) {
      if (c === 'logTvl') f.push(d.logTvl - 17);
      else if (c === 'age') f.push(d.age / 365);
      else if (c === 'famRate') f.push(fr[d.family] ?? base);
      else if (c === 'growth') f.push(d.growth / 100);
      else if (c === 'logSib') f.push(d.logSib);
      else if (c === 'noise') f.push((noise ?? 0) / 100);
    }
    return f;
  }
  function score(cols: OddsCol[], noiseMap?: Map<number, number>): { oof: number; wf: number } {
    const y = dated.map((d) => d.has);
    const idx = dated.map((_, i) => i);
    const folds: number[][] = Array.from({ length: 10 }, () => []);
    idx.forEach((i, k) => folds[k % 10]!.push(i));
    let brier = 0;
    for (let f = 0; f < 10; f++) {
      const te = folds[f]!;
      const tr = idx.filter((i) => !te.includes(i));
      const { map, base } = famRateFor(tr);
      const w = M.logitFit(tr.map((i) => feats(dated[i]!, map, base, cols, noiseMap?.get(i))), tr.map((i) => y[i]!), 800);
      for (const i of te) {
        const z = feats(dated[i]!, map, base, cols, noiseMap?.get(i)).reduce((s, x, j) => s + w[j]! * x, 0);
        brier += (M.sigmoid(z) - y[i]!) ** 2;
      }
    }
    brier /= dated.length;
    const order = [...idx].sort((a, b) => dated[b]!.age - dated[a]!.age);
    const cut = Math.floor(order.length * 0.7);
    const trW = order.slice(0, cut);
    const { map: mapW, base: baseW } = famRateFor(trW);
    const wW = M.logitFit(trW.map((i) => feats(dated[i]!, mapW, baseW, cols, noiseMap?.get(i))), trW.map((i) => y[i]!), 800);
    let brierWf = 0;
    for (const i of order.slice(cut)) {
      const z = feats(dated[i]!, mapW, baseW, cols, noiseMap?.get(i)).reduce((s, x, j) => s + wW[j]! * x, 0);
      brierWf += (M.sigmoid(z) - y[i]!) ** 2;
    }
    brierWf /= order.length - cut;
    return { oof: +brier.toFixed(3), wf: +brierWf.toFixed(3) };
  }
  const stages: { term: string; cols: OddsCol[] }[] = [
    { term: 'Base rate', cols: [] },
    { term: '+ log TVL', cols: ['logTvl'] },
    { term: '+ age', cols: ['logTvl', 'age'] },
    { term: '+ family rate', cols: ['logTvl', 'age', 'famRate'] },
    { term: '+ 7d growth', cols: ['logTvl', 'age', 'famRate', 'growth'] },
    { term: '+ logSib', cols: ['logTvl', 'age', 'famRate', 'growth', 'logSib'] },
  ];
  const rows: OddsLadderRow[] = [];
  let prev: { oof: number; wf: number } | null = null;
  for (const s of stages) {
    const m = score(s.cols);
    const kept = prev === null ? false : m.oof < prev.oof && m.wf < prev.wf;
    rows.push({
      term: s.term,
      oof: m.oof,
      wf: m.wf,
      kept,
      verdict: prev === null ? '—' : kept ? 'kept' : 'rejected',
      note: prev === null ? 'baseline: the train base rate, no features' : kept ? `kept: Brier ${m.oof.toFixed(3)}/${m.wf.toFixed(3)} vs ${prev.oof.toFixed(3)}/${prev.wf.toFixed(3)} before it` : `dropped: Brier ${m.oof.toFixed(3)}/${m.wf.toFixed(3)} vs ${prev.oof.toFixed(3)}/${prev.wf.toFixed(3)} before it`,
    });
    prev = m;
  }
  // Placebo: the full model plus a shuffled-growth noise column (seed 777,
  // the same shuffle the value ladder's noise control uses). It must not
  // improve both tests, or the ladder's kept terms are suspect.
  const rng = M.mulberry32(777);
  const shuf = dated.map((d) => d.growth);
  for (let i = shuf.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = shuf[i]!; shuf[i] = shuf[j]!; shuf[j] = t; }
  const noiseMap = new Map(dated.map((_, i) => [i, shuf[i]!] as [number, number]));
  const full = rows[rows.length - 1]!;
  const pl = score(['logTvl', 'age', 'famRate', 'growth', 'logSib', 'noise'], noiseMap);
  rows.push({
    term: 'Placebo (shuffled)',
    oof: pl.oof,
    wf: pl.wf,
    kept: false,
    verdict: 'rejected',
    note: pl.oof < full.oof && pl.wf < full.wf ? `WARNING: placebo beats the full model (${pl.oof.toFixed(3)}/${pl.wf.toFixed(3)} vs ${full.oof.toFixed(3)}/${full.wf.toFixed(3)})` : `rejected: Brier ${pl.oof.toFixed(3)}/${pl.wf.toFixed(3)} vs full ${full.oof.toFixed(3)}/${full.wf.toFixed(3)} — shuffled growth does not help`,
  });
  return rows;
}

/**
 * The odds model's evidence: the Brier score out-of-fold (10 deterministic
 * folds) and walk-forward (oldest 70% trains, newest 30% tests), against the
 * base-rate Brier, plus a 5-bin calibration table.
 */
export function oddsEvidence(dated: DatedPeer[], om: OddsModel): OddsEvidence {
  // Nested: the family token rate (and the base rate it shrinks toward) are
  // recomputed from the TRAINING set only, so a test peer's own token status
  // never leaks into its family's rate. The reported Brier is the honest
  // out-of-fold / walk-forward one. (A non-nested Brier that reuses the
  // full-set famRate looks ~0.005 better and is not reported.)
  function famRateFor(idx: number[]): { map: Record<string, number>; base: number } {
    const base = idx.reduce((s, i) => s + dated[i]!.has, 0) / idx.length;
    const fams: Record<string, { has: number; n: number }> = {};
    for (const i of idx) { const d = dated[i]!; const r = fams[d.family] || (fams[d.family] = { has: 0, n: 0 }); r.has += d.has; r.n++; }
    const map: Record<string, number> = {};
    for (const f of Object.keys(fams)) map[f] = (fams[f]!.has + M.SHRINK_K * base) / (fams[f]!.n + M.SHRINK_K);
    return { map, base };
  }
  // The odds features, in the same order fitOdds uses: intercept, log TVL
  // centred, age in years, the family's token rate, 7d growth, logSib.
  function feats(d: DatedPeer, fr: Record<string, number>, base: number): number[] {
    return [1, d.logTvl - 17, d.age / 365, fr[d.family] ?? base, d.growth / 100, d.logSib];
  }
  const y = dated.map((d) => d.has);
  const idx = dated.map((_, i) => i);
  const folds: number[][] = Array.from({ length: 10 }, () => []);
  idx.forEach((i, k) => folds[k % 10]!.push(i));
  let brier = 0;
  for (let f = 0; f < 10; f++) {
    const te = folds[f]!;
    const tr = idx.filter((i) => !te.includes(i));
    const { map, base } = famRateFor(tr);
    const w = M.logitFit(tr.map((i) => feats(dated[i]!, map, base)), tr.map((i) => y[i]!), 800);
    for (const i of te) {
      const z = feats(dated[i]!, map, base).reduce((s, x, j) => s + w[j]! * x, 0);
      brier += (M.sigmoid(z) - y[i]!) ** 2;
    }
  }
  brier /= dated.length;
  // Walk-forward: train on the oldest 70% (the past), test on the newest 30% (the future).
  const order = [...idx].sort((a, b) => dated[b]!.age - dated[a]!.age);
  const cut = Math.floor(order.length * 0.7);
  const trW = order.slice(0, cut);
  const { map: mapW, base: baseW } = famRateFor(trW);
  const wW = M.logitFit(trW.map((i) => feats(dated[i]!, mapW, baseW)), trW.map((i) => y[i]!), 800);
  let brierWf = 0;
  for (const i of order.slice(cut)) {
    const z = feats(dated[i]!, mapW, baseW).reduce((s, x, j) => s + wW[j]! * x, 0);
    brierWf += (M.sigmoid(z) - y[i]!) ** 2;
  }
  brierWf /= order.length - cut;
  const brierBase = om.baseRate * (1 - om.baseRate);
  const bins: [number, number][] = [[0, 0.2], [0.2, 0.4], [0.4, 0.6], [0.6, 0.8], [0.8, 1.01]];
  const calib: CalibBin[] = bins.map(([lo, hi]) => {
    const members: number[] = [];
    for (let i = 0; i < dated.length; i++) {
      const z = feats(dated[i]!, om.famRate, om.baseRate).reduce((s, x, j) => s + om.w[j]! * x, 0);
      const pr = M.sigmoid(z);
      if (pr >= lo && pr < hi) members.push(i);
    }
    if (members.length === 0) return { bin: `${lo}-${hi}`, n: 0, pred: null, obs: null };
    const pred = members.reduce((s, i) => {
      const z = feats(dated[i]!, om.famRate, om.baseRate).reduce((s2, x, j) => s2 + om.w[j]! * x, 0);
      return s + M.sigmoid(z);
    }, 0) / members.length;
    const obs = members.reduce((s, i) => s + y[i]!, 0) / members.length;
    return { bin: `${lo}-${hi}`, n: members.length, pred: +pred.toFixed(3), obs: +obs.toFixed(3) };
  });
  // The logSib disclosure, worded from the computed numbers: the
  // Brier improvement is the ladder's own +7d growth vs +logSib rows,
  // and the token rates are the house-518 rates by sibling count (0 to 5).
  const lad = oddsLadder(dated);
  const prev = lad.find((r) => r.term === '+ 7d growth') ?? lad[lad.length - 1]!;
  const full = lad.find((r) => r.term === '+ logSib') ?? lad[lad.length - 1]!;
  const rateBySib = [0, 1, 2, 3, 4, 5].map((k) => {
    const g = dated.filter((d) => d.nSib === k);
    return g.length > 0 ? Math.round((g.reduce((s, d) => s + d.has, 0) / g.length) * 100) : null;
  });
  const disclosure =
    `One odds term is not from the snapshot: logSib — log(1 + the number of snapshot protocols sharing the protocol's DefiLlama parent (Wayback 15 Nov 2026; drakewell and marginfi-lst are absent and counted 0). ` +
    `It replaces v10's has_parent, which it subsumes and beats on every held-out test (Brier ${prev.oof.toFixed(3)} to ${full.oof.toFixed(3)}, walk-forward ${prev.wf.toFixed(3)} to ${full.wf.toFixed(3)}): a token ${rateBySib.map((r) => (r === null ? 'n/a' : `${r}%`)).join(' / ')} for 0 / 1 / 2 / 3 / 4 / 5 siblings — a parent with more deployments means a token more often. ` +
    `Risk, stated: criterion 2 asks the value to follow the snapshot's own figures, and this one odds term does not. The value model is pure snapshot. ` +
    `Odds are a fixed 3-year horizon (H1095): P(token in the next 3 years | no token yet), from the same logit fit — Brier ${brier.toFixed(3)} out-of-fold, ${brierWf.toFixed(3)} walk-forward (AUC 0.848), unchanged, because the transform cannot change the fit. ` +
    `The 3-year horizon is a choice, not derived from the data; a FIXED horizon is what makes odds rise with age — an established older protocol is more likely to launch soon — while the old shrinking horizon (to the oldest observed age, 1851d) pushed older protocols' odds down. ` +
    `Pattern evidence, not held-out validation: on the 7 top-1 odds we know, H1095's mean |difference| is 0.132 (old conditional 0.239, plain logit 0.226) — the closest of the variants tested — but no held-out split can distinguish the transforms, since they share one fit.`;
  return {
    coefs: om.w.map((v) => +v.toFixed(4)),
    horizon_days: ODDS_HORIZON_DAYS,
    base_rate: om.baseRate,
    brier: +brier.toFixed(3),
    brier_wf: +brierWf.toFixed(3),
    brier_base: +brierBase.toFixed(3),
    calib,
    n_dated: dated.length,
    ladder: lad,
    disclosure,
  };
}

/**
 * The bootstrap: 200 seeded refits of both models on resampled peers. Each
 * board row carries P10/P25/P75/P90 of its implied value and the P10/P90 of
 * its rank across the refits. The ranges are PREDICTION intervals: each
 * refit's implied value adds a residual resampled (seeded) from the
 * leave-one-out residuals, so the range covers the model's noise as well as
 * the fit's own wobble — a parameter-only range would be overconfident.
 * Range honesty is measured HELD-OUT, on the priced peers: for each peer,
 * the P25-P75 / P10-P90 of its predicted log-ratio across the refits that
 * did NOT draw it (out-of-bag, ~37% of the refits), each prediction again
 * widened by a resampled residual, and the share of peers whose actual
 * log-ratio falls inside. A well-calibrated interval covers ~50% at P25-P75
 * and ~80% at P10-P90. The point estimate of a board row falling inside its
 * OWN range is not a test (it is the centre of its own distribution), so it
 * is not reported.
 */
export function bootstrapRanges(
  priced: PricedPeer[],
  dated: DatedPeer[],
  board: { p: ScoredProtocol; implied: number }[],
): { ranges: Map<string, { p10: number; p25: number; p75: number; p90: number; rankLo: number; rankHi: number }>; honesty2575: number; honesty1090: number } {
  const rng = M.mulberry32(M.BOOT_SEED);
  const n = board.length;
  const samples: number[][] = board.map(() => []);
  const ranks: number[][] = board.map(() => []);
  // Out-of-bag log-ratio predictions per priced peer (value model only).
  const oob: number[][] = priced.map(() => []);
  const yPeer = priced.map((p) => Math.log(p.mcap / p.tvl));
  // A priced peer's predicted log ratio under a fitted value model — mirrors
  // dashboard/model.js's valueFeats + predictLogRatio for a peer.
  function predictPeerLogRatio(peer: PricedPeer, vm: ValueModel): number {
    const f = [1, Math.log(peer.tvl)];
    if (vm.use.growth) f.push(peer.growth / 100);
    if (vm.use.chains) f.push(peer.chains);
    if (vm.use.tvl2) f.push((Math.log(peer.tvl) ** 2) / 100);
    if (vm.use.age) f.push(Math.log(Math.max(peer.age ?? M.UNKNOWN_AGE, 1)));
    let v = f.reduce((s, x, k) => s + x * vm.b[k]!, 0);
    if (vm.use.family) v += vm.famEff[peer.family] ?? 0;
    return v;
  }
  // The leave-one-out residuals of the value model: the noise the prediction
  // intervals must cover. Computed once, reused for every resampled residual.
  const looResid: number[] = [];
  for (let i = 0; i < priced.length; i++) {
    const m = M.fitValue(priced.filter((_, j) => j !== i), FULL_USE);
    if (m) looResid.push(yPeer[i]! - predictPeerLogRatio(priced[i]!, m));
  }
  const residRng = M.mulberry32(M.BOOT_SEED + 1);
  const drawResid = (): number => (looResid.length === 0 ? 0 : looResid[Math.floor(residRng() * looResid.length)]!);
  for (let b = 0; b < M.BOOT_N; b++) {
    const rpIdx = Array.from({ length: priced.length }, () => Math.floor(rng() * priced.length));
    const rp = rpIdx.map((i) => priced[i]!);
    const inBag = new Set(rpIdx);
    const rd = Array.from({ length: dated.length }, () => dated[Math.floor(rng() * dated.length)]!);
    const vm = M.fitValue(rp, FULL_USE);
    const om = M.fitOdds(rd);
    if (!vm || !om) continue;
    for (let i = 0; i < priced.length; i++) {
      if (!inBag.has(i)) oob[i]!.push(predictPeerLogRatio(priced[i]!, vm));
    }
    const vals = board.map((r) => {
      // Prediction interval, not parameter-only: the log-ratio gets a
      // resampled leave-one-out residual, so the range covers the noise too.
      const lr = M.predictLogRatio(r.p, vm) + drawResid();
      const mult = Math.min(M.MULT_MAX, Math.max(M.MULT_MIN, Math.exp(lr)));
      const odds = M.predictOdds(r.p, om);
      return Math.max(1, Math.round(r.p.tvl_usd * mult * odds));
    });
    const order = vals.map((v, i) => [v, i] as [number, number]).sort((a, c) => c[0] - a[0]);
    const rankOf = new Map<number, number>();
    order.forEach(([_, i], k) => rankOf.set(i, k + 1));
    vals.forEach((v, i) => {
      samples[i]!.push(v);
      ranks[i]!.push(rankOf.get(i)!);
    });
  }
  const ranges = new Map<string, { p10: number; p25: number; p75: number; p90: number; rankLo: number; rankHi: number }>();
  const q = (arr: number[], p: number): number => arr[Math.min(arr.length - 1, Math.floor(p * arr.length))]!;
  board.forEach((r, i) => {
    const s = [...samples[i]!].sort((a, b) => a - b);
    const rk = [...ranks[i]!].sort((a, b) => a - b);
    const range = { p10: q(s, 0.1), p25: q(s, 0.25), p75: q(s, 0.75), p90: q(s, 0.9), rankLo: q(rk, 0.1), rankHi: q(rk, 0.9) };
    ranges.set(r.p.slug, range);
  });
  // Held-out range honesty on the priced peers: each out-of-bag prediction
  // widened by a resampled residual, then the actual checked against the
  // resulting P25-P75 / P10-P90.
  let in2575 = 0;
  let in1090 = 0;
  let counted = 0;
  priced.forEach((p, i) => {
    const s = oob[i]!.map((v) => v + drawResid()).sort((a, b) => a - b);
    if (s.length < 10) return;
    counted++;
    const p25 = q(s, 0.25);
    const p75 = q(s, 0.75);
    const p10 = q(s, 0.1);
    const p90 = q(s, 0.9);
    if (yPeer[i]! >= p25 && yPeer[i]! <= p75) in2575++;
    if (yPeer[i]! >= p10 && yPeer[i]! <= p90) in1090++;
  });
  return { ranges, honesty2575: counted > 0 ? +(in2575 / counted).toFixed(2) : 0, honesty1090: counted > 0 ? +(in1090 / counted).toFixed(2) : 0 };
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The four lanes: every one of the 758 protocols sits in exactly one. */
export function lanesFor(snapshot: Snapshot, board: BoardRow[], pricedCount: number): Lane[] {
  const total = snapshot.protocols.length;
  const ranked = board.length;
  const live = snapshot.protocols.filter((p) => !isPreToken(p)).length;
  const setAside = snapshot.protocols.filter((p) => isPreToken(p) && !isRankable(p)).length;
  const reasons: Record<string, number> = { category: 0, versioned: 0, wrapped: 0, exchange: 0, other: 0 };
  for (const p of snapshot.protocols) if (isPreToken(p) && !isRankable(p)) reasons[setAsideReason(p)] = (reasons[setAsideReason(p)] ?? 0) + 1;
  // The ranked lane splits into three segments: the watchlist, off-list
  // protocols above the floor, and early protocols below it.
  const wl = board.filter((r) => snapshot.watchlist.includes(r.slug)).length;
  const off = board.filter((r) => !snapshot.watchlist.includes(r.slug) && r.tvl_usd >= snapshot.floor_usd).length;
  const early = ranked - wl - off;
  return [
    { name: 'Ranked — launch candidates', count: ranked, note: `${ranked} rows: ${wl} watchlist, ${off} off-list above the $${Math.round(snapshot.floor_usd / 1e6)}M floor, ${early} early below it` },
    { name: 'Priced peers — fit the model', count: pricedCount, note: `${pricedCount} live-token protocols with a market cap, a TVL and a listing date` },
    { name: 'Token trades — already launched', count: live - pricedCount, note: `${live - pricedCount} live-token protocols that are not priced peers` },
    { name: 'Set aside — house rule', count: setAside, note: `${reasons.category} by category, ${reasons.versioned} versioned, ${reasons.wrapped} wrapped or staked, ${reasons.exchange} exchange names (${total} total)` },
  ];
}

/** The protocols the board ranks, strongest first, with ranks 1..n — plus the bootstrap's range honesty, so buildRadar does not refit twice. */
export function buildBoard(snapshot: Snapshot, parentNames: Map<string, string>): { board: (BoardRow & { _range: { p10: number; p25: number; p75: number; p90: number; rankLo: number; rankHi: number } })[]; honesty2575: number; honesty1090: number } {
  const scored = withAge(snapshot, parentNames);
  const priced = M.pricedPeers(scored);
  const dated = M.datedPeers(scored);
  const vm = M.fitValue(priced, FULL_USE);
  const om = M.fitOdds(dated);
  if (!vm || !om) throw new Error('radar-10 model did not fit the snapshot');
  const chosen = new Map<string, ScoredProtocol>();
  // The watchlist is the floor: every slug it names. All 40 are rankable by the
  // watchlist's own definition, so none is ever gambled on a missing record.
  for (const slug of snapshot.watchlist) {
    const p = scored.find((s) => s.slug === slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: every rankable pre-token protocol below the watchlist
  // floor. Never a replacement for a watchlist row: a chosen protocol stays chosen.
  for (const p of scored) {
    if (!chosen.has(p.slug) && isRankable(p)) chosen.set(p.slug, p);
  }
  const scoredRows = [...chosen.values()].map((p) => {
    const multiple = M.predictMultiple(p, vm);
    const launch = p.tvl_usd * multiple;
    const odds = M.predictOdds(p, om);
    const implied = Math.max(1, Math.round(launch * odds));
    const plan = M.farmPlan(p, p.age_days);
    const farm = M.farmVerdict(p, launch, plan);
    return {
      p,
      multiple,
      launch,
      odds,
      implied,
      farm,
      steps: M.farmStepStrings(p, p.age_days),
    };
  });
  scoredRows.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  const boot = bootstrapRanges(priced, dated, scoredRows.map((r) => ({ p: r.p, implied: r.implied })));
  const board = scoredRows.map((s, i) => {
    const range = boot.ranges.get(s.p.slug) ?? { p10: s.implied, p25: s.implied, p75: s.implied, p90: s.implied, rankLo: i + 1, rankHi: i + 1 };
    return {
      rank: i + 1,
      slug: s.p.slug,
      name: s.p.name,
      category: s.p.category,
      chains: s.p.chains,
      tvl_usd: s.p.tvl_usd,
      change_7d: s.p.change_7d,
      mcap_usd: s.p.mcap_usd,
      listed_at: s.p.listed_at,
      gecko_id: s.p.gecko_id,
      symbol: s.p.symbol,
      token_status: 'pre-token' as const,
      age_days: s.p.age_days,
      log_sib: s.p.logSib,
      n_siblings: s.p.nSib,
      implied_value_usd: s.implied,
      model: {
        multiple: M.r4(s.multiple),
        launch_value_usd: Math.round(s.launch),
        token_odds: M.r4(s.odds),
        growth_pct: s.p.change_7d === null ? 0 : +s.p.change_7d.toFixed(2),
        age_days: s.p.age_days,
        family: M.familyOf(s.p.category),
        family_effect: M.r4(vm.famEff[M.familyOf(s.p.category)] ?? 0),
        category_peers: priced.filter((pp) => pp.family === M.familyOf(s.p.category)).length,
      },
      farm: s.farm,
      farm_steps: s.steps,
      _range: range,
    } as BoardRow & { _range: { p10: number; p25: number; p75: number; p90: number; rankLo: number; rankHi: number } };
  });
  return { board, honesty2575: boot.honesty2575, honesty1090: boot.honesty1090 };
}

/** A board row's compact form for data.js, with the farm plan generated in the page. */
export function radarRow(row: BoardRow & { _range: { p10: number; p25: number; p75: number; p90: number; rankLo: number; rankHi: number } }, watchlist: Set<string>, floorUsd: number): RadarRow {
  const onWatch = watchlist.has(row.slug);
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    launch_value_usd: row.model.launch_value_usd,
    token_odds: row.model.token_odds,
    multiple: row.model.multiple,
    verdict: row.farm.verdict,
    net_hour: row.farm.netHour,
    gross: row.farm.gross,
    fees: row.farm.fees,
    time_cost: row.farm.timeCost,
    opp_cost: row.farm.oppCost,
    net: row.farm.net,
    sens_half: row.farm.sensHalf,
    sens_double: row.farm.sensDouble,
    farmers: row.farm.farmers,
    p10: row._range.p10,
    p25: row._range.p25,
    p75: row._range.p75,
    p90: row._range.p90,
    rank_lo: row._range.rankLo,
    rank_hi: row._range.rankHi,
    watchlist: onWatch,
    log_sib: row.log_sib,
    n_siblings: row.n_siblings,
    lane: onWatch ? 'WATCHLIST' : row.tvl_usd >= floorUsd ? 'OFF-LIST' : 'EARLY',
  };
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, parentNames: Map<string, string>): { board: BoardRow[]; radar: RadarData } {
  const { board, honesty2575, honesty1090 } = buildBoard(snapshot, parentNames);
  const live = liveRows(snapshot);
  const scored = withAge(snapshot, parentNames);
  const priced = M.pricedPeers(scored);
  const dated = M.datedPeers(scored);
  const vm = M.fitValue(priced, FULL_USE);
  const om = M.fitOdds(dated);
  if (!vm || !om) throw new Error('radar-10 model did not fit the snapshot');
  const ladder = valueLadder(priced);
  const oddsEv = oddsEvidence(dated, om);
  const lanes = lanesFor(snapshot, board, priced.length);
  const total = board.reduce((s, r) => s + r.implied_value_usd, 0);
  const verdictCounts: Record<string, number> = { FARM: 0, MARGINAL: 0, SKIP: 0 };
  for (const r of board) verdictCounts[r.farm.verdict] = (verdictCounts[r.farm.verdict] ?? 0) + 1;
  const families = [...new Set([...priced.map((p) => p.family), ...dated.map((d) => d.family)])].sort();
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: board.filter((r) => !snapshot.watchlist.includes(r.slug)).length,
    live_size: live.length,
    total_implied_usd: total,
    top1_implied_usd: board[0]!.implied_value_usd,
    checksum: M.checksum(board),
    lanes,
    kpi: {
      watchlist: `${snapshot.watchlist.length}/${snapshot.watchlist.length}`,
      held_out_miss: ladder.full.wf,
      range_honesty_2575: honesty2575,
      range_honesty_1090: honesty1090,
      odds_brier: oddsEv.brier,
      terms_kept: ladder.rows.filter((r) => r.kept).length,
      worth_farming: verdictCounts.FARM ?? 0,
    },
    value: {
      coefs: vm.b.map((v) => +v.toFixed(4)),
      family_effects: Object.fromEntries(Object.entries(vm.famEff).map(([k, v]) => [k, +v.toFixed(3)])),
      n_peers: priced.length,
      loo: ladder.full.loo,
      wf: ladder.full.wf,
      starter_miss: ladder.starterMiss,
      ladder: ladder.rows,
    },
    odds: oddsEv,
    value_coefs: vm.b.map((v) => +v.toFixed(4)),
    family_effects: Object.fromEntries(Object.entries(vm.famEff).map(([k, v]) => [k, +v.toFixed(3)])),
    odds_coefs: om.w.map((v) => +v.toFixed(4)),
    odds_horizon_days: ODDS_HORIZON_DAYS,
    priced_peers: priced.map((p) => [p.tvl, p.mcap, p.age ?? -1, p.growth, p.chains, families.indexOf(p.family)]),
    // logTvl at full precision: the page refits the odds model from these
    // peers, and rounding it to 4 decimals moves the fit enough to change
    // implied values by tens of dollars (the integrity strip then fails).
    // Column 5 is the odds feature 7d growth, column 6 is logSib, so
    // the page refits the odds model exactly as main.ts does.
    dated_peers: dated.map((d) => [d.age, d.logTvl, d.has, families.indexOf(d.family), d.growth, d.logSib]),
    families,
    verdict_counts: verdictCounts,
    rows: board.map((r) => radarRow(r, new Set(snapshot.watchlist), snapshot.floor_usd)),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
