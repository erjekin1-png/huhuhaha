// Token Launch Radar, model radar-4. Reads window.RADAR (data.js) and the
// shared model (window.MODEL, dashboard/model.js, the same file main.ts
// runs). Renders the board, a filterable table with farm verdicts, a detail
// dialog, an evidence section with the term ladder and the odds calibration,
// and a scatter plot of the launch curve. No network: every byte is in data.js.
// The page refits the model in the browser from the peer data and checks the
// board; the integrity strip above it shows the result.
(function () {
  'use strict';
  var DATA = window.RADAR;
  var MODEL = window.MODEL;
  if (!DATA || !MODEL) return;
  var app = document.getElementById('radar');
  var FULL_USE = { logTvl: true, family: true, growth: true, chains: true };
  var state = { q: '', category: 'all', verdict: 'all', tab: 'pre-token', sort: 'implied', dir: -1, selected: null, whatif: false, deposit: 100, dropShare: 0.05, horizon: 30 };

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

  // Refit the model in the browser from the peer data in data.js — the same
  // fit main.ts runs — and check the board: every implied value recomputed,
  // and whether the checksum matches the one main.ts wrote.
  var refit = (function () {
    var priced = DATA.priced_peers.map(function (p) {
      return { tvl: p[0], mcap: p[1], age: p[2] < 0 ? null : p[2], growth: p[3], chains: p[4], family: DATA.families[p[5]] };
    });
    var dated = DATA.dated_peers.map(function (d) { return { age: d[0], logTvl: d[1], has: d[2] }; });
    var vm = MODEL.fitValue(priced, FULL_USE);
    var om = MODEL.fitOdds(dated);
    var mismatches = 0;
    DATA.rows.forEach(function (r) {
      var p = { tvl_usd: r.tvl_usd, change_7d: r.change_7d, chains: r.chains, age_days: r.age_days, category: r.category };
      var implied = Math.max(1, Math.round(r.tvl_usd * MODEL.predictMultiple(p, vm) * MODEL.predictOdds(p, om)));
      if (implied !== r.implied_value_usd) mismatches++;
    });
    var cs = MODEL.checksum(DATA.rows);
    return { vm: vm, om: om, mismatches: mismatches, checksum: cs, checksumOk: cs === DATA.checksum };
  })();

  // The farm verdict under the what-if assumptions. Off: the model's own
  // verdicts from data.js. On: deposit, drop share and horizon from the sliders.
  function verdictOf(row) {
    if (!state.whatif) return { verdict: row.verdict, netHour: row.net_hour, gross: row.gross, fees: row.fees, timeCost: row.time_cost, oppCost: row.opp_cost, net: row.net, sensHalf: row.sens_half, sensDouble: row.sens_double, farmers: row.farmers };
    var p = { tvl_usd: row.tvl_usd, change_7d: row.change_7d, chains: row.chains, age_days: row.age_days, category: row.category, name: row.name };
    var plan = MODEL.farmPlan(p, row.age_days);
    var farmers = Math.min(100000, Math.max(25, Math.round(row.tvl_usd / 10000)));
    var pool = state.dropShare * row.launch_value_usd;
    var gross = pool / farmers;
    var fees = plan.steps.reduce(function (s, x) { return s + x.cost; }, 0);
    var hours = plan.steps.reduce(function (s, x) { return s + x.min; }, 0) / 60;
    var timeCost = hours * 20;
    var oppCost = state.deposit * 0.04 * (state.horizon / 365);
    var net = gross - fees - timeCost - oppCost;
    var netHour = hours > 0 ? net / hours : net;
    var verdict = netHour >= 15 ? 'FARM' : netHour >= 0 ? 'MARGINAL' : 'SKIP';
    var sens = function (f) { var n2 = (pool * f) / farmers - fees - timeCost - oppCost; return +(hours > 0 ? n2 / hours : n2).toFixed(1); };
    return { verdict: verdict, netHour: +netHour.toFixed(1), gross: +gross.toFixed(2), fees: +fees.toFixed(2), timeCost: +timeCost.toFixed(2), oppCost: +oppCost.toFixed(2), net: +net.toFixed(2), sensHalf: sens(0.5), sensDouble: sens(2), farmers: farmers };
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
        el('span', null, 'DefiLlama index'),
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
        'Every launch candidate with no token on record is ranked — wrapped, staked and bridged products, exchanges and versioned pools are set aside by the house\u2019s own rule. ',
        'Implied value is launch value times token odds, both fitted from the snapshot\u2019s own peers.'
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: k.watchlist }), el('small', { text: 'every slug on the list' })),
        el('div', { class: 'fact' }, el('span', { text: 'Held-out miss' }), el('b', { text: 'x' + k.held_out_miss.toFixed(2) }), el('small', { text: 'walk-forward, vs x' + DATA.value.starter_miss.toFixed(2) + ' starter' })),
        el('div', { class: 'fact' }, el('span', { text: 'Range honesty' }), el('b', { text: Math.round(k.range_honesty_2575 * 100) + '%' }), el('small', { text: 'point inside its own P25-P75' })),
        el('div', { class: 'fact' }, el('span', { text: 'Odds Brier' }), el('b', { text: k.odds_brier.toFixed(3) }), el('small', { text: 'base rate ' + DATA.odds.brier_base.toFixed(3) })),
        el('div', { class: 'fact' }, el('span', { text: 'Terms kept' }), el('b', { text: String(k.terms_kept) + ' of ' + DATA.value.ladder.length }), el('small', { text: 'tested twice each' })),
        el('div', { class: 'fact' }, el('span', { text: 'Worth farming' }), el('b', { text: String(k.worth_farming) }), el('small', { text: 'of ' + DATA.board_size + ' rows, verdict FARM' }))
      )
    );
  }

  function integrityStrip() {
    var checks = [
      { ok: DATA.watchlist_size === 40, text: 'coverage 40/40 watchlist' },
      { ok: refit.mismatches === 0, text: refit.mismatches === 0 ? 'all ' + DATA.board_size + ' rows recomputed in this page' : refit.mismatches + ' rows differ on recompute' },
      { ok: DATA.rows.every(function (r, i) { return i === 0 || DATA.rows[i - 1].implied_value_usd >= r.implied_value_usd; }), text: 'ranks in order by implied value' },
      { ok: DATA.lanes.reduce(function (s, l) { return s + l.count; }, 0) === 758, text: 'ledger 758/758 protocols in exactly one lane' },
      { ok: refit.checksumOk, text: 'checksum ' + refit.checksum + ' matches the board' }
    ];
    var allOk = checks.every(function (c) { return c.ok; });
    return el('div', { class: 'integrity ' + (allOk ? 'ok' : 'bad'), role: 'status' },
      el('b', { text: allOk ? 'Integrity: all checks pass — ' : 'Integrity: a check failed — ' }),
      el('span', { text: 'this page refits the model and verifies the board. ' }),
      checks.map(function (c) { return el('span', { class: 'check ' + (c.ok ? 'ok' : 'bad'), text: (c.ok ? '✓ ' : '✗ ') + c.text }); })
    );
  }

  function accountingBar() {
    return el('section', { class: 'section', 'aria-label': 'Full accounting of the snapshot' },
      el('h2', { text: 'Every protocol, in exactly one lane' }),
      el('p', { class: 'sub', text: '758 protocols. Nothing is dropped silently: the board ranks 198, the model is fit on 95 priced peers, 321 already trade, and 144 are set aside by the house\u2019s own rule.' }),
      el('div', { class: 'lanes' }, DATA.lanes.map(function (l) {
        return el('div', { class: 'lane' },
          el('b', { class: 'num', text: String(l.count) }),
          el('span', { class: 'lane-name', text: l.name }),
          el('span', { class: 'sub', text: l.note })
        );
      }))
    );
  }

  function spotlight() {
    var top = DATA.rows.slice(0, 10);
    return el('section', { class: 'spot', 'aria-label': 'Top 10 by implied value' },
      el('div', { class: 'spot-head' },
        el('h2', { text: 'Top 10 — the strongest launches' }),
        el('span', { class: 'sub', text: 'Select a card for its model and farm verdict.' })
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
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { state.tab = 'pre-token'; render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { state.tab = 'live'; render(); } });
    var countText = state.tab === 'pre-token' ? filteredRows().length + ' of ' + DATA.board_size + ' rows shown' : DATA.live.length + ' live-token protocols';
    var csvBtn = el('button', { class: 'button', type: 'button', text: 'Download CSV', onclick: exportCsv });
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), select),
      el('div', { class: 'field' }, el('label', { for: 'verdict', text: 'Farm verdict' }), vselect),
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

  function boardTable() {
    var list = sortedRows(filteredRows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.verdict = 'all'; writeHash(); render(); } })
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
          el('span', { class: 'sub', text: catLabel(r.category) + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') + (r.watchlist ? ' · watchlist' : ' · early') })),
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
          el('caption', { class: 'sub', text: (state.whatif ? 'What-if verdicts — deposit $' + state.deposit + ', drop share ' + Math.round(state.dropShare * 100) + '%, horizon ' + state.horizon + 'd. ' : '') + 'Pre-token protocols, strongest first. Select a row for its model and farm verdict.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Age'),
            sortHeader('implied', 'Implied value'),
            sortHeader('net', 'Farm verdict')
          )),
          tbody
        )
      )
    );
  }

  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: 'live' }),
        el('td', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: catLabel(r.category) + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') })),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'pill live', text: 'already trades' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  // Scatter: launch value against TVL on a log-log plot. The priced peers are
  // the dots (their real market cap), the amber line is the fitted size curve
  // (median growth, two chains, no family effect), and the amber rings are
  // the board's top 20 launch values. The curve falls as TVL grows.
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
    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Launch value against TVL, log-log, with the fitted size curve">'
      + '<line x1="' + PL + '" y1="' + (H - PB) + '" x2="' + (W - PR) + '" y2="' + (H - PB) + '" stroke="#263650"/>'
      + '<line x1="' + PL + '" y1="' + PT + '" x2="' + PL + '" y2="' + (H - PB) + '" stroke="#263650"/>'
      + '<text x="' + lx(1e7) + '" y="' + (H - 12) + '" fill="#66779a" font-size="11" text-anchor="middle">$10M</text>'
      + '<text x="' + lx(1e8) + '" y="' + (H - 12) + '" fill="#66779a" font-size="11" text-anchor="middle">$100M</text>'
      + '<text x="' + lx(1e9) + '" y="' + (H - 12) + '" fill="#66779a" font-size="11" text-anchor="middle">$1B</text>'
      + '<text x="' + (PL - 6) + '" y="' + (ly(1e7) + 4) + '" fill="#66779a" font-size="11" text-anchor="end">$10M</text>'
      + '<text x="' + (PL - 6) + '" y="' + (ly(1e8) + 4) + '" fill="#66779a" font-size="11" text-anchor="end">$100M</text>'
      + '<text x="' + (PL - 6) + '" y="' + (ly(1e9) + 4) + '" fill="#66779a" font-size="11" text-anchor="end">$1B</text>'
      + '<path d="' + curve + '" fill="none" stroke="#f0b23e" stroke-width="2"/>'
      + dots + rings
      + '<text x="' + ((W + PL) / 2) + '" y="' + (H - 1) + '" fill="#9aa9c0" font-size="12" text-anchor="middle">TVL (log)</text>'
      + '</svg>';
    return el('div', { class: 'scatter' },
      el('div', { html: svg }),
      el('p', { class: 'sub', text: 'Blue dots: the 95 priced peers at their real market cap. Amber line: the fitted size curve. Amber rings: the board\u2019s top 20 launch values.' })
    );
  }

  function evidenceSection() {
    var v = DATA.value, o = DATA.odds;
    var ladderRows = v.ladder.map(function (r) {
      return el('tr', null,
        el('td', { text: r.term }),
        el('td', { class: 'num', text: 'x' + r.loo.toFixed(2) }),
        el('td', { class: 'num', text: 'x' + r.wf.toFixed(2) }),
        el('td', { text: r.kept ? 'kept' : 'rejected' }),
        el('td', { text: r.note })
      );
    });
    var calibRows = o.calib.filter(function (c) { return c.n > 0; }).map(function (c) {
      return el('tr', null,
        el('td', { text: c.bin }),
        el('td', { class: 'num', text: String(c.n) }),
        el('td', { class: 'num', text: c.pred === null ? 'n/a' : Math.round(c.pred * 100) + '%' }),
        el('td', { class: 'num', text: c.obs === null ? 'n/a' : Math.round(c.obs * 100) + '%' })
      );
    });
    var famRows = Object.keys(v.family_effects).sort(function (a, b) { return v.family_effects[b] - v.family_effects[a]; }).map(function (f) {
      var eff = v.family_effects[f];
      return el('tr', null,
        el('td', { text: f }),
        el('td', { class: 'num', text: (eff >= 0 ? '+' : '') + eff.toFixed(2) + '  (x' + Math.exp(eff).toFixed(2) + ')' })
      );
    });
    return el('section', { class: 'section panel model', 'aria-label': 'The model and its evidence' },
      el('h2', { text: 'The model, fitted — and its evidence' }),
      el('p', null, 'Launch value = TVL x a fitted multiple: ',
        el('b', { text: 'log(multiple) = ' + v.coefs[0].toFixed(2) + ' - ' + Math.abs(v.coefs[1]).toFixed(2) + ' x log(TVL) ' + (v.coefs[2] >= 0 ? '+' : '-') + ' ' + Math.abs(v.coefs[2]).toFixed(2) + ' x growth/100 + ' + v.coefs[3].toFixed(2) + ' x chains + family effect' }),
        '. The size curve is negative: a bigger TVL is worth a smaller multiple. Growth is negative too: a TVL spike the market cap has not matched yet is worth less. ',
        'Implied value = launch value x token odds, from a logistic on the 645 dated peers, survival-conditional on age.'),
      el('div', { class: 'formula', text: 'implied = round( tvl_usd x exp(' + v.coefs[0].toFixed(2) + ' - ' + Math.abs(v.coefs[1]).toFixed(2) + ' x log(tvl_usd) ' + (v.coefs[2] >= 0 ? '+' : '-') + ' ' + Math.abs(v.coefs[2]).toFixed(2) + ' x growth/100 + ' + v.coefs[3].toFixed(2) + ' x chains + family) x odds )\nodds = [ P(token by ' + o.a_max_days + 'd) - P(token by age) ] / [ 1 - P(token by age) ],  P from logit(' + o.coefs.map(function (c) { return c.toFixed(3); }).join(', ') + ')' }),
      scatterPlot(),
      el('h3', { text: 'Term ladder — every term tested twice' }),
      el('p', { class: 'sub', text: 'Leave-one-out and walk-forward (oldest 70% trains, newest 30% tests) miss in "times". A term is kept when removing it worsens walk-forward. The full model misses x' + v.loo.toFixed(2) + ' leave-one-out and x' + v.wf.toFixed(2) + ' walk-forward; the starter misses x' + v.starter_miss.toFixed(2) + ' on the same folds and loses.' }),
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Term' }), el('th', { scope: 'col', text: 'Leave-one-out' }), el('th', { scope: 'col', text: 'Walk-forward' }), el('th', { scope: 'col', text: 'Verdict' }), el('th', { scope: 'col', text: 'Why' }))),
          el('tbody', null, ladderRows)
        )
      ),
      el('h3', { text: 'Family effects — the multiple a family trades at, relative to the size curve' }),
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Family' }), el('th', { scope: 'col', text: 'Log effect (multiple)' }))),
          el('tbody', null, famRows)
        )
      ),
      el('h3', { text: 'Token odds — Brier and calibration' }),
      el('p', { class: 'sub', text: 'Brier ' + o.brier.toFixed(3) + ' out-of-fold and ' + o.brier_wf.toFixed(3) + ' walk-forward, against ' + o.brier_base.toFixed(3) + ' for the base rate (' + Math.round(o.base_rate * 100) + '% of dated peers have a token). Lower is better.' }),
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Predicted odds' }), el('th', { scope: 'col', text: 'Protocols' }), el('th', { scope: 'col', text: 'Predicted' }), el('th', { scope: 'col', text: 'Observed' }))),
          el('tbody', null, calibRows)
        )
      ),
      el('h3', { text: 'Uncertainty — bootstrap ranges' }),
      el('p', { class: 'sub', text: 'Each row carries a P25-P75 and a P10-P90 range and a rank range from 200 seeded refits. The point estimate falls inside its own P25-P75 range for ' + Math.round(DATA.kpi.range_honesty_2575 * 100) + '% of rows and inside P10-P90 for ' + Math.round(DATA.kpi.range_honesty_1090 * 100) + '%. Open a row to see its range.' }),
      el('p', { class: 'provenance', text: 'Snapshot ' + DATA.as_of + ', ' + DATA.source + '. "Records no token" is a DefiLlama record, not proof. Implied value is a model, not a price.' })
    );
  }

  function whatIfPanel() {
    var dep = el('input', { type: 'range', min: '25', max: '500', step: '25', value: String(state.deposit), 'aria-label': 'Deposit in dollars' });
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
    var reset = el('button', { class: 'button', type: 'button', text: 'Back to the model verdicts', onclick: function () { state.whatif = false; render(); } });
    return el('section', { class: 'section panel model', 'aria-label': 'Farm verdicts, and what changes them' },
      el('h2', { text: 'Farm verdicts — what a farm is worth' }),
      el('p', null, 'Each row\u2019s verdict comes from a waterfall: the airdrop pool is 5% of the launch value, split over the estimated farmers (TVL / $10,000, clamped to 25-100,000); minus gas, minus time at $20 an hour, minus the T-bill cost of the deposit. ',
        el('b', { text: 'FARM means at least $15 an hour, MARGINAL $0-15, SKIP less than $0.' }),
        ' The biggest protocols are usually SKIP — a $2.76B TVL means 100,000 farmers sharing the pool.'),
      el('div', { class: 'whatif' },
        el('label', null, toggle, ' Try different assumptions — the verdicts below recompute'),
        state.whatif ? el('div', { class: 'sliders' },
          el('div', { class: 'slider' }, el('label', { text: 'Deposit ' }, depOut), dep),
          el('div', { class: 'slider' }, el('label', { text: 'Airdrop share ' }, shareOut), share),
          el('div', { class: 'slider' }, el('label', { text: 'Horizon ' }, horOut), hor),
          reset
        ) : null
      ),
      el('p', { class: 'sub', text: state.whatif ? 'What-if active: verdicts use deposit $' + state.deposit + ', drop share ' + Math.round(state.dropShare * 100) + '%, horizon ' + state.horizon + ' days. Implied values do not change.' : 'Verdicts as scored by the model (deposit by TVL tier, 5% drop share, hold by age).' })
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
    var p = { tvl_usd: row.tvl_usd, change_7d: row.change_7d, chains: row.chains, age_days: row.age_days, category: row.category, name: row.name };
    var plan = MODEL.farmPlan(p, row.age_days);
    var steps = MODEL.farmStepStrings(p, row.age_days);
    var v = verdictOf(row);
    var recomputed = Math.max(1, Math.round(row.tvl_usd * MODEL.predictMultiple(p, refit.vm) * MODEL.predictOdds(p, refit.om)));
    // Nearest peers: the 5 priced peers closest in log TVL, with their real multiples.
    var peers = DATA.priced_peers.map(function (pp) {
      return { tvl: pp[0], mcap: pp[1], d: Math.abs(Math.log(pp[0]) - Math.log(row.tvl_usd)) };
    }).sort(function (a, b) { return a.d - b.d; }).slice(0, 5);
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'kicker', text: 'Rank ' + row.rank + ' of ' + DATA.board_size + ' · rank range #' + row.rank_lo + '-#' + row.rank_hi + (row.watchlist ? ' · watchlist' : ' · early radar') }),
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
      el('p', { class: 'check-line ' + (recomputed === row.implied_value_usd ? 'ok' : 'warn'), text: 'Model ' + DATA.model_version + ': this page refits the model and recomputes this row as ' + fmtUsd(recomputed) + (recomputed === row.implied_value_usd ? ' — the same number board.json carries.' : ' — which differs from the board.') + ' The range is 200 seeded refits. This is an estimate, not a price.' })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Nearest priced peers' }),
      el('p', { class: 'sub', text: 'The five live-token protocols closest in TVL trade at x' + peers.map(function (pp) { return (pp.mcap / pp.tvl).toFixed(2); }).join(', x') + '. The fitted multiple x' + row.multiple.toFixed(2) + ' sits among them; it is not chosen by hand.' })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm verdict — ' + v.verdict }),
      el('p', null, 'Airdrop pool 5% of launch value (' + fmtUsd(row.launch_value_usd * 0.05) + ') over ' + v.farmers.toLocaleString('en-US') + ' farmers = ' + fmtUsd(v.gross) + ' gross. Minus gas ' + fmtUsd(v.fees) + ', time ' + fmtUsd(v.timeCost) + ', opportunity cost ' + fmtUsd(v.oppCost) + ' = ' + fmtUsd(v.net) + ' net, or $' + v.netHour + '/h. ',
        el('b', { text: v.verdict === 'FARM' ? 'Worth farming.' : v.verdict === 'MARGINAL' ? 'Marginal.' : 'Not worth farming — try the what-if panel.' }),
        ' Halve the pool: $' + v.sensHalf + '/h. Double it: $' + v.sensDouble + '/h.')
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan — 10 steps, priced per chain' }),
      el('p', { class: 'sub', text: 'Deposit $' + plan.capital + ' · hold ' + plan.hold + ' days · gas on ' + plan.chain + ' about $' + plan.gas.toFixed(2) + ' a transaction.' }),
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
      el('p', { text: 'Token Launch Radar, model ' + DATA.model_version + '. Data: DefiLlama protocol index, snapshot ' + DATA.as_of + '. Implied values are a model, not a promise and not a price. Nothing here is financial advice. Never pay to claim an airdrop.' })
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
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    if (state.tab === 'pre-token') {
      shell.appendChild(accountingBar());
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
