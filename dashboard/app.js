// Token Radar, radar-10. Reads window.RADAR + window.MODEL. No network: refits here.
(function () {
  'use strict';
  var D = window.RADAR;
  var M = window.MODEL;
  if (!D || !M) return;
  var app = document.getElementById('radar');
  var FULL_USE = { logTvl: true, family: true, growth: true, chains: true, tvl2: true };
  var S = { q: '', category: 'all', verdict: 'all', scope: 'all', tab: 'pre-token', mtab: 'model', sort: 'implied', dir: -1, selected: null, whatif: false, deposit: 10000, dropShare: 0.05, horizon: 30 };

  var usdFmt = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function usd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usdFmt.format(n);
  }
  function pct(n) { if (n === null || n === undefined || !isFinite(n)) return 'n/a'; return (n > 0 ? '+' : '') + n.toFixed(2) + '%'; }
  function age(d) { if (d === null || d === undefined) return 'unknown'; if (d >= 365) return (d / 365).toFixed(1) + 'y'; return Math.max(0, Math.round(d)) + 'd'; }
  function cat(c) { return c === null || c === undefined || c === '' ? 'Uncategorised' : c; }

  var refit = (function () {
    var priced = D.priced_peers.map(function (p) {
      return { tvl: p[0], mcap: p[1], age: p[2] < 0 ? null : p[2], growth: p[3], chains: p[4], family: D.families[p[5]] };
    });
    var dated = D.dated_peers.map(function (d) { return { age: d[0], logTvl: d[1], has: d[2], family: D.families[d[3]], growth: d[4], logSib: d[5] }; });
    var vm = M.fitValue(priced, FULL_USE);
    var om = M.fitOdds(dated);
    var mismatches = 0;
    D.rows.forEach(function (r) {
      var p = { tvl_usd: r.tvl_usd, change_7d: r.change_7d, chains: r.chains, age_days: r.age_days, category: r.category, logSib: r.log_sib };
      var implied = Math.max(1, Math.round(r.tvl_usd * M.predictMultiple(p, vm) * M.predictOdds(p, om)));
      if (implied !== r.implied_value_usd) mismatches++;
    });
    var cs = M.checksum(D.rows);
    return { vm: vm, om: om, mismatches: mismatches, checksum: cs, checksumOk: cs === D.checksum };
  })();

  function farm(r, o) {
    o = o || {};
    var tvl = (o.tvl || 1) * r.tvl_usd;
    var q = { tvl_usd: tvl, change_7d: r.change_7d, chains: r.chains, age_days: r.age_days, category: r.category };
    var launch = (o.tvl || o.flat) ? tvl * (o.flat ? 0.25 : M.predictMultiple(q, refit.vm)) : r.launch_value_usd;
    var odds = Math.min(0.99, Math.max(0.01, (o.odds || 1) * r.token_odds));
    var plan = M.farmPlan(r, r.age_days), fees = 0, hrs = 0;
    plan.steps.forEach(function (x) { fees += x.cost; hrs += x.min / 60; });
    var farmers = Math.min(100000, Math.max(25, Math.round(tvl / 10000)));
    var gross = (o.share || 0.05) * launch / farmers;
    var tc = hrs * 20, oc = (o.cap || 10000) * 0.04 * ((o.days || plan.hold) / 365);
    var net = gross - fees - tc - oc, nh = hrs > 0 ? net / hrs : net;
    return { launch: launch, implied: launch * odds, gross: +gross.toFixed(2), fees: +fees.toFixed(2), timeCost: +tc.toFixed(2), oppCost: +oc.toFixed(2), net: +net.toFixed(2), netHour: +nh.toFixed(1), nhRaw: nh, hours: +hrs.toFixed(1), hold: o.days || plan.hold, farmers: farmers, verdict: nh >= 25 ? 'FARM' : nh >= 0 ? 'MARGINAL' : 'SKIP' };
  }
  function verd(row) {
    if (!S.whatif) return { verdict: row.verdict, netHour: row.net_hour, gross: row.gross, fees: row.fees, timeCost: row.time_cost, oppCost: row.opp_cost, net: row.net, sensHalf: row.sens_half, sensDouble: row.sens_double, farmers: row.farmers };
    var f = farm(row, { cap: S.deposit, share: S.dropShare, days: S.horizon });
    var s = function (x) { return +(((f.gross * x) - f.fees - f.timeCost - f.oppCost) / f.hours).toFixed(1); };
    return { verdict: f.verdict, netHour: f.netHour, gross: f.gross, fees: f.fees, timeCost: f.timeCost, oppCost: f.oppCost, net: f.net, sensHalf: s(0.5), sensDouble: s(2), farmers: f.farmers };
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      for (var k in attrs) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      }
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

  function rHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) S.q = params.get('q');
    if (params.get('p')) S.selected = params.get('p');
    if (params.get('category')) S.category = params.get('category');
  }
  function wHash() {
    var params = new URLSearchParams();
    if (S.q) params.set('q', S.q);
    if (S.category !== 'all') params.set('category', S.category);
    if (S.selected) params.set('p', S.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function filt() {
    var q = S.q.trim().toLowerCase();
    return D.rows.filter(function (r) {
      if (S.category !== 'all' && cat(r.category) !== S.category) return false;
      if (S.verdict !== 'all' && verd(r).verdict !== S.verdict) return false;
      if (S.scope !== 'all' && r.lane !== S.scope) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, cat(r.category), (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function srt(list) {
    var key = S.sort;
    function kv(r) {
      if (key === 'name') return r.name.toLowerCase();
      if (key === 'tvl') return r.tvl_usd;
      if (key === 'growth') return r.change_7d === null ? -Infinity : r.change_7d;
      if (key === 'age') return r.age_days === null ? Infinity : r.age_days;
      if (key === 'odds') return r.token_odds;
      if (key === 'net') return verd(r).netHour;
      return r.implied_value_usd;
    }
    return list.slice().sort(function (a, b) {
      var av = kv(a), bv = kv(b);
      if (av < bv) return -S.dir;
      if (av > bv) return S.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function whyL(r) { return 'TVL ' + usd(r.tvl_usd) + ' · odds ' + Math.round(r.token_odds * 100) + '% · ' + verd(r).verdict; }

  function mast() {
    return el('header', { class: 'mast' },
      el('div', { class: 'brand' },
        el('span', { class: 'radar-mark', 'aria-hidden': 'true' }),
        el('div', null, el('b', { text: 'Token Radar' }), el('span', { text: 'Token launches, ranked' }))
      ),
      el('div', { class: 'meta' },
        el('span', null, 'Snapshot ', el('b', { text: D.as_of })),
        el('span', null, 'DefiLlama'),
        el('span', null, 'Model ', el('b', { text: D.model_version }))
      )
    );
  }

  function lede() {
    var k = D.kpi;
    return el('section', { class: 'lede' },
      el('h1', null, el('span', { text: String(D.board_size) + ' pre-token protocols, ranked by ' }), el('em', { text: 'launch value' })),
      el('p', null,
        el('b', { text: 'The watchlist is the floor, not the ceiling. ' }),
        'Every pre-token candidate is ranked; wrapped, staked, bridged, exchange and versioned products are set aside. ',
        'Implied = launch x token odds.'
      ),
      el('div', { class: 'facts' }, [
        ['Watchlist covered', k.watchlist, 'all 40 slugs'],
        ['Held-out miss', 'x' + k.held_out_miss.toFixed(2), 'walk-fwd, starter x' + D.value.starter_miss.toFixed(2)],
        ['Range honesty', Math.round(k.range_honesty_2575 * 100) + '%', 'held-out P25-P75'],
        ['Odds Brier', k.odds_brier.toFixed(3), 'base ' + D.odds.brier_base.toFixed(3)],
        ['Terms kept', k.terms_kept + ' of ' + D.value.ladder.length, 'tested twice'],
        ['Worth farming', String(k.worth_farming), 'of ' + D.board_size + ' rows']
      ].map(function (f) {
        return el('div', { class: 'fact' }, el('span', { text: f[0] }), el('b', { text: f[1] }), el('small', { text: f[2] }));
      }))
    );
  }

  function integ() {
    var checks = [
      { ok: D.watchlist_size === 40, text: 'coverage 40/40' },
      { ok: refit.mismatches === 0, text: refit.mismatches === 0 ? D.board_size + '/198 recomputed' : refit.mismatches + ' rows differ' },
      { ok: D.rows.every(function (r, i) { return i === 0 || D.rows[i - 1].implied_value_usd >= r.implied_value_usd; }), text: 'ranked' },
      { ok: D.lanes.reduce(function (s, l) { return s + l.count; }, 0) === 758, text: 'ledger 758/758' },
      { ok: refit.checksumOk, text: 'checksum ' + refit.checksum }
    ];
    var allOk = checks.every(function (c) { return c.ok; });
    return el('div', { class: 'integrity ' + (allOk ? 'ok' : 'bad'), role: 'status' },
      el('b', { text: allOk ? 'Integrity: all checks pass — ' : 'Integrity: a check failed — ' }),
      el('span', { text: 'Refit here. ' }),
      checks.map(function (c) { return el('span', { class: 'check ' + (c.ok ? 'ok' : 'bad'), text: (c.ok ? '✓ ' : '✗ ') + c.text }); })
    );
  }

  function acct() {
    var off = D.rows.filter(function (r) { return r.lane === 'OFF-LIST'; });
    var wl = D.rows.filter(function (r) { return r.lane === 'WATCHLIST'; });
    function meanOdds(list) { return list.reduce(function (s, r) { return s + r.token_odds; }, 0) / list.length; }
    var offText = off.length + ' off-list rows. Top: ' + off.slice(0, 3).map(function (r) { return r.name + ' ' + usd(r.implied_value_usd); }).join(', ') + '. No step-down: off-list mean odds ' + Math.round(meanOdds(off) * 100) + '% vs watchlist ' + Math.round(meanOdds(wl) * 100) + '%.';
    return el('section', { class: 'section' },
      el('h2', { text: 'Every protocol in one lane' }),
      el('p', { class: 'sub', text: '758 protocols, nothing dropped.' }),
      el('div', { class: 'lanes' }, D.lanes.map(function (l) {
        return el('div', { class: 'lane' },
          el('b', { class: 'num', text: String(l.count) }),
          el('span', { class: 'lane-name', text: l.name }),
          el('span', { class: 'sub', text: l.note })
        );
      })),
      el('div', { class: 'lanes two' },
        el('div', { class: 'lane' },
          el('span', { class: 'lane-name', text: 'Never ranked: 144 set aside' }),
          el('span', { class: 'sub', text: '$115.09B TVL. Largest: Bybit $13.82B, Bitfinex $12.57B, Robinhood $12.17B, WBTC $7.91B, Binance staked ETH $7.45B. Biggest excluded value whose token trades is Binance CEX ($116.08B, BNB) — in the live-token lane, not here.' })
        ),
        el('div', { class: 'lane' },
          el('span', { class: 'lane-name', text: 'Ranked but not on the watchlist' }),
          el('span', { class: 'sub', text: offText })
        )
      )
    );
  }

  function neverF() {
    var worst = D.rows.slice().sort(function (a, b) { return a.net_hour - b.net_hour; })[0];
    return el('div', { class: 'integrity bad', role: 'status' },
      el('b', { text: 'NEVER FARM — ' + worst.name + ' $' + worst.net_hour + '/h. ' }),
      el('span', { text: 'Worst wage. FARM pays $25/h+ (' + D.kpi.worth_farming + ' rows clear it).' })
    );
  }

  function spot() {
    var top = D.rows.slice(0, 10);
    return el('section', { class: 'spot' },
      el('div', { class: 'spot-head' },
        el('h2', { text: 'Top 10' })
      ),
      el('div', { class: 'cards' }, top.map(function (r) {
        return el('button', { type: 'button', class: 'card', onclick: function () { openD(r.slug); } },
          el('span', { class: 'rank', text: '#' + r.rank }),
          el('span', { class: 'name', text: r.name }),
          el('span', { class: 'why', text: whyL(r) }),
          el('span', { class: 'val', text: usd(r.implied_value_usd) })
        );
      }))
    );
  }

  function sel(id, label, opts, cur, fn) {
    var s = el('select', { id: id }, opts.map(function (o) { return el('option', { value: o[0], text: o[1], selected: o[0] === cur ? 'selected' : null }); }));
    s.addEventListener('change', function () { fn(s.value); });
    return el('div', { class: 'field' }, el('label', { for: id, text: label }), s);
  }

  function controls() {
    var categories = Array.from(new Set(D.rows.map(function (r) { return cat(r.category); }))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search', value: S.q });
    search.addEventListener('input', function () { S.q = search.value; wHash(); rend(); });
    var catOpts = [['all', 'All categories']].concat(categories.map(function (c) { return [c, c]; }));
    var pre = el('button', { type: 'button', 'aria-pressed': S.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { S.tab = 'pre-token'; rend(); } });
    var live = el('button', { type: 'button', 'aria-pressed': S.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { S.tab = 'live'; rend(); } });
    var csvBtn = el('button', { class: 'button', type: 'button', text: 'Download CSV', onclick: exportCsv });
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      sel('category', 'Category', catOpts, S.category, function (v) { S.category = v; wHash(); rend(); }),
      sel('verdict', 'Farm verdict', [['all', 'All verdicts'], ['FARM', 'FARM'], ['MARGINAL', 'MARGINAL'], ['SKIP', 'SKIP']], S.verdict, function (v) { S.verdict = v; rend(); }),
      sel('scope', 'Segment', [['all', 'All segments'], ['WATCHLIST', 'Watchlist'], ['OFF-LIST', 'Off-list'], ['EARLY', 'Early']], S.scope, function (v) { S.scope = v; rend(); }),
      el('div', { class: 'field' }, el('label', { text: 'Token status' }), el('div', { class: 'tabs' }, pre, live)),
      el('span', { class: 'count' }, el('b', { text: S.tab === 'pre-token' ? String(filt().length) : String(D.live.length) }), S.tab === 'pre-token' ? ' of ' + D.board_size + ' rows shown' : ' live-token protocols'),
      csvBtn
    );
  }

  function exportCsv() {
    var head = 'rank,slug,name,category,tvl_usd,implied_value_usd,launch_value_usd,token_odds,verdict,net_per_hour\n';
    var body = srt(filt()).map(function (r) {
      var v = verd(r);
      return [r.rank, r.slug, '"' + r.name.replace(/"/g, '""') + '"', '"' + cat(r.category).replace(/"/g, '""') + '"', r.tvl_usd, r.implied_value_usd, r.launch_value_usd, r.token_odds, v.verdict, v.netHour].join(',');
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

  function shead(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (S.sort === key) S.dir = -S.dir; else { S.sort = key; S.dir = -1; } rend(); } },
        label,
        S.sort === key ? el('span', { 'aria-hidden': 'true', text: S.dir < 0 ? ' v' : ' ^' }) : null
      )
    );
  }

  function verdictChip(v) {
    return el('span', { class: 'verdict ' + v.verdict.toLowerCase(), text: v.verdict + ' $' + v.netHour + '/h' });
  }

  function tbl(head, rows) {
    return el('table', null,
      el('thead', null, el('tr', null, head.map(function (h) { return el('th', { scope: 'col', text: h }); }))),
      el('tbody', null, rows.map(function (r) { return el('tr', null, r.map(function (c, i) { return el('td', { class: i ? 'num' : 'name', text: c }); })); }))
    );
  }
  function closeM() {
    var m = D.rows.map(function (r) { var v = verd(r); var f = farm(r, {}); return { r: r, v: v, short: 25 - f.nhRaw }; })
      .filter(function (x) { return x.v.verdict === 'MARGINAL'; })
      .sort(function (a, b) { return a.short - b.short; }).slice(0, 8);
    if (!m.length) return null;
    return el('section', { class: 'section panel' },
      el('h2', { text: 'Closest marginals' }),
      el('p', { class: 'sub', text: 'Clear T-bill but short of $25/h. Closest first.' }),
      el('div', { class: 'table-wrap' }, tbl(['Protocol', 'Net/h', 'Failed hurdle'],
        m.map(function (x) { return [x.r.name, '$' + x.v.netHour + '/h', 'short $' + x.short.toFixed(2) + '/h of $25/h']; })))
    );
  }

  function boardT() {
    var list = srt(filt());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No matches' }),
        el('p', { text: 'Clear the search or change a filter.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { S.q = ''; S.category = 'all'; S.verdict = 'all'; S.scope = 'all'; wHash(); rend(); } })
      ));
    }
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growth = r.change_7d === null ? 'n/a' : pct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var v = verd(r);
      var tr = el('tr', {
        'data-selected': S.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openD(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openD(r.slug); } }
      },
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', { class: 'name' }, el('b', { text: r.name }),
          el('span', { class: 'sub', text: cat(r.category) + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }),
          el('span', { class: 'lane-badge ' + r.lane.toLowerCase(), text: r.lane })),
        el('td', { class: 'num', text: usd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: age(r.age_days) }),
        el('td', null,
          el('span', { class: 'num', text: usd(r.implied_value_usd) }),
          el('div', { class: 'sub', text: 'launch ' + usd(r.launch_value_usd) + ' · odds ' + Math.round(r.token_odds * 100) + '%' })
        ),
        el('td', null, verdictChip(v))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: (S.whatif ? 'What-if: deposit $' + S.deposit + ', drop ' + Math.round(S.dropShare * 100) + '%, horizon ' + S.horizon + 'd. ' : '') + 'Strongest first.' }),
          el('thead', null, el('tr', null,
            shead('implied', 'Rank'),
            shead('name', 'Protocol'),
            shead('tvl', 'TVL'),
            shead('growth', '7d'),
            shead('age', 'Age'),
            shead('implied', 'Implied'),
            shead('net', 'Verdict')
          )),
          tbody
        )
      )
    );
  }

  function liveT() {
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' }, tbl(['Status', 'Protocol', 'TVL', '7d', 'Market cap', 'Token'],
        D.live.map(function (r) {
          return ['live', r.name + ' — ' + cat(r.category), usd(r.tvl_usd), pct(r.change_7d), usd(r.mcap_usd), 'already trades'];
        }))),
      el('p', { class: 'sub', text: 'Live token: market cap is a fact, not a model.' })
    );
  }

  function scat() {
    var W = 640, H = 320, PL = 58, PR = 14, PT = 12, PB = 36;
    var allX = D.priced_peers.map(function (p) { return p[0]; }).concat(D.rows.map(function (r) { return r.tvl_usd; }));
    var allY = D.priced_peers.map(function (p) { return p[1]; }).concat(D.rows.map(function (r) { return r.launch_value_usd; }));
    var xMin = Math.min.apply(null, allX), xMax = Math.max.apply(null, allX);
    var yMin = Math.min.apply(null, allY), yMax = Math.max.apply(null, allY);
    function lx(v) { return PL + (Math.log(v) - Math.log(xMin)) / (Math.log(xMax) - Math.log(xMin)) * (W - PL - PR); }
    function ly(v) { return H - PB - (Math.log(v) - Math.log(yMin)) / (Math.log(yMax) - Math.log(yMin)) * (H - PT - PB); }
    var curve = '';
    for (var i = 0; i <= 24; i++) {
      var tvl = xMin * Math.pow(xMax / xMin, i / 24);
      var launch = tvl * M.predictMultiple({ tvl_usd: tvl, change_7d: 0, chains: ['x', 'x'], age_days: 365, category: null }, refit.vm);
      curve += (i === 0 ? 'M' : 'L') + lx(tvl).toFixed(1) + ',' + ly(Math.max(yMin, Math.min(yMax, launch))).toFixed(1) + ' ';
    }
    var dots = D.priced_peers.map(function (pp) {
      return '<circle cx="' + lx(pp[0]).toFixed(1) + '" cy="' + ly(pp[1]).toFixed(1) + '" r="3" fill="#6aa9e8" opacity="0.55"/>';
    }).join('');
    var rings = D.rows.slice(0, 20).map(function (r) {
      return '<circle cx="' + lx(r.tvl_usd).toFixed(1) + '" cy="' + ly(r.launch_value_usd).toFixed(1) + '" r="5" fill="none" stroke="#f0b23e" stroke-width="1.6"/>';
    }).join('');
    var ticks = [[1e7, '$10M'], [1e8, '$100M'], [1e9, '$1B']];
    var labels = ticks.map(function (t) {
      return '<text x="' + lx(t[0]) + '" y="' + (H - 12) + '" text-anchor="middle">' + t[1] + '</text><text x="' + (PL - 6) + '" y="' + (ly(t[0]) + 4) + '" text-anchor="end">' + t[1] + '</text>';
    }).join('');
    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%">'
      + '<g stroke="#263650"><line x1="' + PL + '" y1="' + (H - PB) + '" x2="' + (W - PR) + '" y2="' + (H - PB) + '"/><line x1="' + PL + '" y1="' + PT + '" x2="' + PL + '" y2="' + (H - PB) + '"/></g>'
      + '<g fill="#66779a" font-size="11">' + labels + '</g>'
      + '<path d="' + curve + '" fill="none" stroke="#f0b23e" stroke-width="2"/>'
      + dots + rings
      + '</svg>';
    return el('div', { class: 'scatter' },
      el('div', { html: svg }),
      el('p', { class: 'sub', text: 'Blue: 95 priced peers. Line: fitted size curve. Rings: board top 20.' })
    );
  }

  var ODDS_BOOT = [[-4.0445, 0.32], [0.2276, 0.07], [0.7439, 0.12], [3.8542, 0.50], [-2.1841, 0.74], [1.2784, 0.19]];
  var LOO_Q = [[103, '18%', '19%'], [104, '44%', '43%'], [103, '70%', '69%'], [104, '87%', '89%'], [104, '97%', '95%']];
  function mTab() {
    var v = D.value, o = D.odds;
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
    return el('div', null,
      el('h3', { text: 'Term ladder — every term tested twice' }),
      el('p', { class: 'sub', text: 'Leave-one-out + walk-forward (oldest 70% train, newest 30% test), miss in x. A term stays only if removing it worsens both. Full: x' + v.loo.toFixed(2) + ' / x' + v.wf.toFixed(2) + '; starter: x' + v.starter_miss.toFixed(2) + '.' }),
      el('div', { class: 'table-wrap' }, tbl(['Term', 'LOO', 'WF', 'Verdict', 'Why'], ladderRows)),
      el('h3', { text: 'Odds ladder — every term tested twice' }),
      el('p', { class: 'sub', text: 'Brier (lower is better) on the 518 dated peers. Placebo = growth, shuffled (seed 777).' }),
      el('div', { class: 'table-wrap' }, tbl(['Term', 'OOF Brier', 'WF Brier', 'Verdict'], oddsLadderRows)),
      scat(),
      el('h3', { text: 'Family effects' }),
      el('div', { class: 'table-wrap' }, tbl(['Family', 'Log effect (multiple)'], famRows)),
      el('h3', { text: 'Token odds — Brier and calibration' }),
      el('p', { class: 'sub', text: 'Brier ' + o.brier.toFixed(3) + ' out-of-fold, ' + o.brier_wf.toFixed(3) + ' walk-forward, vs ' + o.brier_base.toFixed(3) + ' base rate (' + Math.round(o.base_rate * 100) + '% have a token). Logit: log TVL, age, family rate, growth, logSib.' }),
      el('div', { class: 'table-wrap' }, tbl(['Odds', 'n', 'Predicted', 'Observed'], calibRows)),
      el('h3', { text: 'Uncertainty — bootstrap ranges' }),
      el('p', { class: 'sub', text: 'Each row carries P25-P75, P10-P90 and a rank range (200 seeded refits). Held-out on 95 priced peers: actual inside P25-P75 for ' + Math.round(D.kpi.range_honesty_2575 * 100) + '%, P10-P90 for ' + Math.round(D.kpi.range_honesty_1090 * 100) + '%.' }),
      el('p', { class: 'provenance', text: 'Snapshot ' + D.as_of + ', ' + D.source + '. "No token" is a record, not proof. Implied value is a model, not a price.' })
    );
  }
  function vTab() {
    var o = D.odds;
    var coefNames = ['Intercept', 'log TVL', 'Age (yr)', 'Family rate', 'Growth 7d', 'logSib'];
    var coefRows = ODDS_BOOT.map(function (c, i) {
      return [coefNames[i], (c[0] >= 0 ? '+' : '') + c[0].toFixed(4), '±' + c[1].toFixed(2), '100%'];
    });
    var famRec = {};
    var tokened = 0, sib = 0, ageMin = 1e9, ageMax = 0;
    D.dated_peers.forEach(function (d) {
      var f = D.families[d[3]], r = famRec[f] || (famRec[f] = { n: 0, has: 0 });
      r.n++; r.has += d[2]; tokened += d[2]; if (d[5] > 0) sib++;
      if (d[0] < ageMin) ageMin = d[0]; if (d[0] > ageMax) ageMax = d[0];
    });
    var famRows = Object.keys(famRec).sort(function (a, b) { return famRec[b].has / famRec[b].n - famRec[a].has / famRec[a].n; }).map(function (f) {
      var r = famRec[f];
      return [f, String(r.n), String(r.has), Math.round(r.has / r.n * 100) + '%'];
    });
    var looRows = LOO_Q.map(function (q, i) { return ['Q' + (i + 1), String(q[0]), q[1], q[2]]; });
    return el('div', null,
      el('h3', { text: 'Value formula ± SE' }),
      el('p', null, el('b', { text: 'log(multiple) = 22.51±17.94 - 2.12±1.95 x log(TVL) - 2.68±2.99 x growth/100 + 0.01±0.01 x chains + 4.14±5.27 x log(TVL)^2/100 + family' }), '.'),
      el('p', { class: 'sub', text: 'SEs are wide: log TVL and its square move together, so single terms wobble.' }),
      el('h3', { text: 'Odds coefficients — SIGN HOLDS' }),
      el('p', { class: 'sub', text: '200 refits, seed 20261204. SIGN HOLDS: refits where the sign survives.' }),
      el('div', { class: 'table-wrap' }, tbl(['Term', 'Coef', '±SE', 'Sign holds'], coefRows)),
      el('h3', { text: 'Category effect' }),
      el('p', { class: 'sub', text: 'Share of dated peers with a token, by family.' }),
      el('div', { class: 'table-wrap' }, tbl(['Family', 'n', 'Tokened', 'Rate'], famRows)),
      el('h3', { text: 'The record behind the odds' }),
      el('p', { class: 'sub', text: D.dated_peers.length + ' dated peers, ' + tokened + ' with token (' + Math.round(tokened / D.dated_peers.length * 100) + '%), age ' + ageMin + '-' + ageMax + ' days, ' + sib + ' with siblings. Base-rate Brier ' + o.brier_base.toFixed(3) + ', LOO Brier 0.151 (518 refits).' }),
      el('h3', { text: 'Calibration (leave-one-out)' }),
      el('p', { class: 'sub', text: 'Predicted vs observed within 2 points per quintile.' }),
      el('div', { class: 'table-wrap' }, tbl(['Quintile', 'n', 'Predicted', 'Observed'], looRows))
    );
  }
  function evi() {
    var v = D.value, o = D.odds;
    return el('section', { class: 'section panel model' },
      el('h2', { text: 'The model, fitted — and its evidence' }),
      el('p', null, 'Launch value = TVL x a fitted multiple: ',
        el('b', { text: 'log(multiple) = ' + v.coefs[0].toFixed(2) + ' - ' + Math.abs(v.coefs[1]).toFixed(2) + ' x log(TVL) ' + (v.coefs[2] >= 0 ? '+' : '-') + ' ' + Math.abs(v.coefs[2]).toFixed(2) + ' x growth/100 + ' + v.coefs[3].toFixed(2) + ' x chains + ' + v.coefs[4].toFixed(2) + ' x log(TVL)^2/100 + family effect' }),
        '. Size curve bends. Growth is negative: a TVL spike unmatched by market cap is worth less. ',
        'Implied = launch x token odds, from a logistic on the 518 dated peers, rankable or tokened (log TVL, age, family rate, growth, logSib), H1095 odds: P(token in the next 3 years | no token yet). The 127 set-aside pre-token protocols never train the odds. Off-list was rejected: the watchlist is pre-token by construction.'),
      el('div', { class: 'formula', text: 'implied = round(tvl x exp(' + v.coefs[0].toFixed(2) + ' - ' + Math.abs(v.coefs[1]).toFixed(2) + ' x log(tvl) ' + (v.coefs[2] >= 0 ? '+' : '-') + ' ' + Math.abs(v.coefs[2]).toFixed(2) + ' x growth/100 + ' + v.coefs[3].toFixed(2) + ' x chains + ' + v.coefs[4].toFixed(2) + ' x log(tvl)^2/100 + family) x odds )\nodds = (P(token by age+' + o.horizon_days + 'd) - P(token by age)) / (1 - P(token by age)), P from logit(' + o.coefs.map(function (c) { return c.toFixed(3); }).join(', ') + ')' }),
      el('p', { text: o.disclosure }),
      el('div', { class: 'tabs' },
        el('button', { type: 'button', 'aria-pressed': S.mtab === 'model' ? 'true' : 'false', text: 'Model', onclick: function () { S.mtab = 'model'; rend(); } }),
        el('button', { type: 'button', 'aria-pressed': S.mtab === 'valid' ? 'true' : 'false', text: 'Model & validation', onclick: function () { S.mtab = 'valid'; rend(); } })
      ),
      S.mtab === 'model' ? mTab() : vTab()
    );
  }

  function whatIf() {
    var dep = el('input', { type: 'range', min: '25', max: '20000', step: '25', value: String(S.deposit) });
    var depOut = el('output', { text: '$' + S.deposit });
    var share = el('input', { type: 'range', min: '1', max: '10', step: '0.5', value: String(S.dropShare * 100) });
    var shareOut = el('output', { text: S.dropShare * 100 + '%' });
    var hor = el('input', { type: 'range', min: '7', max: '180', step: '1', value: String(S.horizon) });
    var horOut = el('output', { text: S.horizon + ' days' });
    var toggle = el('input', { type: 'checkbox', id: 'whatif', checked: S.whatif ? 'checked' : null });
    toggle.addEventListener('change', function () { S.whatif = toggle.checked; rend(); });
    function sync() {
      S.deposit = parseInt(dep.value, 10); depOut.textContent = '$' + S.deposit;
      S.dropShare = parseFloat(share.value) / 100; shareOut.textContent = share.value + '%';
      S.horizon = parseInt(hor.value, 10); horOut.textContent = S.horizon + ' days';
      rend();
    }
    dep.addEventListener('input', sync);
    share.addEventListener('input', sync);
    hor.addEventListener('input', sync);
    var reset = el('button', { class: 'button', type: 'button', text: 'Back to model verdicts', onclick: function () { S.whatif = false; rend(); } });
    return el('section', { class: 'section panel model' },
      el('h2', { text: 'Farm verdicts' }),
      el('p', null, 'Pool 5% of launch over farmers (TVL/$10,000). ',
        el('b', { text: 'FARM: $25+/h, MARGINAL: $0-25/h, SKIP: under $0.' }),
        ' Biggest protocols are usually SKIP.'),
      el('div', { class: 'whatif' },
        el('label', null, toggle, ' Try different assumptions'),
        S.whatif ? el('div', { class: 'sliders' },
          el('div', { class: 'slider' }, el('label', { text: 'Deposit ' }, depOut), dep),
          el('div', { class: 'slider' }, el('label', { text: 'Airdrop share ' }, shareOut), share),
          el('div', { class: 'slider' }, el('label', { text: 'Horizon ' }, horOut), hor),
          reset
        ) : null
      ),
      el('p', { class: 'sub', text: S.whatif ? 'What-if: deposit $' + S.deposit + ', drop ' + Math.round(S.dropShare * 100) + '%, horizon ' + S.horizon + 'd. Implied values unchanged.' : 'As scored.' })
    );
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail' });
  dialog.addEventListener('close', function () { S.selected = null; wHash(); });

  function openD(slug) {
    var row = D.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    S.selected = slug;
    wHash();
    dialog.textContent = '';
    var p = { tvl_usd: row.tvl_usd, change_7d: row.change_7d, chains: row.chains, age_days: row.age_days, category: row.category, name: row.name, logSib: row.log_sib };
    var plan = M.farmPlan(p, row.age_days);
    var steps = M.farmStepStrings(p, row.age_days);
    var v = verd(row);
    var curO = S.whatif ? { cap: S.deposit, share: S.dropShare, days: S.horizon } : {};
    var cur = farm(row, curO);
    var capStar = (cur.gross - cur.fees - cur.timeCost - 25 * cur.hours) * 365 / (0.04 * cur.hold);
    var shareStar = (25 * cur.hours + cur.fees + cur.timeCost + cur.oppCost) * cur.farmers / cur.launch;
    var why = v.verdict === 'FARM' ? 'Why farm: $' + v.netHour + '/h beats $25/h by $' + (v.netHour - 25).toFixed(1) + '/h. Stays FARM to plan ' + usd(capStar) + '.'
      : v.verdict === 'MARGINAL' ? 'Why marginal, not farm now: $' + v.netHour + '/h is $' + (25 - v.netHour).toFixed(1) + '/h short of $25/h (clears T-bill, net ' + usd(v.net) + '). ' + (capStar > 0 ? 'Flips to FARM at plan ≤ ' + usd(capStar) + ' or share ' + (shareStar * 100).toFixed(1) + '%.' : 'No plan flips it; needs share ' + (shareStar * 100).toFixed(1) + '%.')
      : 'Why skip: $' + v.netHour + '/h is below $0 — pool share does not cover costs.' + (capStar > 0 ? ' Flips to FARM only at plan ≤ ' + usd(capStar) + '.' : ' No plan flips it; needs share ' + (shareStar * 100).toFixed(1) + '%.');
    var sensRows = [['Base', {}], ['Drop share 10%', { share: 0.10 }], ['Plan $5,000', { cap: 5000 }], ['Hold 90 days', { days: 90 }], ['TVL half', { tvl: 0.5 }], ['Odds half', { odds: 0.5 }], ['Flat 0.25x (counterfactual)', { flat: true }]].map(function (s) {
      var f = farm(row, Object.assign({}, curO, s[1]));
      return [s[0], usd(f.implied), '$' + f.netHour + '/h', f.verdict];
    });
    var recomputed = Math.max(1, Math.round(row.tvl_usd * M.predictMultiple(p, refit.vm) * M.predictOdds(p, refit.om)));
    var om = refit.om, fr = om.famRate[M.familyOf(row.category)] === undefined ? om.baseRate : om.famRate[M.familyOf(row.category)];
    var ageY = (row.age_days === null || row.age_days === undefined ? 365 : row.age_days) / 365;
    var lt = Math.log(Math.max(row.tvl_usd, 1)) - 17, gr = (row.change_7d || 0) / 100, ls = row.log_sib || 0;
    var terms = [om.w[0], om.w[1] * lt, om.w[2] * ageY, om.w[3] * fr, om.w[4] * gr, om.w[5] * ls];
    var feats = ['—', lt.toFixed(2), ageY.toFixed(2) + ' yr', fr.toFixed(3), gr.toFixed(3), ls.toFixed(2)];
    var decRows = ['Intercept', 'log TVL', 'Age', 'Family rate', 'Growth 7d', 'logSib'].map(function (t, i) {
      return [t, feats[i], (terms[i] >= 0 ? '+' : '') + terms[i].toFixed(2)];
    });
    var z = terms.reduce(function (s, t) { return s + t; }, 0);
    decRows.push(['Total (z)', '', (z >= 0 ? '+' : '') + z.toFixed(2)]);
    var pNow = M.sigmoid(z), pFut = M.sigmoid(z + om.w[2] * 3);
    var oddsLine = 'z = ' + z.toFixed(2) + ' → P(token by age) ' + Math.round(pNow * 100) + '%, P(by age+3y) ' + Math.round(pFut * 100) + '%, odds ' + Math.round((pFut - pNow) / (1 - pNow) * 100) + '%. Only the age term moves over the 3-year horizon.';
    var econRows = [['Pool', usd(cur.gross * cur.farmers)], ['Gross/farmer', usd(cur.gross)], ['Gas', usd(cur.fees)], ['Time (' + cur.hours + 'h)', usd(cur.timeCost)], ['Opp cost', usd(cur.oppCost)], ['Net', usd(cur.net)], ['Net/h', '$' + cur.netHour + '/h']];
    var peers = D.priced_peers.map(function (pp) {
      return { tvl: pp[0], mcap: pp[1], d: Math.abs(Math.log(pp[0]) - Math.log(row.tvl_usd)) };
    }).sort(function (a, b) { return a.d - b.d; }).slice(0, 5);
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'kicker', text: 'Rank ' + row.rank + ' of ' + D.board_size + ' · rank range #' + row.rank_lo + '-#' + row.rank_hi + ' · ' + row.lane }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: cat(row.category) + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })
      ),
      el('button', { class: 'close', type: 'button', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value — launch value times token odds' }),
      el('div', { class: 'equation' }, [
        ['TVL', usd(row.tvl_usd)],
        ['Fitted multiple', 'x' + row.multiple.toFixed(3)],
        ['Launch value', usd(row.launch_value_usd)],
        ['Token odds', Math.round(row.token_odds * 100) + '%'],
        ['Implied value', usd(row.implied_value_usd)],
        ['Bootstrap P25-P75', usd(row.p25) + ' - ' + usd(row.p75)]
      ].map(function (e) { return el('div', null, el('span', { text: e[0] }), el('b', { class: 'num', text: e[1] })); })),
      el('p', { class: 'check-line ' + (recomputed === row.implied_value_usd ? 'ok' : 'warn'), text: 'Refit here: ' + usd(recomputed) + (recomputed === row.implied_value_usd ? ' — same as board.json.' : ' — differs from the board.') + ' An estimate, not a price.' })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Log-odds, term by term' }),
      el('div', { class: 'table-wrap' }, tbl(['Log-odds term', 'Feature', 'Contribution'], decRows)),
      el('p', { class: 'sub', text: oddsLine })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Nearest priced peers' }),
      el('p', { class: 'sub', text: 'Closest in TVL trade at x' + peers.map(function (pp) { return (pp.mcap / pp.tvl).toFixed(2); }).join(', x') + '. Fitted x' + row.multiple.toFixed(2) + ' sits among them.' })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm verdict — ' + v.verdict }),
      el('p', null, 'Pool 5% of launch value (' + usd(row.launch_value_usd * 0.05) + ') over ' + v.farmers.toLocaleString('en-US') + ' farmers = ' + usd(v.gross) + ' gross. Minus gas ' + usd(v.fees) + ', time ' + usd(v.timeCost) + ', opp. cost ' + usd(v.oppCost) + ' = ' + usd(v.net) + ' net, or $' + v.netHour + '/h. ',
        el('b', { text: v.verdict === 'FARM' ? 'Worth farming.' : v.verdict === 'MARGINAL' ? 'Marginal.' : 'Not worth farming — try what-if.' })),
      el('p', { text: why }),
      el('h4', { text: 'Economics at your scenario' }),
      el('div', { class: 'table-wrap' }, tbl(['Economics', 'Amount'], econRows)),
      el('h4', { text: 'Sensitivity — one assumption at a time' }),
      el('div', { class: 'table-wrap' }, tbl(['If…', 'Implied', 'Net/h', 'Verdict'], sensRows))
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
      el('p', { text: 'Token Launch Radar ' + D.model_version + ' · DefiLlama ' + D.as_of + '. Implied values are a model, not a price.' })
    );
  }

  function rend() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(mast());
    shell.appendChild(lede());
    shell.appendChild(integ());
    shell.appendChild(spot());
    shell.appendChild(controls());
    if (S.tab === 'pre-token') shell.appendChild(acct());
    if (S.tab === 'pre-token') shell.appendChild(neverF());
    if (S.tab === 'pre-token') shell.appendChild(closeM());
    shell.appendChild(S.tab === 'pre-token' ? boardT() : liveT());
    if (S.tab === 'pre-token') {
      shell.appendChild(whatIf());
      shell.appendChild(evi());
    }
    shell.appendChild(foot());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (S.selected) openD(S.selected);
  }

  rHash();
  rend();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
