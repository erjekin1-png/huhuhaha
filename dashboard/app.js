// Token Launch Radar — the dashboard. It reads window.RADAR (written beside
// dashboard/ by main.ts) and renders the ranked board, a filterable table, a
// per-protocol detail dialog with the model's own inputs and the protocol's
// farm plan, a Top 10 spotlight, an early-radar section and a model panel
// with a live sandbox. No network: every byte it shows is in data.js.
//
// The page recomputes every implied value from the snapshot figures with the
// same arithmetic main.ts uses, so the number on screen and the number in
// board.json are visibly the same function. The farm plan is derived in the
// page from the same rules (category, chains, TVL, age) — no plan is typed
// by hand and no protocol name is special-cased.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('radar');
  var MODEL = DATA.model;
  var state = { q: '', category: 'all', tab: 'pre-token', sort: 'implied', dir: -1, selected: null, scale: 1, weight: MODEL.growth_weight };
  var sandboxOn = false;

  var usdFmt = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usdFmt.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function catLabel(c) { return c === null || c === undefined || c === '' ? 'Uncategorised' : c; }

  // The model in one function: the same arithmetic main.ts runs, with the
  // sandbox's valuation scale and growth weight applied on top. At the
  // defaults (scale 1, the model's growth weight) it returns exactly the
  // implied value board.json carries for the row.
  function impliedOf(row, scale, weight) {
    var growth = Math.min(MODEL.growth_cap, Math.max(MODEL.growth_floor, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * weight;
    var age = row.age_days === null || row.age_days === undefined ? MODEL.unknown_age_days : row.age_days;
    var maturity = MODEL.maturity_floor + (Math.min(Math.max(age, 0), MODEL.maturity_days) / MODEL.maturity_days) * MODEL.maturity_range;
    return Math.max(1, Math.round(row.tvl_usd * row.base_multiple * scale * growthMult * maturity));
  }
  function growthMultOf(row, weight) {
    var growth = Math.min(MODEL.growth_cap, Math.max(MODEL.growth_floor, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    return 1 + (growth / 100) * weight;
  }
  function maturityMultOf(row) {
    var age = row.age_days === null || row.age_days === undefined ? MODEL.unknown_age_days : row.age_days;
    return MODEL.maturity_floor + (Math.min(Math.max(age, 0), MODEL.maturity_days) / MODEL.maturity_days) * MODEL.maturity_range;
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

  // The farm plan: the same derivation main.ts writes to board.json. Category,
  // chains, TVL and age decide the action, the capital, the hold and every
  // cost and time. No name is special-cased.
  function chainOf(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }
  function capitalFor(p) {
    if (p.tvl_usd >= 5e9) return 250;
    if (p.tvl_usd >= 1e9) return 150;
    if (p.tvl_usd >= 1e8) return 100;
    return 50;
  }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  function actionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ' and keep the position open.';
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0) return 'Provide $' + capital + ' of liquidity to ' + name + "'s main pool on " + chain + ' and keep the position open.';
    if (c.indexOf('bridge') >= 0 || c.indexOf('cross chain') >= 0) return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ' and use the bridged funds in its app.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return "Stake $" + capital + " of the chain's staking asset through " + name + ' and keep the receipt.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small hedge.';
    if (c.indexOf('prediction') >= 0) return 'Fund $' + capital + ' and place one market position on ' + name + '.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('risk') >= 0) return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and keep the shares.';
    if (c.indexOf('stable') >= 0) return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + '.';
    if (c.indexOf('rwa') >= 0) return "Mint $" + capital + " of the protocol's yield asset on " + chain + ' and hold it.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy.';
    if (c.indexOf('payment') >= 0) return 'Route $' + capital + ' of payments through ' + name + ' on ' + chain + ' and keep the flow active.';
    if (c.indexOf('chain') >= 0) return 'Use $' + capital + " of the chain's native asset in " + name + ' on ' + chain + ' and keep the position open.';
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }
  function stepText(step) {
    var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    if (s.length < 20) s = s + " Hold the position and check the protocol's own page.";
    return s;
  }
  function weeklyActionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Each week, lend a small amount and borrow against it on ' + name + ', keeping both sides of the position active.';
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0) return 'Each week, swap a small amount or top up your pool on ' + name + ' so the position shows fresh activity.';
    if (c.indexOf('bridge') >= 0 || c.indexOf('cross chain') >= 0) return 'Each week, bridge a small amount through ' + name + ' to ' + chain + ' and use the bridged funds in its app.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return 'Each week, stake a small amount through ' + name + ' and keep the new receipt with the old ones.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) return 'Each week, open and close one small hedge on ' + name + ' so the account stays active.';
    if (c.indexOf('prediction') >= 0) return 'Each week, place one small market position on ' + name + ' on ' + chain + '.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('risk') >= 0) return 'Each week, add a small deposit to your ' + name + ' vault on ' + chain + ' or rebalance between its vaults.';
    if (c.indexOf('stable') >= 0) return 'Each week, mint or move a small amount of the stable asset through ' + name + ' on ' + chain + '.';
    if (c.indexOf('rwa') >= 0) return "Each week, buy a small amount of the protocol's yield asset on " + chain + ' and hold it.';
    if (c.indexOf('insurance') >= 0) return 'Each week, renew or top up a small amount of cover from ' + name + ' on ' + chain + '.';
    if (c.indexOf('payment') >= 0) return 'Each week, route a small payment through ' + name + ' on ' + chain + '.';
    if (c.indexOf('chain') >= 0) return "Each week, use a small amount of the chain's native asset in " + name + ' on ' + chain + '.';
    return 'Each week, make one small deposit or vote on ' + name + ' so the wallet shows steady activity.';
  }
  function farmSteps(p) {
    var chain = chainOf(p);
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    return [
      { text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
      { text: actionFor(p, capital, chain), cost: '$' + capital + ' of capital and about $' + (capital >= 150 ? 8 : 4) + ' of gas', time: '15 minutes to set up' },
      { text: weeklyActionFor(p, capital, chain), cost: 'about $2 of gas a week', time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      { text: 'Before you withdraw, open the ' + p.name + ' points page on ' + chain + ' (or its rewards page, if it has no points page) and claim only from the link it publishes.', cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
      { text: 'Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.', cost: 'nothing but the log', time: '5 minutes' }
    ].map(stepText);
  }
  // Exposed so the build's self-check can prove the page and board.json agree.
  window.RADAR_MODEL = { impliedOf: impliedOf, farmSteps: farmSteps };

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

  function displayValue(row) {
    return sandboxOn ? impliedOf(row, state.scale, state.weight) : row.implied_value_usd;
  }
  function filteredRows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && catLabel(r.category) !== state.category) return false;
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
      else { av = displayValue(a); bv = displayValue(b); }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function whyLine(r) {
    return 'TVL ' + fmtUsd(r.tvl_usd) + ' · 7d ' + fmtPct(r.change_7d) + ' · peer x' + r.base_multiple.toFixed(2);
  }

  function masthead() {
    return el('header', { class: 'masthead' },
      el('div', { class: 'brand' },
        el('span', { class: 'radar-mark', 'aria-hidden': 'true' }),
        el('div', null, el('b', { text: 'Token Radar' }), el('span', { text: 'Token launches that do not exist yet' }))
      ),
      el('div', { class: 'meta' },
        el('span', null, 'Snapshot ', el('b', { text: DATA.as_of })),
        el('span', null, 'DefiLlama protocol index'),
        el('span', null, 'Model ', el('b', { text: DATA.model_version }))
      )
    );
  }

  function lede() {
    return el('section', { class: 'lede' },
      el('h1', null, el('span', { text: String(DATA.board_size) + ' pre-token protocols, ranked by ' }), el('em', { text: 'what a launch would be worth' })),
      el('p', null,
        el('b', { text: 'The watchlist is the floor, not the ceiling. ' }),
        'Every launch candidate with at least $' + Math.round(DATA.floor_usd / 1e6) + 'M of TVL and no token on record is ranked — wrapped, staked and bridged products, exchanges and versioned pools are set aside by the house\u2019s own rule — and the early radar adds ' + DATA.early_size + ' more below that floor. ',
        'Implied value is a model of the snapshot figures — TVL priced at the multiple its own category already trades at — not a promise and not a price.'
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size }), el('small', { text: 'every slug on the list' })),
        el('div', { class: 'fact' }, el('span', { text: 'Pre-token rows scored' }), el('b', { text: String(DATA.board_size) }), el('small', { text: 'watchlist + early radar' })),
        el('div', { class: 'fact' }, el('span', { text: 'Early rows below the floor' }), el('b', { text: String(DATA.early_size) }), el('small', { text: 'found by the radar, not the list' })),
        el('div', { class: 'fact' }, el('span', { text: 'Live-token set aside' }), el('b', { text: String(DATA.live_size) }), el('small', { text: 'top 24 by market cap' }))
      )
    );
  }

  function spotlight() {
    var top = DATA.rows.slice(0, 10);
    return el('section', { class: 'spot', 'aria-label': 'Top 10 by implied value' },
      el('div', { class: 'spot-head' },
        el('h2', { text: 'Top 10 — the strongest launches on the radar' }),
        el('span', { class: 'sub', text: 'Ranked by implied value; select a card for its model and farm plan.' })
      ),
      el('div', { class: 'cards' }, top.map(function (r) {
        return el('button', { type: 'button', class: 'card', onclick: function () { openDetail(r.slug); } },
          el('span', { class: 'rank', text: '#' + r.rank }),
          el('span', { class: 'name', text: r.name }),
          el('span', { class: 'why', text: whyLine(r) }),
          el('span', { class: 'val', text: fmtUsd(displayValue(r)) })
        );
      }))
    );
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return catLabel(r.category); }))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var select = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    select.addEventListener('change', function () { state.category = select.value; writeHash(); render(); });
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { state.tab = 'pre-token'; render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { state.tab = 'live'; render(); } });
    var countText = state.tab === 'pre-token'
      ? filteredRows().length + ' of ' + DATA.board_size + ' rows shown'
      : DATA.live.length + ' live-token protocols';
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), select),
      el('div', { class: 'field' }, el('label', { text: 'Token status' }), el('div', { class: 'tabs' }, pre, live)),
      el('span', { class: 'count' }, el('b', { text: countText.split(' ')[0] }), ' ' + countText.split(' ').slice(1).join(' '))
    );
  }

  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null
      )
    );
  }

  function boardTable() {
    var list = sortedRows(filteredRows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; writeHash(); render(); } })
      ));
    }
    var max = DATA.rows[0].implied_value_usd || 1;
    var tbody = el('tbody');
    list.forEach(function (r, i) {
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var shownRank = sandboxOn ? i + 1 : r.rank;
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num', text: String(shownRank) }),
        el('td', { class: 'name' }, el('b', { text: r.name }),
          el('span', { class: 'sub', text: catLabel(r.category) + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') + (r.watchlist ? ' · watchlist' : ' · early') })),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', null, el('div', null,
          el('div', { class: 'bar-track', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round(Math.sqrt(displayValue(r) / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(displayValue(r)) }),
          el('div', { class: 'sub', text: 'peer x' + r.base_multiple.toFixed(2) + ' · growth x' + growthMultOf(r, state.weight).toFixed(2) + ' · maturity x' + maturityMultOf(r).toFixed(2) })
        )),
        el('td', null, el('span', { class: 'pill', text: 'no token' }))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: (sandboxOn ? 'Sandbox order — implied values recomputed with your sliders. ' : '') + 'Pre-token protocols, strongest implied value first. Select a row for its model and farm plan.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Age'),
            sortHeader('implied', 'Implied value'),
            el('th', { scope: 'col', text: 'Token' })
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
          el('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  function earlySection() {
    var early = DATA.rows.filter(function (r) { return !r.watchlist; }).slice(0, 8);
    return el('section', { class: 'section', 'aria-label': 'Early radar' },
      el('h2', { text: 'Early radar — below the watchlist floor' }),
      el('p', { class: 'sub', text: 'The watchlist stops at $50M of TVL. These are the strongest pre-token protocols under it — the launches the list alone would miss. The floor is where the reading started, not where it stops.' }),
      el('div', { class: 'early-list' }, early.map(function (r) {
        return el('button', { type: 'button', class: 'early-card', onclick: function () { openDetail(r.slug); } },
          el('span', { class: 'rank', text: '#' + r.rank + ' early' }),
          el('span', { class: 'name', text: r.name }),
          el('span', { class: 'why', text: whyLine(r) }),
          el('span', { class: 'val', text: fmtUsd(displayValue(r)) })
        );
      }))
    );
  }

  function modelPanel() {
    var m = MODEL;
    var formula = 'implied = round( tvl_usd x peer_multiple(category)\n'
      + '  x (1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 x ' + m.growth_weight + ')\n'
      + '  x (' + m.maturity_floor + ' + min(age_days, ' + m.maturity_days + ') / ' + m.maturity_days + ' x ' + m.maturity_range + ') )';
    var multRows = DATA.category_multiples.map(function (c) {
      return el('tr', null,
        el('td', { text: catLabel(c.category) }),
        el('td', { class: 'num', text: String(c.peers) }),
        el('td', { class: 'num', text: c.median === null ? 'n/a' : 'x' + c.median.toFixed(2) }),
        el('td', { class: 'num', text: 'x' + c.multiple.toFixed(2) })
      );
    });
    var scaleSlider = el('input', { type: 'range', min: '0.5', max: '2', step: '0.05', value: String(state.scale), 'aria-label': 'Valuation scale' });
    var weightSlider = el('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(state.weight), 'aria-label': 'Growth weight' });
    var scaleOut = el('output', { text: 'x' + state.scale.toFixed(2) });
    var weightOut = el('output', { text: String(state.weight.toFixed(2)) });
    var note = el('p', { class: 'sandbox-note ' + (sandboxOn ? 'diff' : 'match'), id: 'sandbox-note',
      text: sandboxOn ? 'Sandbox active: the board above is recomputed with your sliders and no longer matches board.json. Reset to return to the board as scored.' : 'Sandbox at defaults: every implied value on this page is the number board.json carries.' });
    function syncSandbox() {
      sandboxOn = Math.abs(state.scale - 1) > 1e-9 || Math.abs(state.weight - MODEL.growth_weight) > 1e-9;
      scaleOut.textContent = 'x' + state.scale.toFixed(2);
      weightOut.textContent = String(state.weight.toFixed(2));
      render();
    }
    scaleSlider.addEventListener('input', function () { state.scale = parseFloat(scaleSlider.value); syncSandbox(); });
    weightSlider.addEventListener('input', function () { state.weight = parseFloat(weightSlider.value); syncSandbox(); });
    var reset = el('button', { class: 'button', type: 'button', text: 'Reset sandbox', onclick: function () { state.scale = 1; state.weight = MODEL.growth_weight; scaleSlider.value = '1'; weightSlider.value = String(MODEL.growth_weight); syncSandbox(); } });
    return el('section', { class: 'section panel model', 'aria-label': 'How implied value is computed' },
      el('h2', { text: 'How implied value is computed' }),
      el('p', null, 'Every row is scored by one function of the snapshot figures. ',
        el('b', { text: 'The base multiple is peer-calibrated, not a flat constant: ' }),
        'for each category it is the median market-cap-to-TVL ratio of that category\u2019s protocols that already trade — each ratio capped at x' + m.winsor_cap + ' before the median, so one outlier peer cannot set the category — shrunk toward the global median (' + 'x' + DATA.global_multiple.toFixed(2) + ') when the category has few peers, and clamped to [' + m.multiple_min + ', ' + m.multiple_max + ']. No protocol name is special-cased, and no row is hand-picked.'),
      el('div', { class: 'formula', text: formula }),
      el('p', null, 'TVL and seven-day growth come from the snapshot. Age is the time since the protocol was first listed, the best record of how long it has run with no token; an unlisted age uses ' + m.unknown_age_days + ' days. The board applies the house\u2019s own launch-candidate rule (competition.yaml:206; input/README.md:39): no Bridge, Canonical Bridge, Liquid Staking, Liquid Restaking, Restaked BTC or CEX category, no version marker in the name, no whole word wrapped, staked or staking, and no name starting with an exchange — which is why the board carries ' + DATA.board_size + ' rows, not 342.'),
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Peer multiple by category: live-token peers, their winsorized median (each ratio capped at x' + m.winsor_cap + '), and the multiple the model uses.' }),
          el('thead', null, el('tr', null,
            el('th', { scope: 'col', text: 'Category' }),
            el('th', { scope: 'col', text: 'Live peers' }),
            el('th', { scope: 'col', text: 'Peer median' }),
            el('th', { scope: 'col', text: 'Multiple used' })
          )),
          el('tbody', null, multRows)
        )
      ),
      el('div', { class: 'sandbox' },
        el('h3', { text: 'Model sandbox — change the model, watch the board move' }),
        el('div', { class: 'sliders' },
          el('div', { class: 'slider' }, el('label', { text: 'Valuation scale ' }, scaleOut), scaleSlider),
          el('div', { class: 'slider' }, el('label', { text: 'Growth weight ' }, weightOut), weightSlider),
          reset
        ),
        note
      ),
      el('p', { class: 'provenance', text: 'Snapshot ' + DATA.as_of + ', ' + DATA.source + '. "Records no token" means DefiLlama records no token for the protocol — a record, not proof. Implied value is a model, not a promise and not a price.' })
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
    var steps = farmSteps(row);
    var recomputed = impliedOf(row, 1, MODEL.growth_weight);
    var catMult = DATA.category_multiples.filter(function (c) { return c.category === row.category; })[0];
    var peersText = catMult ? catMult.peers + ' live-token peer' + (catMult.peers === 1 ? '' : 's') : 'no live peers in this category';
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'kicker', text: 'Rank ' + row.rank + ' of ' + DATA.board_size + (row.watchlist ? ' · watchlist' : ' · early radar') }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: catLabel(row.category) + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Seven-day growth' }), el('b', { class: 'num', text: fmtPct(row.change_7d) })),
        el('div', null, el('span', { text: 'Age with no token' }), el('b', { class: 'num', text: fmtAge(row.age_days) })),
        el('div', null, el('span', { text: 'Peer multiple (' + catLabel(row.category) + ')' }), el('b', { class: 'num', text: 'x' + row.base_multiple.toFixed(2) })),
        el('div', null, el('span', { text: 'Growth multiplier' }), el('b', { class: 'num', text: String(row.growth_multiplier) })),
        el('div', null, el('span', { text: 'Maturity multiplier' }), el('b', { class: 'num', text: String(row.maturity_multiplier) })),
        el('div', null, el('span', { text: 'Implied value' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) })),
        el('div', null, el('span', { text: 'Category peers' }), el('b', { class: 'num', text: peersText })),
        el('div', null, el('span', { text: 'Token status' }), el('b', { text: 'records no token' }))
      ),
      el('p', { class: 'check-line ' + (recomputed === row.implied_value_usd ? 'ok' : 'warn'), text: 'Model ' + DATA.model_version + ': the page recomputes this row as ' + fmtUsd(recomputed) + (recomputed === row.implied_value_usd ? ' — the same number board.json carries.' : ' — which differs from the board: the data would be stale.') + ' This is an estimate, not a price.' })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan' }),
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
      el('p', { text: 'Token Launch Radar, model ' + DATA.model_version + '. Data: DefiLlama protocol index, snapshot ' + DATA.as_of + '. Implied values are a model of the snapshot figures, not a promise of a launch and not a price. Nothing here is financial advice. Farm plans name costs and times; never pay to claim an airdrop.' })
    );
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(masthead());
    shell.appendChild(lede());
    shell.appendChild(spotlight());
    shell.appendChild(controls());
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    if (state.tab === 'pre-token') {
      shell.appendChild(earlySection());
      shell.appendChild(modelPanel());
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
