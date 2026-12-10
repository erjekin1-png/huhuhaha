// radar-10: one file for main.ts (Node) + dashboard. Deterministic.
// launch=tvl x fitted multiple; odds=H1095 (P(token in next 3y | no token yet).
// Farm: 5% pool, gas, time $20/hr, T-bill; FARM $25/hr.

function mulberry32(a) { return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function median(v) { if (!v.length) return null; const s = [...v].sort((a, b) => a - b), m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
function sigmoid(z) { return 1 / (1 + Math.exp(-z)); }
function ols(X, y) {
  const n = X.length, k = X[0].length;
  const A = Array.from({ length: k }, () => Array(k).fill(0)), b = Array(k).fill(0);
  for (let i = 0; i < n; i++) for (let a = 0; a < k; a++) { for (let c = 0; c < k; c++) A[a][c] += X[i][a] * X[i][c]; b[a] += X[i][a] * y[i]; }
  const M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < k; c++) { let p = c; for (let r = c + 1; r < k; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r; const t = M[c]; M[c] = M[p]; M[p] = t;
    if (Math.abs(M[c][c]) < 1e-12) return null;
    for (let r = 0; r < k; r++) { if (r === c) continue; const f = M[r][c] / M[c][c]; for (let j = c; j <= k; j++) M[r][j] -= f * M[c][j]; } }
  return M.map((r, i) => r[k] / r[i]);
}
function logitFit(X, y, iters) {
  const n = X.length, k = X[0].length, w = Array(k).fill(0);
  for (let it = 0; it < iters; it++) {
    const g = Array(k).fill(0);
    for (let i = 0; i < n; i++) { let z = 0; for (let j = 0; j < k; j++) z += w[j] * X[i][j]; const e = sigmoid(z) - y[i]; for (let j = 0; j < k; j++) g[j] += e * X[i][j]; }
    for (let j = 0; j < k; j++) w[j] -= (0.8 * g[j]) / n;
  }
  return w;
}
function familyOf(cat) {
  const c = (cat || '').toLowerCase();
  if (/lend|cdp|collateral/.test(c)) return 'Lending';
  if (/dex|leveraged farm/.test(c)) return 'DEX';
  if (/yield|farm|aggregator|liquidity manager/.test(c)) return 'Yield';
  if (/bridge|cross chain/.test(c)) return 'Bridge';
  if (/stak/.test(c)) return 'Staking';
  if (/perpetual|derivative|options|synthetic|basis trad/.test(c)) return 'Derivatives';
  if (/stable|rwa|reserve|dual-token/.test(c)) return 'Stable/RWA';
  if (/prediction|insurance|payment|launchpad|governance|indexes|dor|otc|nft|privacy|token locker/.test(c)) return 'Other services';
  if (/chain|btc/.test(c)) return 'Chain/BTC';
  if (/cex|cedefi|crypto card|onchain capital|risk curators/.test(c)) return 'CeFi/Curators';
  if (/ai/.test(c)) return 'AI';
  return 'Other';
}
function txCost(chain) {
  const c = (chain || '').toLowerCase();
  if (c.includes('ethereum')) return 3.5;
  if (c.includes('solana')) return 0.01;
  if (/arbitrum|optimism|base|zksync|linea|scroll|mode|blast|mantle|ink|soneium|unichain|world chain|abstract|zora|op_bnb|boba/.test(c)) return 0.15;
  if (/polygon|binance|avalanche|fantom|celo|gnosis|xdai|cronos|klaytn|tron|bsc/.test(c)) return 0.05;
  if (/bitcoin|bitlayer|merlin|bob|rootstock|rsk/.test(c)) return 0.5;
  return 0.25;
}
const SHRINK_K = 5, MULT_MIN = 0.01, MULT_MAX = 5.0, UNKNOWN_AGE = 365;
const AIRDROP_SHARE = 0.05, TIME_RATE = 20, TBILL = 0.04, BOOT_N = 200, BOOT_SEED = 20261204;
const PLAN_CAPITAL = 10000, FARM_MIN_HOUR = 25;
const ODDS_HORIZON_DAYS = 1095;
// House rule (competition.yaml:206).
const HOUSE_EXCL = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
const EXCH_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;
function hasToken(p) { return p.mcap_usd !== null || p.gecko_id !== null || p.symbol !== null; }
function isRankablePeer(p) {
  if (hasToken(p)) return false;
  if (p.category !== null && HOUSE_EXCL.has(p.category)) return false;
  if (VERSIONED.test(p.name) || WRAPPED_WORD.test(p.name) || EXCH_PREFIX.test(p.name)) return false;
  return true;
}
function pricedPeers(ps) { return ps.filter(p => p.mcap_usd > 0 && p.tvl_usd > 0 && p.listed_at).map(p => ({ tvl: p.tvl_usd, mcap: p.mcap_usd, age: p.age_days, growth: p.change_7d ?? 0, chains: p.chains.length, family: familyOf(p.category) })); }
// Only the 518 rankable-or-tokened train the odds. logSib: log(1 + the
// number of snapshot protocols sharing the protocol's DefiLlama parent;
// 0 when it has none (drakewell and marginfi-lst, absent from the capture,
// imputed 0).
function datedPeers(ps) { return ps.filter(p => p.listed_at).filter(p => hasToken(p) || isRankablePeer(p)).map(p => ({ age: p.age_days, logTvl: Math.log(Math.max(p.tvl_usd, 1)), has: hasToken(p) ? 1 : 0, family: familyOf(p.category), growth: p.change_7d ?? 0, logSib: p.logSib ?? 0, nSib: p.nSib ?? 0 })); }
function valueFeats(peer, use) {
  const f = [1, Math.log(peer.tvl)];
  if (use.growth) f.push(peer.growth / 100);
  if (use.chains) f.push(peer.chains);
  if (use.tvl2) f.push((Math.log(peer.tvl) ** 2) / 100);
  if (use.age) f.push(Math.log(Math.max(peer.age, 1)));
  if (use.noise) f.push(peer.noise / 100);
  return f;
}
// Fit log(mcap/TVL); family effect shrunk n/(n+5). catK2 held.
function fitValue(peers, use) {
  const y = peers.map(p => Math.log(p.mcap / p.tvl));
  const X = peers.map(p => valueFeats(p, use));
  const b = ols(X, y);
  if (!b) return null;
  const res = {};
  peers.forEach((p, i) => { const pred = X[i].reduce((s, v, k) => s + v * b[k], 0); const r = res[p.family] || (res[p.family] = { s: 0, n: 0 }); r.s += y[i] - pred; r.n++; });
  const famEff = {};
  for (const f of Object.keys(res)) famEff[f] = (res[f].s / res[f].n) * (res[f].n / (res[f].n + SHRINK_K));
  return { b, famEff, use: { ...use } };
}
function predictLogRatio(p, vm) {
  const peer = { tvl: p.tvl_usd, growth: p.change_7d ?? 0, chains: p.chains.length, age: p.age_days ?? UNKNOWN_AGE, noise: 0 };
  const f = valueFeats(peer, vm.use);
  let v = f.reduce((s, x, k) => s + x * vm.b[k], 0);
  if (vm.use.family) v += vm.famEff[familyOf(p.category)] || 0;
  return v;
}
function predictMultiple(p, vm) { return Math.min(MULT_MAX, Math.max(MULT_MIN, Math.exp(predictLogRatio(p, vm)))); }
function famRateMap(dated, baseRate) {
  const fams = {};
  for (const d of dated) { const r = fams[d.family] || (fams[d.family] = { has: 0, n: 0 }); r.has += d.has; r.n++; }
  const map = {};
  for (const f of Object.keys(fams)) map[f] = (fams[f].has + SHRINK_K * baseRate) / (fams[f].n + SHRINK_K);
  return map;
}
// Logit on 518 peers; off-list rejected. logSib kept: it lowers Brier
// on every held-out fold — see the odds ladder.
function fitOdds(dated) {
  const y = dated.map(d => d.has);
  const baseRate = y.reduce((s, v) => s + v, 0) / y.length;
  const famRate = famRateMap(dated, baseRate);
  const X = dated.map(d => [1, d.logTvl - 17, d.age / 365, famRate[d.family] ?? baseRate, (d.growth ?? 0) / 100, d.logSib ?? 0]);
  const w = logitFit(X, y, 1200);
  const aMax = Math.max(...dated.map(d => d.age));
  return { w, aMax, baseRate: +baseRate.toFixed(3), n: dated.length, famRate };
}
function tokenProbAt(p, om, ageDays) { return sigmoid(om.w[0] + om.w[1] * (Math.log(Math.max(p.tvl_usd, 1)) - 17) + om.w[2] * (ageDays / 365) + om.w[3] * (om.famRate[familyOf(p.category)] ?? om.baseRate) + om.w[4] * ((p.change_7d ?? 0) / 100) + om.w[5] * (p.logSib ?? 0)); }
// H1095: fixed horizon, so odds rise with age. Same logit fit as before.
function predictOdds(p, om) {
  const a = p.age_days ?? UNKNOWN_AGE;
  const odds = (tokenProbAt(p, om, a + ODDS_HORIZON_DAYS) - tokenProbAt(p, om, a)) / Math.max(1e-9, 1 - tokenProbAt(p, om, a));
  return Math.min(0.99, Math.max(0.01, odds));
}
function farmPlan(p, age) {
  const chain = p.chains.length ? p.chains[0] : 'its main chain';
  const gas = txCost(chain);
  const capital = PLAN_CAPITAL;
  const hold = age === null || age === undefined ? 30 : age < 180 ? 60 : age < 365 ? 45 : 30;
  const c = (p.category || '').toLowerCase(), name = p.name;
  let core;
  if (/lend|cdp|collateral/.test(c)) core = 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ' and keep the position open';
  else if (/dex|yield|leveraged farm/.test(c)) core = 'Provide $' + capital + ' of liquidity to ' + name + "'s main pool on " + chain + ' and keep the position open';
  else if (/bridge|cross chain/.test(c)) core = 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ' and use the bridged funds in its app';
  else if (/staking|restak/.test(c)) core = "Stake $" + capital + " of the chain's staking asset through " + name + ' and keep the receipt';
  else if (/perpetual|derivative/.test(c)) core = 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small hedge';
  else if (/prediction/.test(c)) core = 'Fund $' + capital + ' and place one market position on ' + name;
  else if (/curator|allocator|risk/.test(c)) core = 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and keep the shares';
  else if (/stable/.test(c)) core = 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain;
  else if (/rwa/.test(c)) core = "Mint $" + capital + " of the protocol's yield asset on " + chain + ' and hold it';
  else if (/insurance/.test(c)) core = 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy';
  else if (/payment/.test(c)) core = 'Route $' + capital + ' of payments through ' + name + ' on ' + chain + ' and keep the flow active';
  else if (/chain/.test(c)) core = 'Use $' + capital + " of the chain's native asset in " + name + ' on ' + chain + ' and keep the position open';
  else core = 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open';
  const weekly = core.replace(/^(Provide|Supply|Deposit|Bridge|Stake|Fund|Mint|Buy|Route|Use)/, 'Add a small');
  const steps = [
    { day: 0, phase: 'SETUP', text: 'Use a fresh wallet that holds only the funds you plan to farm on ' + name + ', and keep its seed phrase offline.', cost: +gas.toFixed(2), min: 5, tx: 1 },
    { day: 0, phase: 'VERIFY', text: 'Open the official ' + name + ' docs and points page on ' + chain + ' and confirm the farm is live before you move any funds.', cost: 0, min: 10, tx: 0 },
    { day: 0, phase: 'FUND', text: core, cost: +(gas * 2).toFixed(2), min: 15, tx: 2 },
    { day: 1, phase: 'RISK', text: 'Check the ' + name + ' position after one day and set a reminder to hold it for ' + hold + ' days, the window this protocol needs to count the activity.', cost: +gas.toFixed(2), min: 10, tx: 1 },
    { day: 2, phase: 'CORE', text: weekly + ' on ' + chain + ' so the wallet shows steady activity on ' + name + '.', cost: +gas.toFixed(2), min: 10, tx: 1 },
    { day: 7, phase: 'DEEPEN', text: 'Add a small top-up to your ' + name + ' position on ' + chain + ' or rebalance it, and record the new transaction in your farm log.', cost: +gas.toFixed(2), min: 10, tx: 1 },
    { day: 7, phase: 'CADENCE', text: 'Every week, repeat one small action on ' + name + ' — a swap, a top-up or a vote — for the full ' + hold + '-day hold.', cost: +(gas * 4).toFixed(2), min: 40, tx: 4 },
    { day: 7, phase: 'WATCH', text: 'Each week, check the ' + name + ' points balance on ' + chain + ' and watch for new quests before they close.', cost: 0, min: 20, tx: 0 },
    { day: hold, phase: 'EXIT', text: 'On day ' + hold + ', claim only from the link the ' + name + ' points page publishes, then withdraw the position.', cost: +(gas * 2).toFixed(2), min: 15, tx: 2 },
    { day: hold, phase: 'RECORD', text: 'Write the ' + name + ' wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.', cost: 0, min: 5, tx: 0 },
  ];
  return { steps, capital, hold, gas, chain };
}
function farmStepStrings(p, age) {
  return farmPlan(p, age).steps.map(s => {
    let str = 'Day ' + s.day + ' · ' + s.phase + ' — ' + s.text + ' Cost: $' + s.cost.toFixed(2) + ' · Time: ' + s.min + ' min · ' + s.tx + ' tx.';
    if (str.length > 600) str = str.slice(0, 596) + '...';
    if (str.length < 20) str += ' Hold the position and check the protocol page.';
    return str;
  });
}
function farmVerdict(p, launchValue, plan) {
  const farmers = Math.min(100000, Math.max(25, Math.round(p.tvl_usd / 10000)));
  const pool = AIRDROP_SHARE * launchValue;
  const gross = pool / farmers;
  const fees = plan.steps.reduce((s, x) => s + x.cost, 0);
  const hours = plan.steps.reduce((s, x) => s + x.min, 0) / 60;
  const timeCost = hours * TIME_RATE;
  const oppCost = plan.capital * TBILL * (plan.hold / 365);
  const net = gross - fees - timeCost - oppCost;
  const netHour = hours > 0 ? net / hours : net;
  const verdict = netHour >= FARM_MIN_HOUR ? 'FARM' : netHour >= 0 ? 'MARGINAL' : 'SKIP';
  const sens = f => { const n2 = (pool * f) / farmers - fees - timeCost - oppCost; return +(hours > 0 ? n2 / hours : n2).toFixed(1); };
  return { verdict, farmers, pool: Math.round(pool), gross: +gross.toFixed(2), fees: +fees.toFixed(2), hours: +hours.toFixed(1), timeCost: +timeCost.toFixed(2), oppCost: +oppCost.toFixed(2), net: +net.toFixed(2), netHour: +netHour.toFixed(1), sensHalf: sens(0.5), sensDouble: sens(2) };
}
function checksum(board) {
  let h = 0x811c9dc5;
  for (const r of board) { const s = r.slug + ':' + r.implied_value_usd + ';'; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } }
  return ('0000000' + (h >>> 0).toString(16)).slice(-8);
}
function r4(n) { return Math.round(n * 1e4) / 1e4; }
globalThis.MODEL = {
  MODEL_VERSION: 'radar-10', familyOf, txCost, median, mulberry32, ols, logitFit, sigmoid,
  pricedPeers, datedPeers, fitValue, predictLogRatio, predictMultiple, fitOdds, tokenProbAt, predictOdds,
  farmPlan, farmStepStrings, farmVerdict, checksum, r4,
  SHRINK_K, MULT_MIN, MULT_MAX, UNKNOWN_AGE, AIRDROP_SHARE, TIME_RATE, TBILL, BOOT_N, BOOT_SEED,
  PLAN_CAPITAL, FARM_MIN_HOUR,
};
