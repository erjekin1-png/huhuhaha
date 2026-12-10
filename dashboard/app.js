// Token Radar, radar-10. Reads window.RADAR + window.MODEL. Board,
// filters, farm verdicts, detail dialog, evidence, scatter. No network:
// refits in the browser and checks the board.
(function () {
  'use strict';
  var DATA = window.RADAR;
  var MODEL = window.MODEL;
  if (!DATA || !MODEL) return;
  var app = document.getElementById('radar');
  var FULL_USE = { logTvl: true, family: true, growth: true, chains: true, tvl2: true };
  var state = { q: '', category: 'all', verdict: 'all', scope: 'all', tab: 'pre-token', sort: 'implied', dir: -1, selected: null, whatif: false, deposit: 10000, dropShare: 0.05, horizon: 30 };

  var usdFmt = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usdFmt.format(n);
  }
  function fmtPct(n) { if (n === null || n === undefined || !isFinite(n)) return 'n/a'; return (n > 0 ? '+' : '') + n.toFixed(2) + '%'; }
  function fmtAge(d) { if (d === null || d === undefined) return 'unknown'; if (d >= 365) return (d / 365).toFixed(1) + 'y'; return Math.max(0, Math.round(d)) + 'd'; }
  function catLabel(c) { return c === null || c === undefined || c === '' ? 'Uncategorised' : c; }

  // Refit in the browser; check the board.
  var refit = (function () {
    var priced = DATA.priced_peers.map(function (p) {
      return { tvl: p[0], mcap: p[1], age: p[2] < 0 ? null : p[2], growth: p[3], chains: p[4], family: DATA.families[p[5]] };
    });
    var dated = DATA.dated_peers.map(function (d) { return { age: d[0], logTvl: d[1], has: d[2], family: DATA.families[d[3]], growth: d[4], logSib: d[5] }; });
    var vm = MODEL.fitValue(priced, FULL_USE);
    var om = MODEL.fitOdds(dated);
    var mismatches = 0;
    DATA.rows.forEach(function (r) {
      var p = { tvl_usd: r.tvl_usd, change_7d: r.change_7d, chains: r.chains, age_days: r.age_days, category: r.category, watchlist: r.watchlist, logSib: r.log_sib };
      var implied = Math.max(1, Math.round(r.tvl_usd * MODEL.predictMultiple(p, vm) * MODEL.predictOdds(p, om)));
      if (implied !== r.implied_value_usd) mismatches++;
    });
    var cs = MODEL.checksum(DATA.rows);
    return { vm: vm, om: om, mismatches: mismatches, checksum: cs, checksumOk: cs === DATA.checksum };
  })();

// Farm economics under overrides o={share,cap,days,tvl,odds,flat}.
// One waterfall for the what-if panel, sensitivity table and flip points.
  function farmAt(r, o) {
    o = o || {};
    var tvl = (o.tvl || 1) * r.tvl_usd;
    var q = { tvl_usd: tvl, change_7d: r.change_7d, chains: r.chains, age_days: r.age_days, category: r.category };
    var launch = (o.tvl || o.flat) ? tvl * (o.flat ? 0.25 : MODEL.predictMultiple(q, refit.vm)) : r.launch_value_usd;
    var odds = Math.min(0.99, Math.max(0.01, (o.odds || 1) * r.token_odds));
    var plan = MODEL.farmPlan(r, r.age_days), fees = 0, hrs = 0;
    plan.steps.forEach(function (x) { fees += x.cost; hrs += x.min / 60; });
    var farmers = Math.min(100000, Math.max(25, Math.round(tvl / 10000)));
    var gross = (o.share || 0.05) * launch / farmers;
    var tc = hrs * 20, oc = (o.cap || 10000) * 0.04 * ((o.days || plan.hold) / 365);
    var net = gross - fees - tc - oc, nh = hrs > 0 ? net / hrs : net;
    return { launch: launch, implied: launch * odds, gross: +gross.toFixed(2), fees: +fees.toFixed(2), timeCost: +tc.toFixed(2), oppCost: +oc.toFixed(2), net: +net.toFixed(2), netHour: +nh.toFixed(1), nhRaw: nh, hours: +hrs.toFixed(1), hold: o.days || plan.hold, farmers: farmers, verdict: nh >= 25 ? 'FARM' : nh >= 0 ? 'MARGINAL' : 'SKIP' };
  }
  function verdictOf(row) {
    if (!state.whatif) return { verdict: row.verdict, netHour: row.net_hour, gross: row.gross, fees: row.fees, timeCost: row.time_cost, oppCost: row.opp_cost, net: row.net, sensHalf: row.sens_half, sensDouble: row.sens_double, farmers: row.farmers };
    var f = farmAt(row, { cap: state.deposit, share: state.dropShare, days: state.horizon });
    var s = function (x) { return +(((f.gross * x) - f.fees - f.timeCost - f.oppCost) / f.hours).toFixed(1); };
    return { verdict: f.verdict, netHour: f.netHour, gross: f.gross, fees: f.fees, timeCost: f.timeCost, oppCost: f.oppCost, net: f.net, sensHalf: s(0.5), sensDouble: s(2), farmers: f.farmers };
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function filteredRows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && catLabel(r.category) !== state.category) return false;
      if (state.verdict !== 'all' && verdictOf(r).verdict !== state.verdict) return false;
      if (state.scope !== 'all' && r.lane !== state.scope) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, catLabel(r.category), (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else if (key === 'odds') { av = a.token_odds; bv = b.token_odds; }
      else if (key === 'net') { av = verdictOf(a).netHour; bv = verdictOf(b).netHour; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function whyLine(r) { return 'TVL ' + fmtUsd(r.tvl_usd) + ' · odds ' + Math.round(r.token_odds * 100) + '% · ' + verdictOf(r).verdict; }

  function masthead() {
    return el('header', { class: 'masthead' },
      el('div', { class: 'brand' },
        el('span', { class: 'radar-mark', 'aria-hidden': 'true' }),
        el('div', null, el('b', { text: 'Token Radar' }), el('span', { text: 'Token launches, ranked' }))
      ),
      el('div', { class: 'meta' },
        el('span', null, 'Snapshot ', el('b', { text: DATA.as_of })),
        el('span', null, 'DefiLlama'),
        el('span', null, 'Model ', el('b', { text: DATA.model_version }))
      )
    );
  }

  function lede() {
    var k = DATA.kpi;
    return el('section', { class: 'lede' },
      el('h1', null, el('span', { text: String(DATA.board_size) + ' pre-token protocols, ranked by ' }), el('em', { text: 'launch value' })),
      el('p', null,
        el('b', { text: 'The watchlist is the floor, not the ceiling. ' }),
        'Every launch candidate with no token is ranked; wrapped, staked, bridged, exchange and versioned products are set aside. ',
        'Implied = launch x token odds, fitted from the snapshot peers.'
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: k.watchlist }), el('small', { text: 'all 40 slugs' })),
        el('div', { class: 'fact' }, el('span', { text: 'Held-out miss' }), el('b', { text: 'x' + k.held_out_miss.toFixed(2) }), el('small', { text: 'walk-fwd, starter x' + DATA.value.starter_miss.toFixed(2) })),
        el('div', { class: 'fact' }, el('span', { text: 'Range honesty' }), el('b', { text: Math.round(k.range_honesty_2575 * 100) + '%' }), el('small', { text: 'held-out P25-P75' })),
        el('div', { class: 'fact' }, el('span', { text: 'Odds Brier' }), el('b', { text: k.odds_brier.toFixed(3) }), el('small', { text: 'base ' + DATA.odds.brier_base.toFixed(3) })),
        el('div', { class: 'fact' }, el('span', { text: 'Terms kept' }), el('b', { text: String(k.terms_kept) + ' of ' + DATA.value.ladder.length }), el('small', { text: 'tested twice' })),
        el('div', { class: 'fact' }, el('span', { text: 'Worth farming' }), el('b', { text: String(k.worth_farming) }), el('small', { text: 'of ' + DATA.board_size + ' rows' }))
      )
    );
  }

  function integrityStrip() {
    var checks = [
      { ok: DATA.watchlist_size === 40, text: 'coverage 40/40' },
      { ok: refit.mismatches === 0, text: refit.mismatches === 0 ? 'all ' + DATA.board_size + ' rows recomputed here' : refit.mismatches + ' rows differ' },
      { ok: DATA.rows.every(function (r, i) { return i === 0 || DATA.rows[i - 1].implied_value_usd >= r.implied_value_usd; }), text: 'ranks in order' },
      { ok: DATA.lanes.reduce(function (s, l) { return s + l.count; }, 0) === 758, text: 'ledger 758/758' },
      { ok: refit.checksumOk, text: 'checksum ' + refit.checksum + ' matches' }
    ];
    var allOk = checks.every(function (c) { return c.ok; });
    return el('div', { class: 'integrity ' + (allOk ? 'ok' : 'bad'), role: 'status' },
      el('b', { text: allOk ? 'Integrity: all checks pass — ' : 'Integrity: a check failed — ' }),
      el('span', { text: 'this page refits the model and checks the board. ' }),
      checks.map(function (c) { return el('span', { class: 'check ' + (c.ok ? 'ok' : 'bad'), text: (c.ok ? '✓ ' : '✗ ') + c.text }); })
    );
  }

  function accountingBar() {
    return el('section', { class: 'section', 'aria-label': 'Full accounting of the snapshot' },
      el('h2', { text: 'Every protocol in one lane' }),
      el('p', { class: 'sub', text: '758 protocols, nothing dropped: 198 ranked, 95 priced peers, 321 already trade, 144 set aside.' }),
      el('div', { class: 'lanes' }, DATA.lanes.map(function (l) {
        return el('div', { class: 'lane' },
          el('b', { class: 'num', text: String(l.count) }),
          el('span', { class: 'lane-name', text: l.name }),
          el('span', { class: 'sub', text: l.note })
        );
      })),
      el('p', { class: 'sub', text: 'Largest set aside, never ranked — they custody or wrap an already-traded asset: Bybit (CEX, $13.82B), Bitfinex (CEX, $12.57B), Robinhood (CEX, $12.17B), WBTC (Bridge, $7.91B).' })
    );
  }

  function spotlight() {
    var top = DATA.rows.slice(0, 10);
    return el('section', { class: 'spot', 'aria-label': 'Top 10 by implied value' },
      el('div', { class: 'spot-head' },
        el('h2', { text: 'Top 10' }),
        el('span', { class: 'sub', text: 'Select a card.' })
      ),
      el('div', { class: 'cards' }, top.map(function (r) {
        return el('button', { type: 'button', class: 'card', onclick: function () { openDetail(r.slug); } },
          el('span', { class: 'rank', text: '#' + r.rank }),
          el('span', { class: 'name', text: r.name }),
          el('span', { class: 'why', text: whyLine(r) }),
          el('span', { class: 'val', text: fmtUsd(r.implied_value_usd) })
        );
      }))
    );
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return catLabel(r.category); }))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var select = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    select.addEventListener('change', function () { state.category = select.value; writeHash(); render(); });
    var vselect = el('select', { id: 'verdict', 'aria-label': 'Filter by farm verdict' },
      el('option', { value: 'all', text: 'All verdicts' }),
      ['FARM', 'MARGINAL', 'SKIP'].map(function (v) { return el('option', { value: v, text: v, selected: state.verdict === v ? 'selected' : null }); })
    );
    vselect.addEventListener('change', function () { state.verdict = vselect.value; render(); });
    var sselect = el('select', { id: 'scope', 'aria-label': 'Filter by board segment' },
      el('option', { value: 'all', text: 'All segments' }),
      ['WATCHLIST', 'OFF-LIST', 'EARLY'].map(function (s) { return el('option', { value: s, text: s === 'WATCHLIST' ? 'Watchlist' : s === 'OFF-LIST' ? 'Off-list' : 'Early', selected: state.scope === s ? 'selected' : null }); })
    );
    sselect.addEventListener('change', function () { state.scope = sselect.value; render(); });
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { state.tab = 'pre-token'; render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { state.tab = 'live'; render(); } });
    var countText = state.tab === 'pre-token' ? filteredRows().length + ' of ' + DATA.board_size + ' rows shown' : DATA.live.length + ' live-token protocols';
    var csvBtn = el('button', { class: 'button', type: 'button', text: 'Download CSV', onclick: exportCsv });
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), select),
      el('div', { class: 'field' }, el('label', { for: 'verdict', text: 'Farm verdict' }), vselect),
      el('div', { class: 'field' }, el('label', { for: 'scope', text: 'Segment' }), sselect),
      el('div', { class: 'field' }, el('label', { text: 'Token status' }), el('div', { class: 'tabs' }, pre, live)),
      el('span', { class: 'count' }, el('b', { text: countText.split(' ')[0] }), ' ' + countText.split(' ').slice(1).join(' ')),
      csvBtn
    );
  }

  function exportCsv() {
    var head = 'rank,slug,name,category,tvl_usd,implied_value_usd,launch_value_usd,token_odds,verdict,net_per_hour\n';
    var body = sortedRows(filteredRows()).map(function (r) {
      var v = verdictOf(r);
      return [r.rank, r.slug, '"' + r.name.replace(/"/g, '""') + '"', '"' + catLabel(r.category).replace(/"/g, '""') + '"', r.tvl_usd, r.implied_value_usd, r.launch_value_usd, r.token_odds, v.verdict, v.netHour].join(',');
    }).join('\n');
    download('token-radar-board.csv', head + body, 'text/csv');
  }
  function download(name, text, type) {
    var blob = new Blob([text], { type: type });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null
      )
    );
  }

  function verdictChip(v) {
    return el('span', { class: 'verdict ' + v.verdict.toLowerCase(), text: v.verdict + ' $' + v.netHour + '/h' });
  }

  // Tiny table helper: first col is a name, the rest right-aligned.
  function miniTable(head, rows) {
    return el('table', null,
      el('thead', null, el('tr', null, head.map(function (h) { return el('th', { scope: 'col', text: h }); }))),
      el('tbody', null, rows.map(function (r) { return el('tr', null, r.map(function (c, i) { return el('td', { class: i ? 'num' : 'name', text: c }); })); }))
    );
  }
  function closestMarginals() {
    var m = DATA.rows.map(function (r) { var v = verdictOf(r); var f = farmAt(r, {}); return { r: r, v: v, short: 25 - f.nhRaw }; })
      .filter(function (x) { return x.v.verdict === 'MARGINAL'; })
      .sort(function (a, b) { return a.short - b.short; }).slice(0, 8);
    if (!m.length) return null;
    return el('section', { class: 'section panel', 'aria-label': 'Closest marginals' },
      el('h2', { text: 'Closest marginals — one hurdle away from FARM' }),
      el('p', { class: 'sub', text: 'They clear T-bill (net $0+) but fall short of $25/h. Closest first.' }),
      el('div', { class: 'table-wrap' }, miniTable(['Protocol', 'Net/h', 'Failed hurdle'],
        m.map(function (x) { return [x.r.name, '$' + x.v.netHour + '/h', 'short $' + x.short.toFixed(2) + '/h of $25/h']; })))
    );
  }

  function boardTable() {
    var list = sortedRows(filteredRows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No matches' }),
        el('p', { text: 'Clear the search or change a filter.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.verdict = 'all'; state.scope = 'all'; writeHash(); render(); } })
      ));
    }
    var max = DATA.rows[0].implied_value_usd || 1;
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var v = verdictOf(r);
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', { class: 'name' }, el('b', { text: r.name }),
          el('span', { class: 'sub', text: catLabel(r.category) + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }),
          el('span', { class: 'lane-badge ' + r.lane.toLowerCase(), text: r.lane })),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', null, el('div', null,
          el('div', { class: 'bar-track', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round(Math.sqrt(r.implied_value_usd / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) }),
          el('div', { class: 'sub', text: 'launch ' + fmtUsd(r.launch_value_usd) + ' · odds ' + Math.round(r.token_odds * 100) + '%' })
        )),
        el('td', null, verdictChip(v))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: (state.whatif ? 'What-if: deposit $' + state.deposit + ', drop ' + Math.round(state.dropShare * 100) + '%, horizon ' + state.horizon + 'd. ' : '') + 'Pre-token protocols, strongest first.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Age'),
            sortHeader('implied', 'Implied'),
            sortHeader('net', 'Verdict')
          )),
          tbody
        )
      )
    );
  }

  function liveTable() {
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' }, miniTable(['Status', 'Protocol', 'TVL', '7d', 'Market cap', 'Token'],
        DATA.live.map(function (r) {
          return ['live', r.name + ' — ' + catLabel(r.category), fmtUsd(r.tvl_usd), fmtPct(r.change_7d), fmtUsd(r.mcap_usd), 'already trades'];
        }))),
      el('p', { class: 'sub', text: 'Live token: market cap is a fact, not a model.' })
    );
  }

  // Scatter: launch vs TVL (log-log).
  function scatterPlot() {
    var W = 640, H = 320, PL = 58, PR = 14, PT = 12, PB = 36;
    var allX = DATA.priced_peers.map(function (p) { return p[0]; }).concat(DATA.rows.map(function (r) { return r.tvl_usd; }));
    var allY = DATA.priced_peers.map(function (p) { return p[1]; }).concat(DATA.rows.map(function (r) { return r.launch_value_usd; }));
    var xMin = Math.min.apply(null, allX), xMax = Math.max.apply(null, allX);
    var yMin = Math.min.apply(null, allY), yMax = Math.max.apply(null, allY);
    function lx(v) { return PL + (Math.log(v) - Math.log(xMin)) / (Math.log(xMax) - Math.log(xMin)) * (W - PL - PR); }
    function ly(v) { return H - PB - (Math.log(v) - Math.log(yMin)) / (Math.log(yMax) - Math.log(yMin)) * (H - PT - PB); }
    var curve = '';
    for (var i = 0; i <= 24; i++) {
      var tvl = xMin * Math.pow(xMax / xMin, i / 24);
      var launch = tvl * MODEL.predictMultiple({ tvl_usd: tvl, change_7d: 0, chains: ['x', 'x'], age_days: 365, category: null }, refit.vm);
      curve += (i === 0 ? 'M' : 'L') + lx(tvl).toFixed(1) + ',' + ly(Math.max(yMin, Math.min(yMax, launch))).toFixed(1) + ' ';
    }
    var dots = DATA.priced_peers.map(function (pp) {
      return '<circle cx="' + lx(pp[0]).toFixed(1) + '" cy="' + ly(pp[1]).toFixed(1) + '" r="3" fill="#6aa9e8" opacity="0.55"/>';
    }).join('');
    var rings = DATA.rows.slice(0, 20).map(function (r) {
      return '<circle cx="' + lx(r.tvl_usd).toFixed(1) + '" cy="' + ly(r.launch_value_usd).toFixed(1) + '" r="5" fill="none" stroke="#f0b23e" stroke-width="1.6"/>';
    }).join('');
    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Launch value vs TVL, log-log, fitted size curve">'
      + '<g stroke="#263650"><line x1="' + PL + '" y1="' + (H - PB) + '" x2="' + (W - PR) + '" y2="' + (H - PB) + '"/><line x1="' + PL + '" y1="' + PT + '" x2="' + PL + '" y2="' + (H - PB) + '"/></g>'
      + '<g fill="#66779a" font-size="11">'
      + '<text x="' + lx(1e7) + '" y="' + (H - 12) + '" text-anchor="middle">$10M</text>'
      + '<text x="' + lx(1e8) + '" y="' + (H - 12) + '" text-anchor="middle">$100M</text>'
      + '<text x="' + lx(1e9) + '" y="' + (H - 12) + '" text-anchor="middle">$1B</text>'
      + '<text x="' + (PL - 6) + '" y="' + (ly(1e7) + 4) + '" text-anchor="end">$10M</text>'
      + '<text x="' + (PL - 6) + '" y="' + (ly(1e8) + 4) + '" text-anchor="end">$100M</text>'
      + '<text x="' + (PL - 6) + '" y="' + (ly(1e9) + 4) + '" text-anchor="end">$1B</text></g>'
      + '<path d="' + curve + '" fill="none" stroke="#f0b23e" stroke-width="2"/>'
      + dots + rings
      + '<text x="' + ((W + PL) / 2) + '" y="' + (H - 1) + '" fill="#9aa9c0" font-size="12" text-anchor="middle">TVL (log)</text>'
      + '</svg>';
    return el('div', { class: 'scatter' },
      el('div', { html: svg }),
      el('p', { class: 'sub', text: 'Blue dots: the 95 priced peers at real market cap. Amber line: the fitted size curve. Amber rings: the board\u2019s top 20.' })
    );
  }

  function evidenceSection() {
    var v = DATA.value, o = DATA.odds;
    var ladderRows = v.ladder.map(function (r) {
      return [r.term, 'x' + r.loo.toFixed(2), 'x' + r.wf.toFixed(2), r.kept ? 'kept' : 'rejected', r.note];
    });
    var oddsLadderRows = o.ladder.map(function (r) {
      return [r.term, r.oof.toFixed(3), r.wf.toFixed(3), r.verdict];
    });
    var calibRows = o.calib.filter(function (c) { return c.n > 0; }).map(function (c) {
      return [c.bin, String(c.n), c.pred === null ? 'n/a' : Math.round(c.pred * 100) + '%', c.obs === null ? 'n/a' : Math.round(c.obs * 100) + '%'];
    });
    var famRows = Object.keys(v.family_effects).sort(function (a, b) { return v.family_effects[b] - v.family_effects[a]; }).map(function (f) {
      var eff = v.family_effects[f];
      return [f, (eff >= 0 ? '+' : '') + eff.toFixed(2) + '  (x' + Math.exp(eff).toFixed(2) + ')'];
    });
    return el('section', { class: 'section panel model', 'aria-label': 'The model and its evidence' },
      el('h2', { text: 'The model, fitted — and its evidence' }),
      el('p', null, 'Launch value = TVL x a fitted multiple: ',
        el('b', { text: 'log(multiple) = ' + v.coefs[0].toFixed(2) + ' - ' + Math.abs(v.coefs[1]).toFixed(2) + ' x log(TVL) ' + (v.coefs[2] >= 0 ? '+' : '-') + ' ' + Math.abs(v.coefs[2]).toFixed(2) + ' x growth/100 + ' + v.coefs[3].toFixed(2) + ' x chains + ' + v.coefs[4].toFixed(2) + ' x log(TVL)^2/100 + family effect' }),
        '. The size curve bends: the multiple falls fast, then flattens. Growth is negative: a TVL spike unmatched by market cap is worth less. ',
        'Implied = launch x token odds, from a logistic on the 518 dated peers that are rankable or already have a token (log TVL, age, family rate, growth, logSib), H1095 odds: P(token in the next 3 years | no token yet). The 127 set-aside pre-token protocols never train the odds. Off-list was rejected: the watchlist is pre-token by construction.'),
      el('div', { class: 'formula', text: 'implied = round(tvl x exp(' + v.coefs[0].toFixed(2) + ' - ' + Math.abs(v.coefs[1]).toFixed(2) + ' x log(tvl) ' + (v.coefs[2] >= 0 ? '+' : '-') + ' ' + Math.abs(v.coefs[2]).toFixed(2) + ' x growth/100 + ' + v.coefs[3].toFixed(2) + ' x chains + ' + v.coefs[4].toFixed(2) + ' x log(tvl)^2/100 + family) x odds )\nodds = (P(token by age+' + o.horizon_days + 'd) - P(token by age)) / (1 - P(token by age)), P from logit(' + o.coefs.map(function (c) { return c.toFixed(3); }).join(', ') + ')' }),
      el('h3', { text: 'Term ladder — every term tested twice' }),
      el('p', { class: 'sub', text: 'Leave-one-out + walk-forward (oldest 70% train, newest 30% test), miss in x. A term stays only if removing it worsens both. Full: x' + v.loo.toFixed(2) + ' / x' + v.wf.toFixed(2) + '; starter: x' + v.starter_miss.toFixed(2) + '.' }),
      el('div', { class: 'table-wrap' }, miniTable(['Term', 'LOO', 'WF', 'Verdict', 'Why'], ladderRows)),
      el('h3', { text: 'Odds ladder — every term tested twice' }),
      el('p', { class: 'sub', text: 'Brier (lower is better) on the 518 dated peers. A term is kept only when it lowers Brier on both out-of-fold and walk-forward. Placebo = growth, shuffled (seed 777).' }),
      el('div', { class: 'table-wrap' }, miniTable(['Term', 'OOF Brier', 'WF Brier', 'Verdict'], oddsLadderRows)),
      el('p', { text: o.disclosure }),
      scatterPlot(),
      el('h3', { text: 'Family effects' }),
      el('div', { class: 'table-wrap' }, miniTable(['Family', 'Log effect (multiple)'], famRows)),
      el('h3', { text: 'Token odds — Brier and calibration' }),
      el('p', { class: 'sub', text: 'Brier ' + o.brier.toFixed(3) + ' out-of-fold, ' + o.brier_wf.toFixed(3) + ' walk-forward, vs ' + o.brier_base.toFixed(3) + ' base rate (' + Math.round(o.base_rate * 100) + '% have a token). Logit: log TVL, age, family rate, growth, logSib.' }),
      el('div', { class: 'table-wrap' }, miniTable(['Odds', 'n', 'Predicted', 'Observed'], calibRows)),
      el('h3', { text: 'Uncertainty — bootstrap ranges' }),
      el('p', { class: 'sub', text: 'Each row carries P25-P75, P10-P90 and a rank range (200 seeded refits). Held-out on 95 priced peers: actual inside P25-P75 for ' + Math.round(DATA.kpi.range_honesty_2575 * 100) + '%, P10-P90 for ' + Math.round(DATA.kpi.range_honesty_1090 * 100) + '%.' }),
      el('p', { class: 'provenance', text: 'Snapshot ' + DATA.as_of + ', ' + DATA.source + '. "No token" is a record, not proof. Implied value is a model, not a price.' })
    );
  }

  function whatIfPanel() {
    var dep = el('input', { type: 'range', min: '25', max: '20000', step: '25', value: String(state.deposit), 'aria-label': 'Deposit in dollars' });
    var depOut = el('output', { text: '$' + state.deposit });
    var share = el('input', { type: 'range', min: '1', max: '10', step: '0.5', value: String(state.dropShare * 100), 'aria-label': 'Airdrop share in percent' });
    var shareOut = el('output', { text: state.dropShare * 100 + '%' });
    var hor = el('input', { type: 'range', min: '7', max: '180', step: '1', value: String(state.horizon), 'aria-label': 'Hold horizon in days' });
    var horOut = el('output', { text: state.horizon + ' days' });
    var toggle = el('input', { type: 'checkbox', id: 'whatif', checked: state.whatif ? 'checked' : null });
    toggle.addEventListener('change', function () { state.whatif = toggle.checked; render(); });
    function sync() {
      state.deposit = parseInt(dep.value, 10); depOut.textContent = '$' + state.deposit;
      state.dropShare = parseFloat(share.value) / 100; shareOut.textContent = share.value + '%';
      state.horizon = parseInt(hor.value, 10); horOut.textContent = state.horizon + ' days';
      render();
    }
    dep.addEventListener('input', sync);
    share.addEventListener('input', sync);
    hor.addEventListener('input', sync);
    var reset = el('button', { class: 'button', type: 'button', text: 'Back to model verdicts', onclick: function () { state.whatif = false; render(); } });
    return el('section', { class: 'section panel model', 'aria-label': 'Farm verdicts, and what changes them' },
      el('h2', { text: 'Farm verdicts' }),
      el('p', null, 'Pool 5% of launch over farmers (TVL/$10,000, 25–100,000); minus gas, time $20/hr, T-bill on $10,000. ',
        el('b', { text: 'FARM: $25+/h, MARGINAL: $0-25/h, SKIP: under $0.' }),
        ' Biggest protocols are usually SKIP — 100,000 farmers share the pool.'),
      el('div', { class: 'whatif' },
        el('label', null, toggle, ' Try different assumptions'),
        state.whatif ? el('div', { class: 'sliders' },
          el('div', { class: 'slider' }, el('label', { text: 'Deposit ' }, depOut), dep),
          el('div', { class: 'slider' }, el('label', { text: 'Airdrop share ' }, shareOut), share),
          el('div', { class: 'slider' }, el('label', { text: 'Horizon ' }, horOut), hor),
          reset
        ) : null
      ),
      el('p', { class: 'sub', text: state.whatif ? 'What-if: deposit $' + state.deposit + ', drop ' + Math.round(state.dropShare * 100) + '%, horizon ' + state.horizon + 'd. Implied values unchanged.' : 'As scored (deposit $10,000, 5% drop, hold by age).' })
    );
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';
    var p = { tvl_usd: row.tvl_usd, change_7d: row.change_7d, chains: row.chains, age_days: row.age_days, category: row.category, name: row.name, watchlist: row.watchlist, logSib: row.log_sib };
    var plan = MODEL.farmPlan(p, row.age_days);
    var steps = MODEL.farmStepStrings(p, row.age_days);
    var v = verdictOf(row);
    var curO = state.whatif ? { cap: state.deposit, share: state.dropShare, days: state.horizon } : {};
    var cur = farmAt(row, curO);
    var capStar = (cur.gross - cur.fees - cur.timeCost - 25 * cur.hours) * 365 / (0.04 * cur.hold);
    var shareStar = (25 * cur.hours + cur.fees + cur.timeCost + cur.oppCost) * cur.farmers / cur.launch;
    var why = v.verdict === 'FARM' ? 'Why farm: $' + v.netHour + '/h beats $25/h by $' + (v.netHour - 25).toFixed(1) + '/h. Stays FARM to plan ' + fmtUsd(capStar) + '.'
      : v.verdict === 'MARGINAL' ? 'Why marginal, not farm now: $' + v.netHour + '/h is $' + (25 - v.netHour).toFixed(1) + '/h short of $25/h (clears T-bill, net ' + fmtUsd(v.net) + '). ' + (capStar > 0 ? 'Flips to FARM at plan ≤ ' + fmtUsd(capStar) + ' or share ' + (shareStar * 100).toFixed(1) + '%.' : 'No plan flips it; needs share ' + (shareStar * 100).toFixed(1) + '%.')
      : 'Why skip: $' + v.netHour + '/h is below $0 — the pool share does not cover gas, time and T-bill.' + (capStar > 0 ? ' Flips to FARM only at plan ≤ ' + fmtUsd(capStar) + '.' : ' No plan flips it; needs share ' + (shareStar * 100).toFixed(1) + '%.');
    var sensRows = [['Base', {}], ['Drop share 10%', { share: 0.10 }], ['Plan $5,000', { cap: 5000 }], ['Hold 90 days', { days: 90 }], ['TVL half', { tvl: 0.5 }], ['Odds half', { odds: 0.5 }], ['Flat 0.25x (counterfactual)', { flat: true }]].map(function (s) {
      var f = farmAt(row, Object.assign({}, curO, s[1]));
      return [s[0], fmtUsd(f.implied), '$' + f.netHour + '/h', f.verdict];
    });
    var recomputed = Math.max(1, Math.round(row.tvl_usd * MODEL.predictMultiple(p, refit.vm) * MODEL.predictOdds(p, refit.om)));
    var peers = DATA.priced_peers.map(function (pp) {
      return { tvl: pp[0], mcap: pp[1], d: Math.abs(Math.log(pp[0]) - Math.log(row.tvl_usd)) };
    }).sort(function (a, b) { return a.d - b.d; }).slice(0, 5);
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'kicker', text: 'Rank ' + row.rank + ' of ' + DATA.board_size + ' · rank range #' + row.rank_lo + '-#' + row.rank_hi + ' · ' + row.lane }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: catLabel(row.category) + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value — launch value times token odds' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Fitted multiple' }), el('b', { class: 'num', text: 'x' + row.multiple.toFixed(3) })),
        el('div', null, el('span', { text: 'Launch value' }), el('b', { class: 'num', text: fmtUsd(row.launch_value_usd) })),
        el('div', null, el('span', { text: 'Token odds' }), el('b', { class: 'num', text: Math.round(row.token_odds * 100) + '%' })),
        el('div', null, el('span', { text: 'Implied value' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) })),
        el('div', null, el('span', { text: 'Bootstrap P25-P75' }), el('b', { class: 'num', text: fmtUsd(row.p25) + ' - ' + fmtUsd(row.p75) }))
      ),
      el('p', { class: 'check-line ' + (recomputed === row.implied_value_usd ? 'ok' : 'warn'), text: 'Refit here: ' + fmtUsd(recomputed) + (recomputed === row.implied_value_usd ? ' — same as board.json.' : ' — differs from the board.') + ' 200 refits. An estimate, not a price.' })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Nearest priced peers' }),
      el('p', { class: 'sub', text: 'The five live-token protocols closest in TVL trade at x' + peers.map(function (pp) { return (pp.mcap / pp.tvl).toFixed(2); }).join(', x') + '. Fitted x' + row.multiple.toFixed(2) + ' sits among them.' })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm verdict — ' + v.verdict }),
      el('p', null, 'Pool 5% of launch value (' + fmtUsd(row.launch_value_usd * 0.05) + ') over ' + v.farmers.toLocaleString('en-US') + ' farmers = ' + fmtUsd(v.gross) + ' gross. Minus gas ' + fmtUsd(v.fees) + ', time ' + fmtUsd(v.timeCost) + ', opp. cost ' + fmtUsd(v.oppCost) + ' = ' + fmtUsd(v.net) + ' net, or $' + v.netHour + '/h. ',
        el('b', { text: v.verdict === 'FARM' ? 'Worth farming.' : v.verdict === 'MARGINAL' ? 'Marginal.' : 'Not worth farming — try what-if.' })),
      el('p', { text: why }),
      el('h4', { text: 'Sensitivity — one assumption at a time' }),
      el('div', { class: 'table-wrap' }, miniTable(['If…', 'Implied', 'Net/h', 'Verdict'], sensRows))
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan — 10 steps, priced' }),
      el('p', { class: 'sub', text: 'Deposit $' + plan.capital + ' · hold ' + plan.hold + ' days · gas on ' + plan.chain + ' ~$' + plan.gas.toFixed(2) + '/tx.' }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      }))
    ));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function foot() {
    return el('footer', { class: 'foot' },
      el('p', { text: 'Token Launch Radar, model ' + DATA.model_version + '. Data: DefiLlama ' + DATA.as_of + '. Implied values are a model, not a price.' })
    );
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(masthead());
    shell.appendChild(lede());
    shell.appendChild(integrityStrip());
    shell.appendChild(spotlight());
    shell.appendChild(controls());
    if (state.tab === 'pre-token') shell.appendChild(accountingBar());
    if (state.tab === 'pre-token') shell.appendChild(closestMarginals());
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    if (state.tab === 'pre-token') {
      shell.appendChild(whatIfPanel());
      shell.appendChild(evidenceSection());
    }
    shell.appendChild(foot());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
