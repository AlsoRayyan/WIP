/* Finances — expense & savings tracker. All data is kept in localStorage. */
(() => {
  'use strict';

  const STORAGE_KEY = 'finances-app-v1';
  const THEME_KEY = 'finances-app-theme';

  const DEFAULT_CATEGORIES = [
    { name: 'Housing', type: 'expense', color: '#257de0', budget: 0 },
    { name: 'Food & Groceries', type: 'expense', color: '#f47230', budget: 0 },
    { name: 'Transport', type: 'expense', color: '#00b894', budget: 0 },
    { name: 'Utilities & Bills', type: 'expense', color: '#f2a600', budget: 0 },
    { name: 'Shopping', type: 'expense', color: '#ee7fac', budget: 0 },
    { name: 'Health', type: 'expense', color: '#008a17', budget: 0 },
    { name: 'Entertainment', type: 'expense', color: '#6a4ce2', budget: 0 },
    { name: 'Other', type: 'expense', color: '#888888', budget: 0 },
    { name: 'Salary', type: 'income', color: '#257de0', budget: 0 },
    { name: 'Freelance', type: 'income', color: '#00b894', budget: 0 },
    { name: 'Other income', type: 'income', color: '#888888', budget: 0 },
  ];

  // ---------- state ----------
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const todayISO = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const monthOf = (iso) => iso.slice(0, 7);

  function freshState() {
    return {
      version: 2,
      currency: 'MVR',
      usdRate: 15.42, // main-currency units per 1 USD
      categories: DEFAULT_CATEGORIES.map((c) => ({ ...c, id: uid() })),
      transactions: [],
      goals: [],
    };
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return freshState();
      return normalize(JSON.parse(raw));
    } catch (e) {
      console.error('Could not load saved data', e);
      return freshState();
    }
  }

  function normalize(s) {
    const base = freshState();
    if (!s || typeof s !== 'object') return base;
    // v1 -> v2: switch the main currency to MVR (v1 defaulted to USD)
    const upgrading = !s.version;
    const currency = upgrading ? 'MVR' : (typeof s.currency === 'string' ? s.currency : base.currency);
    return {
      version: 2,
      currency,
      usdRate: Number(s.usdRate) > 0 ? Number(s.usdRate) : base.usdRate,
      categories: Array.isArray(s.categories) && s.categories.length ? s.categories : base.categories,
      transactions: Array.isArray(s.transactions) ? s.transactions : [],
      goals: Array.isArray(s.goals) ? s.goals.map((g) => ({ contributions: [], ...g, currency: g.currency || currency })) : [],
    };
  }

  let state = load();
  const save = () => localStorage.setItem(STORAGE_KEY, JSON.stringify(state));

  const ui = {
    month: monthOf(todayISO()),
    editingTxId: null,
    txType: 'expense',
    quickType: 'expense',
  };

  // ---------- helpers ----------
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const round2 = (n) => Math.round(n * 100) / 100;

  function money(n, opts = {}) {
    try {
      return new Intl.NumberFormat(undefined, {
        style: 'currency', currency: opts.currency || state.currency,
        maximumFractionDigits: opts.compact ? 1 : 2,
        notation: opts.compact ? 'compact' : 'standard',
      }).format(n);
    } catch {
      return `${opts.currency || state.currency} ${n.toFixed(2)}`;
    }
  }

  function monthLabel(ym, short = false) {
    const [y, m] = ym.split('-').map(Number);
    return new Date(y, m - 1, 1).toLocaleDateString(undefined, short ? { month: 'short' } : { month: 'long', year: 'numeric' });
  }

  function shiftMonth(ym, delta) {
    const [y, m] = ym.split('-').map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }

  const catById = (id) => state.categories.find((c) => c.id === id);
  const catName = (id) => catById(id)?.name ?? 'Uncategorized';
  const catColor = (id) => catById(id)?.color ?? '#888888';

  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => (t.hidden = true), 2200);
  }

  const isUsdGoal = (g) => g.currency === 'USD' && state.currency !== 'USD';
  const gm = (g, n, opts = {}) => money(n, { ...opts, currency: g.currency });
  const goalSaved = (g) => round2(g.contributions.reduce((s, c) => s + c.amount, 0));

  function monthTotals(ym) {
    let income = 0, expense = 0;
    for (const t of state.transactions) {
      if (monthOf(t.date) !== ym) continue;
      if (t.type === 'income') income += t.amount; else expense += t.amount;
    }
    return { income: round2(income), expense: round2(expense), net: round2(income - expense) };
  }

  // ---------- tooltip ----------
  const tip = $('#tooltip');
  function showTip(evt, html) {
    tip.innerHTML = html;
    tip.hidden = false;
    const pad = 14;
    const r = tip.getBoundingClientRect();
    let x = evt.clientX + pad, y = evt.clientY + pad;
    if (x + r.width > window.innerWidth - 8) x = evt.clientX - r.width - pad;
    if (y + r.height > window.innerHeight - 8) y = evt.clientY - r.height - pad;
    tip.style.left = `${x}px`;
    tip.style.top = `${y}px`;
  }
  const hideTip = () => (tip.hidden = true);

  // ---------- forms ----------
  function categoryOptions(type, selected) {
    return state.categories
      .filter((c) => c.type === type)
      .map((c) => `<option value="${c.id}" ${c.id === selected ? 'selected' : ''}>${esc(c.name)}</option>`)
      .join('');
  }

  function txFormHTML(type, tx) {
    return `
      <label>Type
        <span class="seg" data-seg>
          <button type="button" data-type="expense" class="${type === 'expense' ? 'on' : ''}">Expense</button>
          <button type="button" data-type="income" class="${type === 'income' ? 'on' : ''}">Income</button>
        </span>
      </label>
      <label>Amount<input name="amount" type="number" step="0.01" min="0.01" required value="${tx ? tx.amount : ''}" /></label>
      <label>Category<select name="category" required>${categoryOptions(type, tx?.category)}</select></label>
      <label>Date<input name="date" type="date" required value="${tx ? tx.date : todayISO()}" /></label>
      <label>Note<input name="note" maxlength="120" placeholder="Optional" value="${esc(tx?.note ?? '')}" /></label>
      <div class="form-actions">
        <button class="btn primary" type="submit">${tx ? 'Save changes' : 'Add'}</button>
        ${tx ? '<button class="btn" type="button" data-cancel>Cancel</button>' : ''}
      </div>`;
  }

  function wireTxForm(form, getType, setType, onSubmit) {
    form.addEventListener('click', (e) => {
      const b = e.target.closest('[data-type]');
      if (b) {
        setType(b.dataset.type);
        $$('[data-type]', form).forEach((x) => x.classList.toggle('on', x === b));
        form.category.innerHTML = categoryOptions(b.dataset.type);
      }
      if (e.target.closest('[data-cancel]')) {
        ui.editingTxId = null;
        renderTxForm();
      }
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const amount = round2(parseFloat(form.amount.value));
      if (!(amount > 0)) return toast('Enter an amount greater than 0');
      onSubmit({
        type: getType(),
        amount,
        category: form.category.value,
        date: form.date.value,
        note: form.note.value.trim(),
      });
    });
  }

  function renderQuickForm() {
    const f = $('#quick-form');
    f.innerHTML = txFormHTML(ui.quickType);
  }

  function renderTxForm() {
    const tx = ui.editingTxId ? state.transactions.find((t) => t.id === ui.editingTxId) : null;
    if (tx) ui.txType = tx.type;
    $('#tx-form-title').textContent = tx ? 'Edit transaction' : 'Add transaction';
    $('#tx-form').innerHTML = txFormHTML(ui.txType, tx);
  }

  function addTransaction(data) {
    state.transactions.push({ id: uid(), ...data });
    save();
    ui.month = monthOf(data.date);
    toast(`${data.type === 'income' ? 'Income' : 'Expense'} of ${money(data.amount)} added`);
    renderAll();
  }

  // ---------- dashboard ----------
  function renderStats() {
    const { income, expense, net } = monthTotals(ui.month);
    $('#stat-income').textContent = money(income);
    $('#stat-expense').textContent = money(expense);
    const netEl = $('#stat-net');
    netEl.textContent = (net > 0 ? '+' : '') + money(net);
    netEl.className = 'stat-value ' + (net > 0 ? 'pos' : net < 0 ? 'neg' : '');
    $('#stat-rate').textContent = income > 0 ? `Saving rate ${Math.round((net / income) * 100)}%` : '';

    const segStat = (goals, cur, valEl, subEl) => {
      const saved = round2(goals.reduce((t, g) => t + goalSaved(g), 0));
      const target = goals.reduce((t, g) => t + g.target, 0);
      $(valEl).textContent = money(saved, { currency: cur });
      const parts = [];
      if (goals.length) parts.push(`${Math.round((saved / (target || 1)) * 100)}% of ${money(target, { currency: cur, compact: true })}`);
      if (cur === 'USD' && state.currency !== 'USD' && saved) parts.push(`≈ ${money(saved * state.usdRate, { compact: true })}`);
      $(subEl).textContent = parts.join(' · ') || 'No goals yet';
    };
    segStat(state.goals.filter((g) => !isUsdGoal(g)), state.currency, '#stat-saved', '#stat-saved-sub');
    segStat(state.goals.filter(isUsdGoal), 'USD', '#stat-usd', '#stat-usd-sub');
    $('#stat-saved-label').textContent = `Savings (${state.currency})`;
    $('#stat-usd-tile').hidden = state.currency === 'USD';
  }

  function niceMax(v) {
    if (v <= 0) return 100;
    const exp = Math.pow(10, Math.floor(Math.log10(v)));
    const f = v / exp;
    const step = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
    return step * exp;
  }

  function renderTrendChart() {
    const months = [];
    for (let i = 5; i >= 0; i--) months.push(shiftMonth(ui.month, -i));
    const data = months.map((m) => ({ m, ...monthTotals(m) }));
    const max = niceMax(Math.max(...data.map((d) => Math.max(d.income, d.expense))));

    const W = 560, H = 240, padL = 56, padR = 8, padT = 10, padB = 28;
    const plotW = W - padL - padR, plotH = H - padT - padB;
    const groupW = plotW / months.length;
    const barW = Math.min(22, (groupW - 20) / 2);
    const gap = 2;
    const y = (v) => padT + plotH - (v / max) * plotH;

    // rounded top only, square at baseline
    const barPath = (x, v) => {
      const top = y(v), base = padT + plotH, h = base - top;
      if (h <= 0) return '';
      const r = Math.min(4, h, barW / 2);
      return `M${x},${base}V${top + r}Q${x},${top} ${x + r},${top}H${x + barW - r}Q${x + barW},${top} ${x + barW},${top + r}V${base}Z`;
    };

    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Income and expenses for the last six months">`;
    for (let i = 0; i <= 4; i++) {
      const v = (max / 4) * i, yy = y(v);
      svg += `<line class="${i === 0 ? 'baseline' : 'gridline'}" x1="${padL}" x2="${W - padR}" y1="${yy}" y2="${yy}" />`;
      svg += `<text x="${padL - 8}" y="${yy + 4}" text-anchor="end">${esc(money(v, { compact: true }))}</text>`;
    }
    data.forEach((d, i) => {
      const gx = padL + i * groupW;
      const cx = gx + groupW / 2;
      const x1 = cx - barW - gap / 2, x2 = cx + gap / 2;
      svg += `<path class="bar-income" d="${barPath(x1, d.income)}" />`;
      svg += `<path class="bar-expense" d="${barPath(x2, d.expense)}" />`;
      svg += `<text x="${cx}" y="${H - 8}" text-anchor="middle" ${d.m === ui.month ? 'style="fill:var(--text);font-weight:600"' : ''}>${esc(monthLabel(d.m, true))}</text>`;
      svg += `<rect class="hit" data-i="${i}" x="${gx}" y="${padT}" width="${groupW}" height="${plotH}" rx="6" />`;
    });
    svg += '</svg>';

    const el = $('#trend-chart');
    el.innerHTML = svg;
    $$('.hit', el).forEach((r) => {
      const d = data[+r.dataset.i];
      const html = `<div class="tt-title">${esc(monthLabel(d.m))}</div>
        <div class="tt-row"><span><i class="swatch s-income"></i>Income</span><span>${esc(money(d.income))}</span></div>
        <div class="tt-row"><span><i class="swatch s-expense"></i>Expenses</span><span>${esc(money(d.expense))}</span></div>
        <div class="tt-row"><span>Net</span><span>${esc((d.net > 0 ? '+' : '') + money(d.net))}</span></div>`;
      r.addEventListener('mousemove', (e) => showTip(e, html));
      r.addEventListener('mouseleave', hideTip);
      r.addEventListener('click', () => { ui.month = d.m; renderAll(); });
    });
  }

  function categorySpend(ym) {
    const map = new Map();
    for (const t of state.transactions) {
      if (t.type !== 'expense' || monthOf(t.date) !== ym) continue;
      map.set(t.category, (map.get(t.category) || 0) + t.amount);
    }
    return map;
  }

  function renderCategoryChart() {
    const spend = categorySpend(ui.month);
    const rows = [...spend.entries()].map(([id, v]) => ({ id, v: round2(v) })).sort((a, b) => b.v - a.v);
    const total = rows.reduce((s, r) => s + r.v, 0);
    $('#cat-sub').textContent = `${monthLabel(ui.month)} · ${money(total)} total`;
    const el = $('#category-chart');
    if (!rows.length) {
      el.innerHTML = '<p class="empty">No expenses recorded this month.</p>';
      return;
    }
    const max = rows[0].v;
    el.innerHTML = rows.map((r) => `
      <div class="hbar-row" data-id="${r.id}">
        <div class="hbar-label" title="${esc(catName(r.id))}">${esc(catName(r.id))}</div>
        <div class="hbar-track"><div class="hbar-fill" style="width:${(r.v / max) * 100}%"></div></div>
        <div class="hbar-val">${esc(money(r.v))}<small>${Math.round((r.v / total) * 100)}%</small></div>
      </div>`).join('');
    $$('.hbar-row', el).forEach((row) => {
      const r = rows.find((x) => x.id === row.dataset.id);
      const count = state.transactions.filter((t) => t.type === 'expense' && t.category === r.id && monthOf(t.date) === ui.month).length;
      const html = `<div class="tt-title">${esc(catName(r.id))}</div>
        <div class="tt-row"><span>Spent</span><span>${esc(money(r.v))}</span></div>
        <div class="tt-row"><span>Share</span><span>${Math.round((r.v / total) * 100)}%</span></div>
        <div class="tt-row"><span>Transactions</span><span>${count}</span></div>`;
      row.addEventListener('mousemove', (e) => showTip(e, html));
      row.addEventListener('mouseleave', hideTip);
    });
  }

  function progressClass(pct, isBudget) {
    if (isBudget) return pct > 100 ? 'over' : pct >= 85 ? 'near' : '';
    return pct >= 100 ? 'done' : '';
  }

  function renderBudgets() {
    const spend = categorySpend(ui.month);
    const budgeted = state.categories.filter((c) => c.type === 'expense' && c.budget > 0);
    const el = $('#budgets-list');
    if (!budgeted.length) {
      el.innerHTML = '<p class="muted">No budgets set. Add monthly limits per category in the Data tab.</p>';
      return;
    }
    el.innerHTML = budgeted.map((c) => {
      const spent = round2(spend.get(c.id) || 0);
      const pct = (spent / c.budget) * 100;
      const cls = progressClass(pct, true);
      const status = cls === 'over' ? `<span class="status-label neg">▲ Over by ${esc(money(spent - c.budget))}</span>`
        : cls === 'near' ? `<span class="status-label">● ${esc(money(c.budget - spent))} left</span>`
        : `<span class="status-label muted">${esc(money(c.budget - spent))} left</span>`;
      return `<div class="goal-mini">
        <div class="row-between"><span>${esc(c.name)}</span><span>${esc(money(spent))} / ${esc(money(c.budget))}</span></div>
        <div class="progress ${cls}"><div style="width:${Math.min(pct, 100)}%"></div></div>
        <div class="row-between" style="margin-top:4px">${status}<span class="muted">${Math.round(pct)}%</span></div>
      </div>`;
    }).join('');
  }

  function renderGoalsMini() {
    const el = $('#goals-mini');
    if (!state.goals.length) {
      el.innerHTML = '<p class="muted">No savings goals yet. Create one in the Savings tab.</p>';
      return;
    }
    const item = (g) => {
      const saved = goalSaved(g);
      const pct = g.target > 0 ? (saved / g.target) * 100 : 0;
      return `<div class="goal-mini">
        <div class="row-between"><span>${esc(g.name)}</span><span>${esc(gm(g, saved))} / ${esc(gm(g, g.target))}</span></div>
        <div class="progress ${progressClass(pct)}"><div style="width:${Math.min(pct, 100)}%"></div></div>
      </div>`;
    };
    const main = state.goals.filter((g) => !isUsdGoal(g));
    const usd = state.goals.filter(isUsdGoal);
    const head = (t) => `<div class="seg-head">${t}</div>`;
    el.innerHTML = (main.length ? head(`${esc(state.currency)} savings`) + main.map(item).join('') : '')
      + (usd.length ? head('Dollar savings (USD)') + usd.map(item).join('') : '');
  }

  // ---------- transactions tab ----------
  function renderFilterCategories() {
    const sel = $('#filter-category');
    const cur = sel.value;
    sel.innerHTML = '<option value="all">All categories</option>' +
      state.categories.map((c) => `<option value="${c.id}">${esc(c.name)} (${c.type})</option>`).join('');
    sel.value = state.categories.some((c) => c.id === cur) ? cur : 'all';
  }

  function renderTxTable() {
    const type = $('#filter-type').value;
    const cat = $('#filter-category').value;
    const q = $('#filter-search').value.trim().toLowerCase();
    const allMonths = $('#filter-allmonths').checked;

    const rows = state.transactions
      .filter((t) => (allMonths || monthOf(t.date) === ui.month)
        && (type === 'all' || t.type === type)
        && (cat === 'all' || t.category === cat)
        && (!q || (t.note || '').toLowerCase().includes(q) || catName(t.category).toLowerCase().includes(q)))
      .sort((a, b) => b.date.localeCompare(a.date));

    $('#tx-body').innerHTML = rows.map((t) => `
      <tr>
        <td>${esc(new Date(t.date + 'T00:00').toLocaleDateString())}</td>
        <td><span class="tag"><i style="background:${esc(catColor(t.category))}"></i>${esc(catName(t.category))}</span></td>
        <td>${esc(t.note)}</td>
        <td class="num ${t.type === 'income' ? 'pos' : ''}">${t.type === 'income' ? '+' : '−'}${esc(money(t.amount))}</td>
        <td>
          <button class="icon-btn" data-edit="${t.id}" title="Edit" aria-label="Edit">✎</button>
          <button class="icon-btn" data-del="${t.id}" title="Delete" aria-label="Delete">✕</button>
        </td>
      </tr>`).join('');
    const empty = $('#tx-empty');
    empty.hidden = rows.length > 0;
    empty.textContent = state.transactions.length ? 'No transactions match these filters.' : 'No transactions yet. Add one above.';
  }

  // ---------- savings tab ----------
  function renderGoals() {
    const el = $('#goals-list');
    if (!state.goals.length) {
      el.innerHTML = '<div class="card"><p class="empty">No goals yet. Create your first savings goal above.</p></div>';
      return;
    }
    const card = (g) => {
      const money = (n, o) => gm(g, n, o);
      const saved = goalSaved(g);
      const pct = g.target > 0 ? (saved / g.target) * 100 : 0;
      const remaining = Math.max(0, g.target - saved);
      let pace = '';
      if (g.deadline && remaining > 0) {
        const now = new Date();
        const end = new Date(g.deadline + 'T00:00');
        const monthsLeft = (end.getFullYear() - now.getFullYear()) * 12 + (end.getMonth() - now.getMonth());
        pace = monthsLeft > 0
          ? `Save ${money(remaining / monthsLeft)}/month to reach it by ${end.toLocaleDateString()}`
          : `Target date ${end.toLocaleDateString()} ${end < now ? 'has passed' : 'is this month'}`;
      }
      const history = [...g.contributions].sort((a, b) => b.date.localeCompare(a.date)).map((c) =>
        `<div><span>${esc(new Date(c.date + 'T00:00').toLocaleDateString())}${c.note ? ' · ' + esc(c.note) : ''}</span><span class="${c.amount >= 0 ? 'pos' : 'neg'}">${c.amount >= 0 ? '+' : '−'}${esc(money(Math.abs(c.amount)))}</span></div>`
      ).join('');
      return `<div class="card goal-card" data-goal="${g.id}">
        <div class="card-head">
          <h2>${esc(g.name)}</h2>
          <button class="icon-btn" data-del-goal="${g.id}" title="Delete goal" aria-label="Delete goal">✕</button>
        </div>
        <div class="goal-amount">${esc(money(saved))} <span class="muted">of ${esc(money(g.target))}</span></div>
        <div class="progress ${progressClass(pct)}"><div style="width:${Math.min(pct, 100)}%"></div></div>
        <div class="row-between" style="margin-top:6px">
          <span class="muted">${pct >= 100 ? '✓ Goal reached' : esc(money(remaining)) + ' to go'}</span>
          <span class="muted">${Math.round(pct)}%</span>
        </div>
        ${pace ? `<div class="muted">${esc(pace)}</div>` : ''}
        <form data-contrib="${g.id}">
          <input name="amount" type="number" step="0.01" min="0.01" placeholder="Amount" required />
          <button class="btn primary" type="submit" data-dir="1">Deposit</button>
          <button class="btn" type="submit" data-dir="-1">Withdraw</button>
        </form>
        ${history ? `<div class="goal-history">${history}</div>` : ''}
      </div>`;
    };
    const segment = (title, goals, cur) => {
      const total = round2(goals.reduce((t, g) => t + goalSaved(g), 0));
      const conv = cur === 'USD' && state.currency !== 'USD' && total ? ` <span class="muted">≈ ${esc(money(total * state.usdRate))}</span>` : '';
      return `<div class="segment">
        <div class="segment-head"><h2>${esc(title)}</h2><div><strong>${esc(money(total, { currency: cur }))}</strong>${conv}</div></div>
        ${goals.length ? `<div class="goals">${goals.map(card).join('')}</div>` : '<p class="muted">No goals in this segment yet.</p>'}
      </div>`;
    };
    el.innerHTML = segment(`${state.currency} savings`, state.goals.filter((g) => !isUsdGoal(g)), state.currency)
      + (state.currency !== 'USD' ? segment('Dollar savings (USD)', state.goals.filter(isUsdGoal), 'USD') : '');
  }

  // ---------- data tab ----------
  function renderCategoryEditor() {
    const el = $('#category-editor');
    const section = (type) => {
      const cats = state.categories.filter((c) => c.type === type);
      return `<h3 class="muted" style="margin:12px 0 4px">${type === 'expense' ? 'Expense' : 'Income'} categories</h3>` +
        cats.map((c) => `
        <div class="cat-row" data-cat="${c.id}">
          <input type="color" value="${esc(c.color)}" data-field="color" aria-label="Color" />
          <input value="${esc(c.name)}" data-field="name" aria-label="Name" />
          <span class="muted">${type === 'expense' ? 'Budget' : ''}</span>
          ${type === 'expense'
            ? `<input type="number" min="0" step="1" value="${c.budget || ''}" placeholder="No limit" data-field="budget" aria-label="Monthly budget" />`
            : '<span></span>'}
          <button class="icon-btn" data-del-cat="${c.id}" title="Delete category" aria-label="Delete category">✕</button>
        </div>`).join('');
    };
    el.innerHTML = section('expense') + section('income');
  }

  function download(filename, text, mime) {
    const blob = new Blob([text], { type: mime });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // ---------- render all ----------
  function renderAll() {
    $('#month-picker').value = ui.month;
    $('#currency').value = state.currency;
    const gc = $('#goal-currency');
    const prev = gc.value;
    gc.innerHTML = `<option value="${esc(state.currency)}">${esc(state.currency)}</option>` + (state.currency !== 'USD' ? '<option value="USD">USD (dollars)</option>' : '');
    if ([...gc.options].some((o) => o.value === prev)) gc.value = prev;
    $('#usd-rate').value = state.usdRate;
    $('#rate-label').textContent = `${state.currency} per 1 USD`;
    $('#rate-card').hidden = state.currency === 'USD';
    renderStats();
    renderTrendChart();
    renderCategoryChart();
    renderBudgets();
    renderGoalsMini();
    renderFilterCategories();
    renderTxTable();
    renderGoals();
    renderCategoryEditor();
  }

  // ---------- events ----------
  function switchTab(name) {
    $$('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === name));
    $$('.panel').forEach((p) => p.classList.toggle('active', p.id === `tab-${name}`));
    hideTip();
  }

  function setThemeLabel() {
    const dark = (document.documentElement.dataset.theme
      || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark';
    $('#theme-toggle').textContent = dark ? '☀ Light' : '☾ Dark';
  }

  function init() {
    // theme
    const savedTheme = localStorage.getItem(THEME_KEY);
    if (savedTheme) document.documentElement.dataset.theme = savedTheme;
    $('#theme-toggle').addEventListener('click', () => {
      const cur = document.documentElement.dataset.theme
        || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
      const next = cur === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = next;
      localStorage.setItem(THEME_KEY, next);
      setThemeLabel();
    });
    setThemeLabel();

    $$('.tab').forEach((t) => t.addEventListener('click', () => switchTab(t.dataset.tab)));
    $$('[data-goto]').forEach((b) => b.addEventListener('click', () => switchTab(b.dataset.goto)));

    $('#month-picker').addEventListener('change', (e) => {
      if (e.target.value) { ui.month = e.target.value; renderAll(); }
    });
    $('#currency').addEventListener('change', (e) => {
      const old = state.currency;
      state.currency = e.target.value;
      // goals in the old main currency follow the new main currency; USD goals stay USD
      state.goals.forEach((g) => { if (g.currency === old) g.currency = state.currency; });
      save(); renderAll();
    });
    $('#usd-rate').addEventListener('change', (e) => {
      const v = parseFloat(e.target.value);
      if (v > 0) { state.usdRate = v; save(); renderAll(); } else e.target.value = state.usdRate;
    });

    // forms
    renderQuickForm();
    wireTxForm($('#quick-form'), () => ui.quickType, (t) => (ui.quickType = t), (data) => {
      addTransaction(data);
      renderQuickForm();
    });

    renderTxForm();
    wireTxForm($('#tx-form'), () => ui.txType, (t) => (ui.txType = t), (data) => {
      if (ui.editingTxId) {
        const tx = state.transactions.find((t) => t.id === ui.editingTxId);
        Object.assign(tx, data);
        ui.editingTxId = null;
        save();
        toast('Transaction updated');
        renderAll();
      } else {
        addTransaction(data);
      }
      renderTxForm();
    });

    ['#filter-type', '#filter-category', '#filter-allmonths'].forEach((s) => $(s).addEventListener('change', renderTxTable));
    $('#filter-search').addEventListener('input', renderTxTable);

    $('#tx-body').addEventListener('click', (e) => {
      const ed = e.target.closest('[data-edit]');
      const del = e.target.closest('[data-del]');
      if (ed) {
        ui.editingTxId = ed.dataset.edit;
        renderTxForm();
        $('#tx-form').scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else if (del && confirm('Delete this transaction?')) {
        state.transactions = state.transactions.filter((t) => t.id !== del.dataset.del);
        if (ui.editingTxId === del.dataset.del) { ui.editingTxId = null; renderTxForm(); }
        save();
        renderAll();
      }
    });

    // goals
    $('#goal-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const f = e.target;
      const target = round2(parseFloat(f.target.value));
      const start = round2(parseFloat(f.start.value) || 0);
      if (!(target > 0)) return toast('Enter a target greater than 0');
      const g = { id: uid(), name: f.name.value.trim(), currency: f.currency.value || state.currency, target, deadline: f.deadline.value || null, contributions: [] };
      if (start > 0) g.contributions.push({ amount: start, date: todayISO(), note: 'Starting amount' });
      state.goals.push(g);
      save();
      f.reset();
      toast('Goal created');
      renderAll();
    });

    $('#goals-list').addEventListener('submit', (e) => {
      e.preventDefault();
      const f = e.target;
      const g = state.goals.find((x) => x.id === f.dataset.contrib);
      const dir = Number(e.submitter?.dataset.dir || 1);
      const amount = round2(parseFloat(f.amount.value));
      if (!g || !(amount > 0)) return;
      if (dir < 0 && amount > goalSaved(g)) return toast("Can't withdraw more than is saved");
      g.contributions.push({ amount: dir * amount, date: todayISO(), note: dir > 0 ? '' : 'Withdrawal' });
      save();
      toast(dir > 0 ? `Deposited ${gm(g, amount)} to ${g.name}` : `Withdrew ${gm(g, amount)} from ${g.name}`);
      renderAll();
    });

    $('#goals-list').addEventListener('click', (e) => {
      const del = e.target.closest('[data-del-goal]');
      if (del && confirm('Delete this goal and its history?')) {
        state.goals = state.goals.filter((g) => g.id !== del.dataset.delGoal);
        save();
        renderAll();
      }
    });

    // categories
    $('#category-editor').addEventListener('change', (e) => {
      const row = e.target.closest('[data-cat]');
      if (!row) return;
      const c = catById(row.dataset.cat);
      const field = e.target.dataset.field;
      if (field === 'name') {
        const v = e.target.value.trim();
        if (v) c.name = v; else e.target.value = c.name;
      } else if (field === 'budget') {
        c.budget = Math.max(0, parseFloat(e.target.value) || 0);
      } else if (field === 'color') {
        c.color = e.target.value;
      }
      save();
      renderAll();
      renderQuickForm();
      renderTxForm();
    });
    $('#category-editor').addEventListener('click', (e) => {
      const del = e.target.closest('[data-del-cat]');
      if (!del) return;
      const id = del.dataset.delCat;
      const c = catById(id);
      const used = state.transactions.filter((t) => t.category === id).length;
      if (state.categories.filter((x) => x.type === c.type).length <= 1) return toast('Keep at least one category of each type');
      if (!confirm(used ? `"${c.name}" is used by ${used} transaction(s). They will show as Uncategorized. Delete anyway?` : `Delete "${c.name}"?`)) return;
      state.categories = state.categories.filter((x) => x.id !== id);
      save();
      renderAll();
      renderQuickForm();
      renderTxForm();
    });
    $('#add-category-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const f = e.target;
      const name = f.name.value.trim();
      if (!name) return;
      state.categories.push({ id: uid(), name, type: f.type.value, color: '#888888', budget: 0 });
      save();
      f.reset();
      renderAll();
      renderQuickForm();
      renderTxForm();
      toast('Category added');
    });

    // data
    $('#export-json').addEventListener('click', () => {
      download(`finances-backup-${todayISO()}.json`, JSON.stringify(state, null, 2), 'application/json');
    });
    $('#export-csv').addEventListener('click', () => {
      const q = (s) => `"${String(s ?? '').replace(/"/g, '""')}"`;
      const lines = [['Date', 'Type', 'Category', 'Amount', 'Note'].join(',')];
      [...state.transactions].sort((a, b) => a.date.localeCompare(b.date)).forEach((t) => {
        lines.push([t.date, t.type, q(catName(t.category)), t.amount.toFixed(2), q(t.note)].join(','));
      });
      download(`finances-transactions-${todayISO()}.csv`, lines.join('\n'), 'text/csv');
    });
    $('#import-json').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const data = JSON.parse(await file.text());
        if (!confirm('Replace all current data with this backup?')) return;
        state = normalize(data);
        save();
        renderAll();
        renderQuickForm();
        renderTxForm();
        toast('Backup restored');
      } catch {
        toast('That file is not a valid backup');
      } finally {
        e.target.value = '';
      }
    });
    $('#reset-all').addEventListener('click', () => {
      if (!confirm('Erase ALL transactions, goals and categories? This cannot be undone.')) return;
      state = freshState();
      save();
      renderAll();
      renderQuickForm();
      renderTxForm();
      toast('All data erased');
    });

    renderAll();
  }

  init();
})();
