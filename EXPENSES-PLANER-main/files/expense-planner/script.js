const $ = id => document.getElementById(id);
const KEY = 'expense-planner-v2';
const CATS = ['Food','Transport','Utilities','Health','Entertainment','Other'];
const METHODS = ['Cash','E-wallet','Debit card','Credit card','Bank transfer'];
const ICON = {
  plus:'M12 5v14M5 12h14', trash:'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  moon:'M20 14.5A8.5 8.5 0 0 1 9.500 4a8.500 8.500 0 1 0 10.5 10.500z'
};
const icon = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[n]}"/></svg>`;
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const iso = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const day = (y,m,d) => new Date(y,m,d);

// Validate everything read from storage or an imported file
function clean(d) {
  const limits = {};
  CATS.forEach(c => { if (+d?.limits?.[c] > 0) limits[c] = +d.limits[c]; });
  return {
    budget: +d?.budget > 0 ? +d.budget : 10000,
    currency: ['₱','$','€','¥'].includes(d?.currency) ? d.currency : '₱',
    theme: d?.theme === 'savings' ? 'savings' : 'bank',
    limits,
    items: (Array.isArray(d?.items) ? d.items : [])
      .filter(t => t && +t.amount > 0 && isFinite(t.amount) && /^\d{4}-\d\d-\d\d$/.test(t.date))
      .map(t => ({
        id: String(t.id || Math.random().toString(36).slice(2)), date: t.date, amount: +t.amount,
        type: t.type === 'income' ? 'income' : 'expense',
        description: String(t.description || ''), note: String(t.note || ''),
        category: t.type === 'income' ? 'Income' : CATS.includes(t.category) ? t.category : 'Other',
        method: METHODS.includes(t.method) ? t.method : 'Cash'
      }))
  };
}
let state;
try { state = clean(JSON.parse(localStorage.getItem(KEY))); } catch { state = clean(); }
let type = 'all', sort = {key:'date', dir:-1}, shown = [];

const money = n => (n < 0 ? '-' : '') + state.currency + Math.abs(n).toLocaleString('en-PH', {minimumFractionDigits:2, maximumFractionDigits:2});
function toast(msg) {
  $('toast').textContent = msg; $('toast').classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => $('toast').classList.remove('show'), 2500);
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch { toast('Could not save in this browser. Back up to JSON.'); }
  render();
}

// Current range plus the comparable previous one
function periods() {
  const n = new Date(), y = n.getFullYear(), m = n.getMonth(), r = $('range').value;
  let a, b, pa, pb;
  if (r === 'week') {
    a = day(y,m,n.getDate() - (n.getDay()+6)%7); b = day(a.getFullYear(),a.getMonth(),a.getDate()+6);
  } else if (r === 'custom') {
    a = new Date(($('from').value || iso(day(y,m,1))) + 'T00:00'); b = new Date(($('to').value || iso(n)) + 'T00:00');
  } else {
    const o = r === 'last' ? m-1 : m;
    a = day(y,o,1); b = day(y,o+1,0); pa = day(y,o-1,1); pb = day(y,o,0);
  }
  if (!pa) {
    const len = Math.round((b-a)/864e5) + 1;
    pa = day(a.getFullYear(),a.getMonth(),a.getDate()-len); pb = day(a.getFullYear(),a.getMonth(),a.getDate()-1);
  }
  return {cur:[iso(a),iso(b)], prev:[iso(pa),iso(pb)], end:b};
}
const within = ([a,b]) => state.items.filter(t => t.date >= a && t.date <= b);
const sum = (list, ty) => list.reduce((s,t) => s + (t.type === ty ? t.amount : 0), 0);

function render() {
  document.documentElement.dataset.theme = state.theme;
  $('themeName').textContent = state.theme === 'savings' ? 'Savings Mode' : 'Bank Mode';
  $('themeBtn').setAttribute('aria-pressed', state.theme === 'savings');
  $('themeBtn').setAttribute('aria-label', `Switch to ${state.theme === 'savings' ? 'Bank' : 'Savings'} Mode`);
  const p = periods(), cur = within(p.cur), prev = within(p.prev);
  const month = iso(p.end).slice(0,7);
  const monthItems = state.items.filter(t => t.date.startsWith(month));
  const label = p.end.toLocaleDateString('en-PH', {month:'long', year:'numeric'});

  // KPI cards. goodUp says whether an increase is favorable.
  const delta = (now, was, goodUp) => {
    if (!was) return '<small>No prior data</small>';
    const d = (now-was) / Math.abs(was) * 100;
    return `<small class="${d === 0 ? '' : (d > 0) === goodUp ? 'in' : 'out'}">${d > 0 ? '+' : ''}${d.toFixed(1)}%</small> <small>vs previous</small>`;
  };
  const balanceAt = date => { const l = state.items.filter(t => t.date <= date); return sum(l,'income') - sum(l,'expense'); };
  const spent = sum(monthItems,'expense'), left = state.budget - spent;
  const inc = sum(cur,'income'), exp = sum(cur,'expense'), bal = balanceAt(p.cur[1]);
  const card = (name, val, foot, cls='') => `<div class="kpi"><span>${name}</span><b class="${cls}">${money(val)}</b>${foot}</div>`;
  $('kpis').innerHTML =
    card('Total balance', bal, delta(bal, balanceAt(p.prev[1]), true)) +
    card('Total income', inc, delta(inc, sum(prev,'income'), true)) +
    card('Total expenses', exp, delta(exp, sum(prev,'expense'), false)) +
    card('Remaining budget', left, `<small>${(spent/state.budget*100).toFixed(1)}% used, ${label}</small>`, left < 0 ? 'out' : '');

  // Flat bar chart
  const months = [...Array(6)].map((_,i) => day(p.end.getFullYear(), p.end.getMonth()-5+i, 1));
  const data = months.map(d => { const l = state.items.filter(t => t.date.startsWith(iso(d).slice(0,7))); return [sum(l,'income'), sum(l,'expense')]; });
  const max = Math.max(1, ...data.flat());
  $('chart').innerHTML = `<svg viewBox="0 0 480 200" role="img" aria-label="Monthly income and expenses">${data.map((v,i) => {
    const x = i*80 + 20, name = months[i].toLocaleDateString('en-PH',{month:'short'});
    return v.map((n,j) => `<rect x="${x+j*22}" y="${170-n/max*160}" width="18" height="${n/max*160}" fill="var(--${j?'out':'in'})"><title>${name} ${j?'expenses':'income'}: ${money(n)}</title></rect>`).join('') +
      `<text x="${x+20}" y="190" text-anchor="middle">${name}</text>`;
  }).join('')}<path d="M0 170H480" stroke="var(--line)"/></svg>`;

  // Category limits are monthly, so this panel follows the month
  $('catTitle').textContent = `Spending by category, ${label}`;
  $('cats').innerHTML = CATS.map(c => {
    const v = sum(monthItems.filter(t => t.category === c), 'expense'), lim = state.limits[c];
    const pct = lim ? v/lim*100 : spent ? v/spent*100 : 0;
    const cls = lim && pct >= 100 ? 'over' : lim && pct >= 90 ? 'warn' : '';
    return `<div class="cat"><div><span>${c}</span><span>${money(v)}${lim ? ` <small>of ${money(lim)}</small>` : ''}</span></div><div class="track"><i class="${cls}" style="width:${Math.min(pct,100)}%"></i></div></div>`;
  }).join('');

  // Table
  const q = $('search').value.trim().toLowerCase(), cf = $('catFilter').value;
  shown = cur.filter(t => (type === 'all' || t.type === type) && (!cf || t.category === cf) &&
      `${t.description} ${t.category} ${t.method} ${t.note}`.toLowerCase().includes(q))
    .sort((a,b) => sort.dir * (sort.key === 'amount' ? a.amount-b.amount : a[sort.key].localeCompare(b[sort.key])));
  $('head').innerHTML = [['date','Date'],['description','Description'],['category','Category'],['method','Payment method'],['amount','Amount']]
    .map(([k,n]) => `<th aria-sort="${sort.key !== k ? 'none' : sort.dir > 0 ? 'ascending' : 'descending'}"><button data-k="${k}">${n}${sort.key === k ? (sort.dir > 0 ? ' ↑' : ' ↓') : ''}</button></th>`).join('') + '<th>Actions</th>';
  $('rows').innerHTML = shown.map(t => `<tr><td>${t.date}</td><td>${esc(t.description)}${t.note ? `<small>${esc(t.note)}</small>` : ''}</td><td>${t.category}</td><td>${t.method}</td>
    <td class="${t.type === 'income' ? 'in' : 'out'}">${t.type === 'income' ? '+' : '-'}${money(t.amount)}</td>
    <td><button class="btn icon" data-id="${esc(t.id)}" aria-label="Delete ${esc(t.description)}">${icon('trash')}</button></td></tr>`).join('');
  $('empty').hidden = shown.length > 0;
}

function openAdd() {
  const f = $('addForm'); f.reset(); f.elements.date.value = iso(new Date()); setCats(); $('addDlg').showModal();
}
function setCats() {
  const f = $('addForm').elements;
  f.category.innerHTML = (f.type.value === 'income' ? ['Income'] : CATS).map(c => `<option>${c}</option>`).join('');
}
function download(name, text, mime) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], {type:mime})); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

$('addBtn').innerHTML = icon('plus') + 'Add';
$('themeBtn').querySelector('.theme-name').id = 'themeName';
$('catFilter').innerHTML = '<option value="">All categories</option>' + [...CATS,'Income'].map(c => `<option>${c}</option>`).join('');
$('addBtn').onclick = $('emptyAdd').onclick = openAdd;
$('addForm').elements.type.onchange = setCats;
document.addEventListener('keydown', e => {
  if (e.key.toLowerCase() === 'n' && !e.ctrlKey && !e.metaKey && !e.altKey && !document.querySelector('dialog[open]') && !e.target.matches('input,select,textarea')) { e.preventDefault(); openAdd(); }
});
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());
$('addForm').onsubmit = e => {
  e.preventDefault();
  const t = Object.fromEntries(new FormData(e.target));
  t.description = t.description.trim();
  state.items.push(...clean({items:[t]}).items);
  $('addDlg').close(); save(); toast('Transaction saved');
};
$('themeBtn').onclick = () => { state.theme = state.theme === 'savings' ? 'bank' : 'savings'; save(); };
$('settingsBtn').onclick = () => {
  const f = $('setForm').elements;
  f.currency.value = state.currency; f.budget.value = state.budget;
  $('limits').innerHTML = CATS.map(c => `<label>${c}<input type="number" min="1" step="0.01" data-c="${c}" value="${state.limits[c] || ''}"></label>`).join('');
  $('setDlg').showModal();
};
$('setForm').onsubmit = e => {
  e.preventDefault();
  const limits = {};
  $('limits').querySelectorAll('input').forEach(i => { if (+i.value > 0) limits[i.dataset.c] = +i.value; });
  Object.assign(state, {budget:+e.target.elements.budget.value, currency:e.target.elements.currency.value, limits});
  $('setDlg').close(); save(); toast('Settings saved');
};
$('clearBtn').onclick = () => {
  if (state.items.length && confirm('Delete all transactions? This cannot be undone.')) { state.items = []; $('setDlg').close(); save(); toast('Transactions cleared'); }
};
$('jsonBtn').onclick = () => download('expense-backup.json', JSON.stringify(state, null, 2), 'application/json');
$('importBtn').onclick = () => $('file').click();
$('file').onchange = async e => {
  try {
    const d = JSON.parse(await e.target.files[0].text());
    if (!Array.isArray(d.items)) throw 0;
    if (confirm('Replace your current data with this backup?')) { state = clean(d); $('setDlg').close(); save(); toast('Backup imported'); }
  } catch { toast('That file is not a valid backup'); }
  e.target.value = '';
};
$('csvBtn').onclick = () => {
  // Leading = + - @ is prefixed so spreadsheets do not run it as a formula
  const cell = v => `"${String(v).replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g,'""')}"`;
  const cols = ['date','type','description','category','method','amount','note'];
  download('transactions.csv', '\ufeff' + [cols, ...shown.map(t => cols.map(k => t[k]))].map(r => r.map(cell).join(',')).join('\r\n'), 'text/csv');
};
['search','catFilter','from','to'].forEach(id => $(id).oninput = render);
$('range').onchange = () => { $('custom').hidden = $('range').value !== 'custom'; render(); };
$('types').onclick = e => {
  if (!e.target.dataset.t) return;
  type = e.target.dataset.t;
  [...$('types').children].forEach(b => b.setAttribute('aria-pressed', b === e.target));
  render();
};
$('head').onclick = e => {
  const k = e.target.closest('button')?.dataset.k; if (!k) return;
  sort = {key:k, dir: sort.key === k ? -sort.dir : 1}; render();
  $('head').querySelector(`[data-k="${k}"]`).focus();
};
$('rows').onclick = e => {
  const id = e.target.closest('button')?.dataset.id;
  if (id && confirm('Delete this transaction?')) { state.items = state.items.filter(t => t.id !== id); save(); toast('Transaction deleted'); }
};
document.querySelectorAll('nav a').forEach(a => a.onclick = () => document.querySelectorAll('nav a').forEach(b => b.classList.toggle('on', a === b)));
render();
