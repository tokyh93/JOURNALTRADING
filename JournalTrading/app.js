/* ============================================
   TRADEEDGE — APP.JS
   Full trading journal logic
   ============================================ */

// ============ STATE ============
let trades = [];
let settings = {
  capital: 10000,
  maxRisk: 2,
  monthlyTarget: 10,
  maxDD: 10,
  currency: '$',
  strategies: ['Breakout', 'Reversal', 'Scalp', 'Swing', 'Position', 'News'],
  setups: ['Double Top', 'Double Bottom', 'EMA Cross', 'Support/Resistance', 'Gap Fill'],
  accounts: ['Compte Principal'],
  rules: ''
};
let currentPage = 'dashboard';
let currentTradePage = 1;
const TRADES_PER_PAGE = 15;
let selectedTradeId = null;
let calendarDate = new Date();
let equityCurveMode = 'cumul';
let filteredTrades = [];
let charts = {};

// ============ INIT ============
document.addEventListener('DOMContentLoaded', () => {
  loadData();
  navigateTo('dashboard');
  setDefaultDateTime();
  updateDataLists();
  loadSettings();
  renderAccountFilter();
});

function loadData() {
  const t = localStorage.getItem('te_trades');
  if (t) trades = JSON.parse(t);
  const s = localStorage.getItem('te_settings');
  if (s) settings = { ...settings, ...JSON.parse(s) };
}

function saveData() {
  localStorage.setItem('te_trades', JSON.stringify(trades));
  localStorage.setItem('te_settings', JSON.stringify(settings));
}

function setDefaultDateTime() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  document.getElementById('f-entry-date').value = local;
}

// ============ NAVIGATION ============
function navigateTo(page) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  const target = document.getElementById('page-' + page);
  if (target) target.classList.add('active');
  const navItem = document.querySelector(`[data-page="${page}"]`);
  if (navItem) navItem.classList.add('active');
  currentPage = page;
  document.getElementById('page-title').textContent = {
    dashboard: 'Dashboard', 'add-trade': 'Nouveau Trade',
    trades: 'Historique des Trades', analytics: 'Analytiques',
    calendar: 'Calendrier', psychology: 'Psychologie', settings: 'Paramètres'
  }[page] || page;
  renderPage(page);
  if (window.innerWidth <= 768) document.getElementById('sidebar').classList.remove('open');
}

document.querySelectorAll('.nav-item').forEach(item => {
  item.addEventListener('click', e => { e.preventDefault(); navigateTo(item.dataset.page); });
});

function toggleSidebar() {
  document.getElementById('sidebar').classList.toggle('open');
}

function renderPage(page) {
  const filtered = getFilteredTrades();
  if (page === 'dashboard') renderDashboard(filtered);
  else if (page === 'trades') renderTradesPage(filtered);
  else if (page === 'analytics') renderAnalytics(filtered);
  else if (page === 'calendar') renderCalendar();
  else if (page === 'psychology') renderPsychology(filtered);
  else if (page === 'settings') loadSettings();
}

function applyFilters() { renderPage(currentPage); renderAccountFilter(); }

function getFilteredTrades() {
  const period = document.getElementById('period-filter').value;
  const account = document.getElementById('account-filter').value;
  const now = new Date();
  return trades.filter(t => {
    if (account !== 'all' && t.account !== account) return false;
    if (period === 'today') {
      const d = new Date(t.entryDate);
      return d.toDateString() === now.toDateString();
    } else if (period === 'week') {
      const d = new Date(t.entryDate);
      const weekAgo = new Date(now); weekAgo.setDate(weekAgo.getDate() - 7);
      return d >= weekAgo;
    } else if (period === 'month') {
      const d = new Date(t.entryDate);
      return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
    } else if (period === 'year') {
      const d = new Date(t.entryDate);
      return d.getFullYear() === now.getFullYear();
    }
    return true;
  });
}

function renderAccountFilter() {
  const sel = document.getElementById('account-filter');
  const current = sel.value;
  const accounts = [...new Set(trades.map(t => t.account).filter(Boolean))];
  sel.innerHTML = '<option value="all">Tous les comptes</option>';
  accounts.forEach(a => sel.innerHTML += `<option value="${a}">${a}</option>`);
  if (accounts.includes(current)) sel.value = current;
}

// ============ STATS ENGINE ============
function calcStats(ts) {
  const closed = ts.filter(t => t.status !== 'open');
  const wins = closed.filter(t => t.status === 'win');
  const losses = closed.filter(t => t.status === 'loss');
  const totalPnL = closed.reduce((s, t) => s + (t.pnl || 0), 0);
  const grossWin = wins.reduce((s, t) => s + (t.pnl || 0), 0);
  const grossLoss = Math.abs(losses.reduce((s, t) => s + (t.pnl || 0), 0));
  const winRate = closed.length ? (wins.length / closed.length * 100) : 0;
  const profitFactor = grossLoss > 0 ? (grossWin / grossLoss) : grossWin > 0 ? 999 : 0;
  const avgWin = wins.length ? grossWin / wins.length : 0;
  const avgLoss = losses.length ? grossLoss / losses.length : 0;
  const rrRatio = avgLoss > 0 ? avgWin / avgLoss : 0;
  const fees = ts.reduce((s, t) => s + (t.fees || 0), 0);
  const netPnL = totalPnL - fees;
  
  // Max drawdown
  let peak = 0, maxDD = 0, equity = 0;
  const sorted = [...closed].sort((a, b) => new Date(a.entryDate) - new Date(b.entryDate));
  sorted.forEach(t => {
    equity += (t.pnl || 0);
    if (equity > peak) peak = equity;
    const dd = peak - equity;
    if (dd > maxDD) maxDD = dd;
  });
  
  // Expectancy = (winRate * avgWin) - ((1 - winRate) * avgLoss)
  const wr = winRate / 100;
  const expectancy = (wr * avgWin) - ((1 - wr) * avgLoss);
  
  // Streaks
  let curWin = 0, curLoss = 0, maxWin = 0, maxLoss = 0;
  sorted.forEach(t => {
    if (t.status === 'win') { curWin++; curLoss = 0; maxWin = Math.max(maxWin, curWin); }
    else if (t.status === 'loss') { curLoss++; curWin = 0; maxLoss = Math.max(maxLoss, curLoss); }
  });

  return {
    total: ts.length, closed: closed.length, wins: wins.length, losses: losses.length,
    totalPnL, grossWin, grossLoss, netPnL, fees,
    winRate, profitFactor, avgWin, avgLoss, rrRatio,
    maxDD, expectancy, maxWin, maxLoss, curWin, curLoss
  };
}

// ============ DASHBOARD ============
function renderDashboard(ts) {
  const s = calcStats(ts);
  const c = settings.currency;
  renderKPIs(s, c);
  renderEquityChart(ts);
  renderStrategyChart(ts);
  renderHourlyChart(ts);
  renderRRChart(ts);
  renderWeekdayChart(ts);
  renderRecentTrades(ts);
}

function renderKPIs(s, c) {
  const pnlClass = s.netPnL >= 0 ? 'positive' : 'negative';
  const pnlColor = s.netPnL >= 0 ? 'green' : 'red';
  const capitalPct = settings.capital > 0 ? (s.netPnL / settings.capital * 100).toFixed(2) : 0;
  
  const kpis = [
    { label: 'P&L Net', value: `${c}${s.netPnL.toFixed(2)}`, sub: `${capitalPct > 0 ? '+' : ''}${capitalPct}% du capital`, color: pnlColor, valueClass: pnlClass, icon: '💰' },
    { label: 'Win Rate', value: `${s.winRate.toFixed(1)}%`, sub: `${s.wins}W / ${s.losses}L`, color: s.winRate >= 50 ? 'green' : 'red', icon: '🎯' },
    { label: 'Profit Factor', value: s.profitFactor === 999 ? '∞' : s.profitFactor.toFixed(2), sub: s.profitFactor >= 1.5 ? '✅ Bon' : '⚠️ Améliorer', color: s.profitFactor >= 1.5 ? 'green' : 'yellow', icon: '⚡' },
    { label: 'Espérance', value: `${c}${s.expectancy.toFixed(2)}`, sub: 'par trade', color: s.expectancy >= 0 ? 'green' : 'red', icon: '📊' },
    { label: 'Trades', value: s.total, sub: `${s.closed} clôturés`, color: 'blue', icon: '📋' },
    { label: 'Avg Win', value: `${c}${s.avgWin.toFixed(2)}`, sub: `Avg Loss: ${c}${s.avgLoss.toFixed(2)}`, color: 'green', icon: '✅' },
    { label: 'R:R Moyen', value: s.rrRatio.toFixed(2), sub: 'Ratio réalisé', color: 'accent', icon: '⚖️' },
    { label: 'Max Drawdown', value: `${c}${s.maxDD.toFixed(2)}`, sub: `Serie max: ${s.maxLoss} pertes`, color: 'red', icon: '📉' },
  ];
  
  document.getElementById('kpi-grid').innerHTML = kpis.map(k => `
    <div class="kpi-card ${k.color}">
      <div class="kpi-label">${k.label}</div>
      <div class="kpi-value ${k.valueClass || ''}">${k.value}</div>
      <div class="kpi-sub">${k.sub}</div>
      <div class="kpi-icon">${k.icon}</div>
    </div>
  `).join('');
}

function renderEquityChart(ts) {
  const ctx = document.getElementById('equityChart').getContext('2d');
  if (charts.equity) charts.equity.destroy();
  const sorted = [...ts.filter(t => t.status !== 'open')]
    .sort((a, b) => new Date(a.entryDate) - new Date(b.entryDate));
  
  let cumul = 0;
  const data = sorted.map((t, i) => {
    cumul += (t.pnl || 0);
    return { x: i + 1, y: equityCurveMode === 'cumul' ? parseFloat(cumul.toFixed(2)) : parseFloat((t.pnl || 0).toFixed(2)) };
  });
  
  const labels = sorted.map((t, i) => `#${i+1}`);
  const values = data.map(d => d.y);
  
  charts.equity = new Chart(ctx, {
    type: equityCurveMode === 'cumul' ? 'line' : 'bar',
    data: {
      labels,
      datasets: [{
        data: values,
        borderColor: '#00d4ff',
        backgroundColor: equityCurveMode === 'cumul'
          ? 'rgba(0,212,255,0.08)'
          : values.map(v => v >= 0 ? 'rgba(0,229,150,0.5)' : 'rgba(255,71,87,0.5)'),
        borderWidth: 2,
        fill: equityCurveMode === 'cumul',
        tension: 0.3,
        pointRadius: sorted.length > 50 ? 0 : 3,
        pointHoverRadius: 5,
      }]
    },
    options: chartOptions(settings.currency)
  });
}

function setEquityCurve(mode) {
  equityCurveMode = mode;
  document.querySelectorAll('.chart-btn').forEach(b => b.classList.remove('active'));
  event.target.classList.add('active');
  renderEquityChart(getFilteredTrades());
}

function renderStrategyChart(ts) {
  const ctx = document.getElementById('strategyChart').getContext('2d');
  if (charts.strategy) charts.strategy.destroy();
  const closed = ts.filter(t => t.status !== 'open' && t.strategy);
  const byStrat = {};
  closed.forEach(t => {
    if (!byStrat[t.strategy]) byStrat[t.strategy] = { wins: 0, losses: 0 };
    if (t.status === 'win') byStrat[t.strategy].wins++;
    else byStrat[t.strategy].losses++;
  });
  const labels = Object.keys(byStrat);
  charts.strategy = new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        { label: 'Gains', data: labels.map(l => byStrat[l].wins), backgroundColor: 'rgba(0,229,150,0.6)' },
        { label: 'Pertes', data: labels.map(l => byStrat[l].losses), backgroundColor: 'rgba(255,71,87,0.6)' }
      ]
    },
    options: { ...chartOptions(settings.currency), plugins: { legend: { labels: { color: '#8099b8', font: { size: 11 } } } } }
  });
}

function renderHourlyChart(ts) {
  const ctx = document.getElementById('hourlyChart').getContext('2d');
  if (charts.hourly) charts.hourly.destroy();
  const hours = Array(24).fill(0).map(() => ({ pnl: 0, count: 0 }));
  ts.filter(t => t.status !== 'open').forEach(t => {
    const h = new Date(t.entryDate).getHours();
    hours[h].pnl += (t.pnl || 0);
    hours[h].count++;
  });
  const labels = hours.map((_, i) => `${i}h`);
  const data = hours.map(h => parseFloat(h.pnl.toFixed(2)));
  charts.hourly = new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [{
        data,
        backgroundColor: data.map(v => v >= 0 ? 'rgba(0,229,150,0.6)' : 'rgba(255,71,87,0.6)'),
        borderRadius: 3
      }]
    },
    options: { ...chartOptions(settings.currency), plugins: { legend: { display: false } } }
  });
}

function renderRRChart(ts) {
  const ctx = document.getElementById('rrChart').getContext('2d');
  if (charts.rr) charts.rr.destroy();
  const closed = ts.filter(t => t.status !== 'open' && t.entryPrice && t.exitPrice && t.sl);
  const buckets = { '<0': 0, '0-1': 0, '1-2': 0, '2-3': 0, '3-5': 0, '>5': 0 };
  closed.forEach(t => {
    const risk = Math.abs(t.entryPrice - t.sl);
    if (risk === 0) return;
    const reward = Math.abs(t.exitPrice - t.entryPrice);
    const rr = reward / risk;
    if (rr < 0) buckets['<0']++;
    else if (rr < 1) buckets['0-1']++;
    else if (rr < 2) buckets['1-2']++;
    else if (rr < 3) buckets['2-3']++;
    else if (rr < 5) buckets['3-5']++;
    else buckets['>5']++;
  });
  charts.rr = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels: Object.keys(buckets),
      datasets: [{ data: Object.values(buckets), backgroundColor: ['#ff4757','#ffd32a','#00d4ff','#3d8bff','#00e596','#a855f7'], borderWidth: 0 }]
    },
    options: { plugins: { legend: { labels: { color: '#8099b8', font: { size: 10 } } } }, cutout: '60%' }
  });
}

function renderWeekdayChart(ts) {
  const ctx = document.getElementById('weekdayChart').getContext('2d');
  if (charts.weekday) charts.weekday.destroy();
  const days = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
  const dayPnl = Array(7).fill(0);
  ts.filter(t => t.status !== 'open').forEach(t => {
    const d = (new Date(t.entryDate).getDay() + 6) % 7;
    dayPnl[d] += (t.pnl || 0);
  });
  charts.weekday = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: days,
      datasets: [{
        data: dayPnl.map(v => parseFloat(v.toFixed(2))),
        backgroundColor: dayPnl.map(v => v >= 0 ? 'rgba(0,229,150,0.6)' : 'rgba(255,71,87,0.6)'),
        borderRadius: 4
      }]
    },
    options: { ...chartOptions(settings.currency), plugins: { legend: { display: false } } }
  });
}

function chartOptions(c) {
  return {
    responsive: true,
    maintainAspectRatio: true,
    scales: {
      x: { grid: { color: '#1e2d42' }, ticks: { color: '#4a6080', font: { size: 10 } } },
      y: { grid: { color: '#1e2d42' }, ticks: { color: '#4a6080', font: { size: 10 }, callback: v => `${c}${v}` } }
    },
    plugins: { legend: { display: false }, tooltip: {
      backgroundColor: '#111925', borderColor: '#1e2d42', borderWidth: 1,
      titleColor: '#e8f0f8', bodyColor: '#8099b8',
      callbacks: { label: ctx => ` ${c}${ctx.parsed.y ?? ctx.parsed}` }
    }}
  };
}

function renderRecentTrades(ts) {
  const recent = [...ts].sort((a, b) => new Date(b.entryDate) - new Date(a.entryDate)).slice(0, 8);
  document.getElementById('recent-trades-table').innerHTML = recent.length ? `
    <table class="trade-table">
      <thead><tr>
        <th>Date</th><th>Instrument</th><th>Direction</th><th>Stratégie</th>
        <th>P&L</th><th>R:R</th><th>Statut</th>
      </tr></thead>
      <tbody>${recent.map(t => tradeRow(t)).join('')}</tbody>
    </table>` : emptyState('Aucun trade enregistré', 'Commencez par ajouter votre premier trade');
}

function tradeRow(t) {
  const rr = t.entryPrice && t.sl && t.exitPrice
    ? Math.abs((t.exitPrice - t.entryPrice) / (t.entryPrice - t.sl)).toFixed(2) : '—';
  const pnl = t.pnl !== undefined ? t.pnl : 0;
  return `<tr onclick="openTradeModal('${t.id}')">
    <td>${formatDate(t.entryDate)}</td>
    <td style="font-weight:700">${t.instrument}</td>
    <td><span class="badge badge-${t.direction?.toLowerCase()}">${t.direction}</span></td>
    <td>${t.strategy || '—'}</td>
    <td class="${pnl >= 0 ? 'pnl-pos' : 'pnl-neg'}">${settings.currency}${pnl.toFixed(2)}</td>
    <td>${rr}</td>
    <td><span class="badge badge-${t.status}">${statusLabel(t.status)}</span></td>
  </tr>`;
}

function statusLabel(s) {
  return { win: '✅ WIN', loss: '❌ LOSS', breakeven: '➖ BE', open: '🔵 OPEN' }[s] || s;
}

function formatDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
}

// ============ ADD/EDIT TRADE ============
let editingId = null;

function setDirection(dir) {
  document.getElementById('f-direction').value = dir;
  document.getElementById('dir-long').classList.toggle('active', dir === 'LONG');
  document.getElementById('dir-short').classList.toggle('active', dir === 'SHORT');
}

function toggleEmotion(btn) {
  btn.classList.toggle('active');
  const active = Array.from(document.querySelectorAll('.emotion-btn.active')).map(b => b.dataset.emotion);
  document.getElementById('f-emotions').value = active.join(',');
}

function updateSlider(el, id) {
  document.getElementById(id).textContent = `${el.value}/10`;
}

function calcRR() {
  const entry = parseFloat(document.getElementById('f-entry-price').value);
  const sl = parseFloat(document.getElementById('f-sl').value);
  const tp = parseFloat(document.getElementById('f-tp').value);
  if (entry && sl && tp) {
    const risk = Math.abs(entry - sl);
    const reward = Math.abs(tp - entry);
    document.getElementById('rr-value').textContent = risk > 0 ? (reward / risk).toFixed(2) + ':1' : '—';
  }
  calcRPercent();
}

function calcRPercent() {
  const risk = parseFloat(document.getElementById('f-risk').value);
  const capital = parseFloat(document.getElementById('f-capital').value) || settings.capital;
  if (risk && capital) {
    const pct = (risk / capital * 100).toFixed(2);
    document.getElementById('risk-percent').textContent = pct + '%';
    document.getElementById('risk-percent').style.color = pct > settings.maxRisk ? 'var(--red)' : 'var(--green)';
  }
}

function calcPnL() {
  const ep = parseFloat(document.getElementById('f-entry-price').value);
  const xp = parseFloat(document.getElementById('f-exit-price').value);
  const size = parseFloat(document.getElementById('f-size').value);
  const dir = document.getElementById('f-direction').value;
  if (ep && xp && size) {
    const raw = dir === 'LONG' ? (xp - ep) * size : (ep - xp) * size;
    document.getElementById('f-pnl').value = parseFloat(raw.toFixed(4));
    document.getElementById('f-status').value = raw > 0 ? 'win' : raw < 0 ? 'loss' : 'breakeven';
  }
}

function saveTrade(e) {
  e.preventDefault();
  const pnl = parseFloat(document.getElementById('f-pnl').value) || 0;
  const fees = parseFloat(document.getElementById('f-fees').value) || 0;
  
  const trade = {
    id: editingId || Date.now().toString(),
    instrument: document.getElementById('f-instrument').value,
    account: document.getElementById('f-account').value || 'Compte Principal',
    market: document.getElementById('f-market').value,
    direction: document.getElementById('f-direction').value,
    strategy: document.getElementById('f-strategy').value,
    setup: document.getElementById('f-setup').value,
    entryDate: document.getElementById('f-entry-date').value,
    entryPrice: parseFloat(document.getElementById('f-entry-price').value) || 0,
    size: parseFloat(document.getElementById('f-size').value) || 0,
    sizeUnit: document.getElementById('f-size-unit').value,
    sl: parseFloat(document.getElementById('f-sl').value) || null,
    tp: parseFloat(document.getElementById('f-tp').value) || null,
    risk: parseFloat(document.getElementById('f-risk').value) || null,
    exitDate: document.getElementById('f-exit-date').value || null,
    exitPrice: parseFloat(document.getElementById('f-exit-price').value) || null,
    pnl, fees, netPnl: pnl - fees,
    status: document.getElementById('f-status').value,
    timeframe: document.getElementById('f-timeframe').value,
    tags: document.getElementById('f-tags').value,
    emotions: document.getElementById('f-emotions').value,
    discipline: parseInt(document.getElementById('f-discipline').value),
    execution: parseInt(document.getElementById('f-execution').value),
    reasonEntry: document.getElementById('f-reason-entry').value,
    lesson: document.getElementById('f-lesson').value,
    screenshot: document.getElementById('f-screenshot').value,
    rules: {
      plan: document.getElementById('r-plan').checked,
      sl: document.getElementById('r-sl').checked,
      risk: document.getElementById('r-risk').checked,
      entry: document.getElementById('r-entry').checked
    }
  };
  
  // Auto-add strategy/setup to settings
  if (trade.strategy && !settings.strategies.includes(trade.strategy)) settings.strategies.push(trade.strategy);
  if (trade.setup && !settings.setups.includes(trade.setup)) settings.setups.push(trade.setup);
  if (trade.account && !settings.accounts.includes(trade.account)) settings.accounts.push(trade.account);
  
  if (editingId) {
    const idx = trades.findIndex(t => t.id === editingId);
    if (idx !== -1) trades[idx] = trade;
    editingId = null;
    showToast('Trade modifié avec succès', 'success');
  } else {
    trades.push(trade);
    showToast('Trade enregistré ✅', 'success');
  }
  
  saveData();
  updateDataLists();
  resetForm();
  navigateTo('trades');
}

function resetForm() {
  document.getElementById('trade-form').reset();
  document.querySelectorAll('.emotion-btn').forEach(b => b.classList.remove('active'));
  document.getElementById('f-direction').value = 'LONG';
  document.getElementById('dir-long').classList.add('active');
  document.getElementById('dir-short').classList.remove('active');
  document.getElementById('rr-value').textContent = '—';
  document.getElementById('risk-percent').textContent = '—';
  document.getElementById('discipline-val').textContent = '7/10';
  document.getElementById('execution-val').textContent = '7/10';
  document.getElementById('f-discipline').value = 7;
  document.getElementById('f-execution').value = 7;
  editingId = null;
  setDefaultDateTime();
}

function updateDataLists() {
  const strats = document.getElementById('strategies-list');
  if (strats) strats.innerHTML = settings.strategies.map(s => `<option value="${s}">`).join('');
  const setups = document.getElementById('setups-list');
  if (setups) setups.innerHTML = settings.setups.map(s => `<option value="${s}">`).join('');
  const accounts = document.getElementById('accounts-list');
  if (accounts) accounts.innerHTML = settings.accounts.map(s => `<option value="${s}">`).join('');
  const stratFilter = document.getElementById('filter-strategy-list');
  if (stratFilter) {
    const cur = stratFilter.value;
    stratFilter.innerHTML = '<option value="all">Toutes stratégies</option>';
    settings.strategies.forEach(s => stratFilter.innerHTML += `<option value="${s}">${s}</option>`);
    if (settings.strategies.includes(cur)) stratFilter.value = cur;
  }
}

// ============ TRADES PAGE ============
function renderTradesPage(ts) {
  filteredTrades = applyTradeFilters(ts);
  const total = filteredTrades.length;
  const pages = Math.ceil(total / TRADES_PER_PAGE);
  if (currentTradePage > pages) currentTradePage = 1;
  const slice = filteredTrades.slice((currentTradePage - 1) * TRADES_PER_PAGE, currentTradePage * TRADES_PER_PAGE);
  
  document.getElementById('trades-table-container').innerHTML = slice.length ? `
    <table class="trade-table">
      <thead><tr>
        <th>Date</th><th>Instrument</th><th>Marché</th><th>Direction</th>
        <th>Stratégie</th><th>Entrée</th><th>Sortie</th><th>Taille</th>
        <th>P&L Brut</th><th>Frais</th><th>P&L Net</th><th>R:R</th><th>Statut</th>
      </tr></thead>
      <tbody>${slice.map(t => fullTradeRow(t)).join('')}</tbody>
    </table>` : emptyState('Aucun trade trouvé', 'Essayez de modifier vos filtres');
  
  renderPagination(pages);
}

function fullTradeRow(t) {
  const rr = t.entryPrice && t.sl && t.exitPrice
    ? (Math.abs((t.exitPrice - t.entryPrice) / (t.entryPrice - t.sl))).toFixed(2) : '—';
  const pnl = t.pnl || 0;
  const netPnl = pnl - (t.fees || 0);
  return `<tr onclick="openTradeModal('${t.id}')">
    <td>${formatDate(t.entryDate)}</td>
    <td style="font-weight:700">${t.instrument}</td>
    <td style="text-transform:uppercase;font-size:10px">${t.market || '—'}</td>
    <td><span class="badge badge-${t.direction?.toLowerCase()}">${t.direction}</span></td>
    <td>${t.strategy || '—'}</td>
    <td>${t.entryPrice || '—'}</td>
    <td>${t.exitPrice || '—'}</td>
    <td>${t.size || '—'}</td>
    <td class="${pnl >= 0 ? 'pnl-pos' : 'pnl-neg'}">${settings.currency}${pnl.toFixed(2)}</td>
    <td style="color:var(--text-muted)">${settings.currency}${(t.fees || 0).toFixed(2)}</td>
    <td class="${netPnl >= 0 ? 'pnl-pos' : 'pnl-neg'}" style="font-weight:700">${settings.currency}${netPnl.toFixed(2)}</td>
    <td>${rr}</td>
    <td><span class="badge badge-${t.status}">${statusLabel(t.status)}</span></td>
  </tr>`;
}

function applyTradeFilters(ts) {
  const search = document.getElementById('search-trades')?.value?.toLowerCase() || '';
  const status = document.getElementById('filter-status')?.value || 'all';
  const strategy = document.getElementById('filter-strategy-list')?.value || 'all';
  const market = document.getElementById('filter-market-list')?.value || 'all';
  return ts.filter(t => {
    if (status !== 'all' && t.status !== status) return false;
    if (strategy !== 'all' && t.strategy !== strategy) return false;
    if (market !== 'all' && t.market !== market) return false;
    if (search && !JSON.stringify(t).toLowerCase().includes(search)) return false;
    return true;
  });
}

function filterTrades() {
  currentTradePage = 1;
  renderTradesPage(getFilteredTrades());
}

function renderPagination(total) {
  const el = document.getElementById('pagination');
  if (!el) return;
  if (total <= 1) { el.innerHTML = ''; return; }
  let html = '';
  for (let i = 1; i <= total; i++) {
    html += `<button class="page-btn ${i === currentTradePage ? 'active' : ''}" onclick="goToPage(${i})">${i}</button>`;
  }
  el.innerHTML = html;
}

function goToPage(p) {
  currentTradePage = p;
  renderTradesPage(getFilteredTrades());
}

// ============ ANALYTICS ============
function renderAnalytics(ts) {
  renderStrategyBreakdown(ts);
  renderInstrumentBreakdown(ts);
  renderStreaks(ts);
  renderTopTrades(ts);
  renderRiskReport(ts);
  renderHeatmap(ts);
}

function renderStrategyBreakdown(ts) {
  const closed = ts.filter(t => t.status !== 'open' && t.strategy);
  const byStrat = {};
  closed.forEach(t => {
    if (!byStrat[t.strategy]) byStrat[t.strategy] = { wins: 0, losses: 0, pnl: 0, count: 0 };
    byStrat[t.strategy].count++;
    byStrat[t.strategy].pnl += t.pnl || 0;
    if (t.status === 'win') byStrat[t.strategy].wins++;
    else byStrat[t.strategy].losses++;
  });
  const maxPnl = Math.max(...Object.values(byStrat).map(s => Math.abs(s.pnl)));
  const c = settings.currency;
  document.getElementById('strategy-breakdown').innerHTML = Object.keys(byStrat).length ? `
    <table class="breakdown-table">
      <thead><tr><th>Stratégie</th><th>Trades</th><th>WR%</th><th>P&L</th></tr></thead>
      <tbody>${Object.entries(byStrat).sort((a,b) => b[1].pnl - a[1].pnl).map(([name, s]) => `
        <tr>
          <td>${name}</td>
          <td>${s.count}</td>
          <td style="color:${s.wins/s.count>=0.5?'var(--green)':'var(--red)'}">${(s.wins/s.count*100).toFixed(0)}%</td>
          <td>
            <div class="${s.pnl>=0?'pnl-pos':'pnl-neg'}">${c}${s.pnl.toFixed(2)}</div>
            <div class="bar-fill" style="width:${Math.abs(s.pnl)/maxPnl*100}%;background:${s.pnl>=0?'var(--green)':'var(--red)'}"></div>
          </td>
        </tr>`).join('')}
      </tbody>
    </table>` : '<div class="empty-state"><p>Pas assez de données</p></div>';
}

function renderInstrumentBreakdown(ts) {
  const closed = ts.filter(t => t.status !== 'open');
  const byInstr = {};
  closed.forEach(t => {
    if (!byInstr[t.instrument]) byInstr[t.instrument] = { pnl: 0, count: 0, wins: 0 };
    byInstr[t.instrument].count++;
    byInstr[t.instrument].pnl += t.pnl || 0;
    if (t.status === 'win') byInstr[t.instrument].wins++;
  });
  const maxPnl = Math.max(...Object.values(byInstr).map(s => Math.abs(s.pnl)));
  const c = settings.currency;
  document.getElementById('instrument-breakdown').innerHTML = Object.keys(byInstr).length ? `
    <table class="breakdown-table">
      <thead><tr><th>Instrument</th><th>Trades</th><th>WR%</th><th>P&L</th></tr></thead>
      <tbody>${Object.entries(byInstr).sort((a,b) => b[1].pnl - a[1].pnl).slice(0,10).map(([name, s]) => `
        <tr>
          <td style="font-weight:700">${name}</td>
          <td>${s.count}</td>
          <td style="color:${s.wins/s.count>=0.5?'var(--green)':'var(--red)'}">${(s.wins/s.count*100).toFixed(0)}%</td>
          <td>
            <div class="${s.pnl>=0?'pnl-pos':'pnl-neg'}">${c}${s.pnl.toFixed(2)}</div>
            <div class="bar-fill" style="width:${Math.abs(s.pnl)/maxPnl*100}%;background:${s.pnl>=0?'var(--green)':'var(--red)'}"></div>
          </td>
        </tr>`).join('')}
      </tbody>
    </table>` : '<div class="empty-state"><p>Pas assez de données</p></div>';
}

function renderStreaks(ts) {
  const sorted = [...ts.filter(t => t.status !== 'open')]
    .sort((a, b) => new Date(a.entryDate) - new Date(b.entryDate));
  
  let maxWin = 0, maxLoss = 0, curWin = 0, curLoss = 0;
  sorted.forEach(t => {
    if (t.status === 'win') { curWin++; curLoss = 0; maxWin = Math.max(maxWin, curWin); }
    else if (t.status === 'loss') { curLoss++; curWin = 0; maxLoss = Math.max(maxLoss, curLoss); }
  });
  
  const last50 = sorted.slice(-50);
  const blocks = last50.map(t => `<div class="streak-block ${t.status === 'win' ? 'w' : t.status === 'loss' ? 'l' : 'b'}" title="${t.instrument} ${settings.currency}${(t.pnl||0).toFixed(2)}"></div>`).join('');
  
  document.getElementById('streaks-analysis').innerHTML = `
    <div class="streak-info-grid">
      <div class="streak-info-item">
        <div class="streak-info-value" style="color:var(--green)">${maxWin}</div>
        <div class="streak-info-label">Max Win Streak</div>
      </div>
      <div class="streak-info-item">
        <div class="streak-info-value" style="color:var(--red)">${maxLoss}</div>
        <div class="streak-info-label">Max Loss Streak</div>
      </div>
      <div class="streak-info-item">
        <div class="streak-info-value" style="color:var(--green)">${curWin}</div>
        <div class="streak-info-label">Série actuelle (W)</div>
      </div>
      <div class="streak-info-item">
        <div class="streak-info-value" style="color:var(--red)">${curLoss}</div>
        <div class="streak-info-label">Série actuelle (L)</div>
      </div>
    </div>
    <div style="font-size:11px;color:var(--text-muted);margin-bottom:6px">50 derniers trades (🟩=Win 🟥=Loss)</div>
    <div class="streak-bar">${blocks}</div>`;
}

function renderTopTrades(ts) {
  const sorted = [...ts.filter(t => t.status !== 'open')].sort((a, b) => b.pnl - a.pnl);
  const c = settings.currency;
  const topWins = sorted.slice(0, 5);
  const topLoss = sorted.slice(-5).reverse();
  
  const renderList = (list) => list.length ? `<table class="breakdown-table">
    <thead><tr><th>Instrument</th><th>Date</th><th>Stratégie</th><th>P&L</th></tr></thead>
    <tbody>${list.map(t => `<tr onclick="openTradeModal('${t.id}')" style="cursor:pointer">
      <td style="font-weight:700">${t.instrument}</td>
      <td>${formatDate(t.entryDate)}</td>
      <td>${t.strategy || '—'}</td>
      <td class="${(t.pnl||0)>=0?'pnl-pos':'pnl-neg'}" style="font-weight:700">${c}${(t.pnl||0).toFixed(2)}</td>
    </tr>`).join('')}</tbody>
  </table>` : '<div class="empty-state"><p>Aucun trade</p></div>';
  
  document.getElementById('top-wins').innerHTML = renderList(topWins);
  document.getElementById('top-losses').innerHTML = renderList(topLoss);
}

function renderRiskReport(ts) {
  const withRisk = ts.filter(t => t.risk && t.risk > 0);
  const cap = settings.capital;
  const maxRisk = settings.maxRisk;
  const overRisk = withRisk.filter(t => (t.risk / cap * 100) > maxRisk);
  const avgRisk = withRisk.length ? withRisk.reduce((s, t) => s + t.risk / cap * 100, 0) / withRisk.length : 0;
  const c = settings.currency;
  
  const s = calcStats(ts);
  const ddPct = cap > 0 ? (s.maxDD / cap * 100) : 0;
  
  document.getElementById('risk-report').innerHTML = `
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:16px">
      <div>
        <div class="detail-label">Risque moyen par trade</div>
        <div class="detail-value">${avgRisk.toFixed(2)}% <span style="color:var(--text-muted);font-size:12px">(max: ${maxRisk}%)</span></div>
        <div class="risk-meter"><div class="risk-fill" style="width:${Math.min(avgRisk/maxRisk*100,100)}%;background:${avgRisk>maxRisk?'var(--red)':'var(--green)'}"></div></div>
      </div>
      <div>
        <div class="detail-label">Trades hors limite risque</div>
        <div class="detail-value" style="color:${overRisk.length>0?'var(--red)':'var(--green)'}">${overRisk.length} / ${withRisk.length}</div>
      </div>
      <div>
        <div class="detail-label">Max Drawdown</div>
        <div class="detail-value" style="color:${ddPct>settings.maxDD?'var(--red)':'var(--yellow)'}">${c}${s.maxDD.toFixed(2)} (${ddPct.toFixed(1)}%)</div>
        <div class="risk-meter"><div class="risk-fill" style="width:${Math.min(ddPct/settings.maxDD*100,100)}%;background:${ddPct>settings.maxDD?'var(--red)':'var(--yellow)'}"></div></div>
      </div>
      <div>
        <div class="detail-label">Capital actuel estimé</div>
        <div class="detail-value">${c}${(cap + s.netPnL).toFixed(2)}</div>
      </div>
    </div>`;
}

function renderHeatmap(ts) {
  const matrix = {};
  const days = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven'];
  ts.filter(t => t.status !== 'open').forEach(t => {
    const d = new Date(t.entryDate);
    const day = (d.getDay() + 6) % 7;
    const hour = d.getHours();
    const key = `${day}-${hour}`;
    if (!matrix[key]) matrix[key] = 0;
    matrix[key] += (t.pnl || 0);
  });
  
  const allVals = Object.values(matrix);
  const maxAbs = Math.max(...allVals.map(Math.abs), 1);
  
  let html = '<div class="heatmap-wrapper"><table class="heatmap-table"><thead><tr><th></th>';
  for (let h = 0; h <= 23; h++) html += `<th>${h}h</th>`;
  html += '</tr></thead><tbody>';
  for (let d = 0; d <= 4; d++) {
    html += `<tr><th style="text-align:left;padding:4px 8px;color:var(--text-muted);font-size:11px">${days[d]}</th>`;
    for (let h = 0; h <= 23; h++) {
      const v = matrix[`${d}-${h}`] || 0;
      const intensity = Math.abs(v) / maxAbs;
      const bg = v > 0
        ? `rgba(0,229,150,${0.1 + intensity * 0.6})`
        : v < 0
          ? `rgba(255,71,87,${0.1 + intensity * 0.6})`
          : 'rgba(255,255,255,0.03)';
      const label = v !== 0 ? (v > 0 ? '+' : '') + v.toFixed(0) : '';
      html += `<td class="heatmap-cell" style="background:${bg}" title="${days[d]} ${h}h: ${settings.currency}${v.toFixed(2)}">${label}</td>`;
    }
    html += '</tr>';
  }
  html += '</tbody></table></div>';
  document.getElementById('heatmap-container').innerHTML = html;
}

// ============ CALENDAR ============
function renderCalendar() {
  const year = calendarDate.getFullYear();
  const month = calendarDate.getMonth();
  const monthNames = ['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];
  document.getElementById('calendar-title').textContent = `${monthNames[month]} ${year}`;
  
  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);
  const startOffset = (firstDay.getDay() + 6) % 7;
  
  const dayData = {};
  trades.filter(t => {
    const d = new Date(t.entryDate);
    return d.getFullYear() === year && d.getMonth() === month;
  }).forEach(t => {
    const day = new Date(t.entryDate).getDate();
    if (!dayData[day]) dayData[day] = { pnl: 0, count: 0, trades: [] };
    dayData[day].pnl += t.pnl || 0;
    dayData[day].count++;
    dayData[day].trades.push(t);
  });
  
  const today = new Date();
  let html = '<div class="calendar-grid">';
  ['Lun','Mar','Mer','Jeu','Ven','Sam','Dim'].forEach(d => html += `<div class="cal-header">${d}</div>`);
  
  for (let i = 0; i < startOffset; i++) html += '<div class="cal-day empty"></div>';
  
  for (let d = 1; d <= lastDay.getDate(); d++) {
    const data = dayData[d];
    const isToday = today.getDate() === d && today.getMonth() === month && today.getFullYear() === year;
    const cls = data ? (data.pnl >= 0 ? 'win' : 'loss') : '';
    html += `<div class="cal-day ${cls} ${isToday ? 'today' : ''}" onclick="showCalDay(${year},${month+1},${d})">
      <div class="cal-day-num">${d}</div>
      ${data ? `<div class="cal-pnl ${data.pnl>=0?'pos':'neg'}">${settings.currency}${data.pnl.toFixed(2)}</div>
      <div class="cal-trades-count">${data.count} trade${data.count>1?'s':''}</div>` : ''}
    </div>`;
  }
  
  html += '</div>';
  document.getElementById('calendar-container').innerHTML = html;
}

function showCalDay(year, month, day) {
  const dayTrades = trades.filter(t => {
    const d = new Date(t.entryDate);
    return d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day;
  });
  const detail = document.getElementById('calendar-day-detail');
  if (!dayTrades.length) { detail.classList.add('hidden'); return; }
  const pnl = dayTrades.reduce((s, t) => s + (t.pnl || 0), 0);
  const c = settings.currency;
  detail.classList.remove('hidden');
  detail.innerHTML = `
    <div class="section-header">
      <h3>${day}/${month}/${year} — ${dayTrades.length} trade${dayTrades.length>1?'s':''} | P&L: <span class="${pnl>=0?'pnl-pos':'pnl-neg'}">${c}${pnl.toFixed(2)}</span></h3>
    </div>
    <table class="trade-table">
      <thead><tr><th>Instrument</th><th>Direction</th><th>Stratégie</th><th>Entrée</th><th>Sortie</th><th>P&L</th><th>Statut</th></tr></thead>
      <tbody>${dayTrades.map(t => `<tr onclick="openTradeModal('${t.id}')" style="cursor:pointer">
        <td style="font-weight:700">${t.instrument}</td>
        <td><span class="badge badge-${t.direction?.toLowerCase()}">${t.direction}</span></td>
        <td>${t.strategy || '—'}</td>
        <td>${t.entryPrice || '—'}</td>
        <td>${t.exitPrice || '—'}</td>
        <td class="${(t.pnl||0)>=0?'pnl-pos':'pnl-neg'}">${c}${(t.pnl||0).toFixed(2)}</td>
        <td><span class="badge badge-${t.status}">${statusLabel(t.status)}</span></td>
      </tr>`).join('')}</tbody>
    </table>`;
}

function changeMonth(delta) {
  calendarDate.setMonth(calendarDate.getMonth() + delta);
  renderCalendar();
}

// ============ PSYCHOLOGY ============
function renderPsychology(ts) {
  renderEmotionPnl(ts);
  renderDisciplineChart(ts);
  renderOffPlanStats(ts);
  renderEmotionFreq(ts);
  renderPsychJournal(ts);
}

function renderEmotionPnl(ts) {
  const ctx = document.getElementById('emotionPnlChart').getContext('2d');
  if (charts.emotionPnl) charts.emotionPnl.destroy();
  const emotionMap = {};
  ts.filter(t => t.emotions).forEach(t => {
    t.emotions.split(',').filter(Boolean).forEach(e => {
      if (!emotionMap[e]) emotionMap[e] = { pnl: 0, count: 0 };
      emotionMap[e].pnl += t.pnl || 0;
      emotionMap[e].count++;
    });
  });
  const labels = Object.keys(emotionMap);
  const data = labels.map(l => parseFloat((emotionMap[l].pnl / emotionMap[l].count).toFixed(2)));
  charts.emotionPnl = new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [{ data, backgroundColor: data.map(v => v >= 0 ? 'rgba(0,229,150,0.6)' : 'rgba(255,71,87,0.6)'), borderRadius: 4 }]
    },
    options: { ...chartOptions(settings.currency), plugins: { legend: { display: false } } }
  });
}

function renderDisciplineChart(ts) {
  const ctx = document.getElementById('disciplineChart').getContext('2d');
  if (charts.discipline) charts.discipline.destroy();
  const withDisc = ts.filter(t => t.discipline && t.pnl !== undefined);
  const buckets = {};
  withDisc.forEach(t => {
    const k = Math.floor(t.discipline);
    if (!buckets[k]) buckets[k] = { pnl: 0, count: 0 };
    buckets[k].pnl += t.pnl;
    buckets[k].count++;
  });
  const labels = Object.keys(buckets).sort((a,b) => a-b);
  const data = labels.map(k => parseFloat((buckets[k].pnl / buckets[k].count).toFixed(2)));
  charts.discipline = new Chart(ctx, {
    type: 'line',
    data: {
      labels: labels.map(k => `${k}/10`),
      datasets: [{
        data, borderColor: '#a855f7', backgroundColor: 'rgba(168,85,247,0.1)',
        fill: true, tension: 0.3, borderWidth: 2, pointRadius: 5,
        pointBackgroundColor: '#a855f7'
      }]
    },
    options: { ...chartOptions(settings.currency), plugins: { legend: { display: false } } }
  });
}

function renderOffPlanStats(ts) {
  const total = ts.length;
  const offPlan = ts.filter(t => t.rules && (!t.rules.plan || !t.rules.sl || !t.rules.risk || !t.rules.entry));
  const offPlanPnl = offPlan.reduce((s, t) => s + (t.pnl || 0), 0);
  const onPlan = ts.filter(t => t.rules && t.rules.plan && t.rules.sl && t.rules.risk && t.rules.entry);
  const onPlanPnl = onPlan.reduce((s, t) => s + (t.pnl || 0), 0);
  const c = settings.currency;
  document.getElementById('off-plan-stats').innerHTML = `
    <div style="display:grid;gap:12px">
      <div class="detail-item">
        <div class="detail-label">Trades dans le plan</div>
        <div class="detail-value" style="color:var(--green)">${onPlan.length} (${total?Math.round(onPlan.length/total*100):0}%) → ${c}${onPlanPnl.toFixed(2)}</div>
      </div>
      <div class="detail-item">
        <div class="detail-label">Trades hors plan</div>
        <div class="detail-value" style="color:var(--red)">${offPlan.length} (${total?Math.round(offPlan.length/total*100):0}%) → ${c}${offPlanPnl.toFixed(2)}</div>
      </div>
      <div class="detail-item">
        <div class="detail-label">P&L perdu hors plan</div>
        <div class="detail-value" style="color:${offPlanPnl<0?'var(--red)':'var(--green)'}; font-size:20px">${c}${Math.abs(offPlanPnl).toFixed(2)}</div>
      </div>
    </div>`;
}

function renderEmotionFreq(ts) {
  const ctx = document.getElementById('emotionFreqChart').getContext('2d');
  if (charts.emotionFreq) charts.emotionFreq.destroy();
  const freq = {};
  ts.filter(t => t.emotions).forEach(t => {
    t.emotions.split(',').filter(Boolean).forEach(e => { freq[e] = (freq[e] || 0) + 1; });
  });
  const labels = Object.keys(freq);
  const data = labels.map(l => freq[l]);
  charts.emotionFreq = new Chart(ctx, {
    type: 'polarArea',
    data: {
      labels,
      datasets: [{
        data,
        backgroundColor: ['rgba(0,212,255,0.6)','rgba(0,229,150,0.6)','rgba(255,71,87,0.6)','rgba(255,211,42,0.6)','rgba(168,85,247,0.6)','rgba(61,139,255,0.6)','rgba(255,107,53,0.6)','rgba(0,229,150,0.4)','rgba(255,71,87,0.4)'],
        borderWidth: 0
      }]
    },
    options: { plugins: { legend: { labels: { color: '#8099b8', font: { size: 10 } } } } }
  });
}

function renderPsychJournal(ts) {
  const withNotes = ts.filter(t => t.lesson || t.reasonEntry).slice(-10).reverse();
  document.getElementById('psych-journal-list').innerHTML = withNotes.length ? withNotes.map(t => `
    <div class="psych-entry" onclick="openTradeModal('${t.id}')" style="cursor:pointer">
      <div style="display:flex;gap:8px;align-items:center;margin-bottom:6px">
        <span style="font-weight:700">${t.instrument}</span>
        <span class="badge badge-${t.status}">${statusLabel(t.status)}</span>
        <span class="${(t.pnl||0)>=0?'pnl-pos':'pnl-neg'}" style="font-family:var(--font-mono)">${settings.currency}${(t.pnl||0).toFixed(2)}</span>
        <span style="color:var(--text-muted);font-size:11px;margin-left:auto">${formatDate(t.entryDate)}</span>
      </div>
      ${t.reasonEntry ? `<div style="color:var(--text-secondary)">💭 ${t.reasonEntry}</div>` : ''}
      ${t.lesson ? `<div style="color:var(--accent);margin-top:4px">💡 ${t.lesson}</div>` : ''}
    </div>`).join('') : '<div class="empty-state"><p>Ajoutez des notes à vos trades pour voir votre journal psychologique</p></div>';
}

// ============ TRADE MODAL ============
function openTradeModal(id) {
  selectedTradeId = id;
  const t = trades.find(t => t.id === id);
  if (!t) return;
  const c = settings.currency;
  const rr = t.entryPrice && t.sl && t.exitPrice
    ? Math.abs((t.exitPrice - t.entryPrice) / (t.entryPrice - t.sl)).toFixed(2) : '—';
  document.getElementById('modal-title').textContent = `${t.instrument} — ${t.direction} — ${statusLabel(t.status)}`;
  document.getElementById('modal-body').innerHTML = `
    <div class="trade-detail-grid">
      <div class="detail-item"><div class="detail-label">Instrument</div><div class="detail-value">${t.instrument}</div></div>
      <div class="detail-item"><div class="detail-label">Marché</div><div class="detail-value">${t.market || '—'}</div></div>
      <div class="detail-item"><div class="detail-label">Stratégie</div><div class="detail-value">${t.strategy || '—'}</div></div>
      <div class="detail-item"><div class="detail-label">Setup</div><div class="detail-value">${t.setup || '—'}</div></div>
      <div class="detail-item"><div class="detail-label">Entrée</div><div class="detail-value">${formatDate(t.entryDate)}</div></div>
      <div class="detail-item"><div class="detail-label">Sortie</div><div class="detail-value">${formatDate(t.exitDate)}</div></div>
      <div class="detail-item"><div class="detail-label">Prix entrée</div><div class="detail-value">${t.entryPrice}</div></div>
      <div class="detail-item"><div class="detail-label">Prix sortie</div><div class="detail-value">${t.exitPrice || '—'}</div></div>
      <div class="detail-item"><div class="detail-label">Stop Loss</div><div class="detail-value" style="color:var(--red)">${t.sl || '—'}</div></div>
      <div class="detail-item"><div class="detail-label">Take Profit</div><div class="detail-value" style="color:var(--green)">${t.tp || '—'}</div></div>
      <div class="detail-item"><div class="detail-label">Taille</div><div class="detail-value">${t.size} ${t.sizeUnit}</div></div>
      <div class="detail-item"><div class="detail-label">R:R réalisé</div><div class="detail-value">${rr}</div></div>
      <div class="detail-item"><div class="detail-label">P&L Brut</div><div class="detail-value ${(t.pnl||0)>=0?'pnl-pos':'pnl-neg'}" style="font-size:18px">${c}${(t.pnl||0).toFixed(2)}</div></div>
      <div class="detail-item"><div class="detail-label">Commissions</div><div class="detail-value" style="color:var(--text-muted)">${c}${(t.fees||0).toFixed(2)}</div></div>
      <div class="detail-item"><div class="detail-label">P&L Net</div><div class="detail-value ${((t.pnl||0)-(t.fees||0))>=0?'pnl-pos':'pnl-neg'}" style="font-size:18px;font-weight:700">${c}${((t.pnl||0)-(t.fees||0)).toFixed(2)}</div></div>
      <div class="detail-item"><div class="detail-label">Timeframe</div><div class="detail-value">${t.timeframe || '—'}</div></div>
    </div>
    ${t.emotions ? `<div class="detail-label" style="margin-bottom:6px">États émotionnels</div>
    <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px">${t.emotions.split(',').filter(Boolean).map(e => `<span class="badge" style="background:var(--accent-dim);color:var(--accent)">${e}</span>`).join('')}</div>` : ''}
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:12px">
      <div><div class="detail-label">Discipline</div><div style="display:flex;align-items:center;gap:8px"><div style="flex:1;height:6px;background:var(--bg-base);border-radius:3px"><div style="width:${(t.discipline||7)*10}%;height:100%;background:var(--purple);border-radius:3px"></div></div><span style="font-family:var(--font-mono);font-size:12px">${t.discipline || 7}/10</span></div></div>
      <div><div class="detail-label">Exécution</div><div style="display:flex;align-items:center;gap:8px"><div style="flex:1;height:6px;background:var(--bg-base);border-radius:3px"><div style="width:${(t.execution||7)*10}%;height:100%;background:var(--blue);border-radius:3px"></div></div><span style="font-family:var(--font-mono);font-size:12px">${t.execution || 7}/10</span></div></div>
    </div>
    ${t.reasonEntry ? `<div class="detail-notes"><strong style="color:var(--text-secondary)">💭 Raison d'entrée:</strong><br>${t.reasonEntry}</div>` : ''}
    ${t.lesson ? `<div class="detail-notes" style="margin-top:8px;border-left:3px solid var(--accent)"><strong style="color:var(--accent)">💡 Leçon:</strong><br>${t.lesson}</div>` : ''}
    ${t.tags ? `<div style="margin-top:12px"><div class="detail-label">Tags</div><div style="display:flex;flex-wrap:wrap;gap:6px">${t.tags.split(',').map(tg => `<span class="tag">${tg.trim()}</span>`).join('')}</div></div>` : ''}
    ${t.rules ? `<div style="margin-top:12px"><div class="detail-label">Règles</div><div style="display:grid;grid-template-columns:repeat(2,1fr);gap:4px">${Object.entries(t.rules).map(([k,v]) => `<span style="font-size:12px;color:${v?'var(--green)':'var(--red)'}">${v?'✅':'❌'} ${{plan:'Plan suivi',sl:'Stop Loss',risk:'Risque OK',entry:'Entrée OK'}[k]||k}</span>`).join('')}</div></div>` : ''}
    ${t.screenshot ? `<div style="margin-top:12px"><div class="detail-label">Capture d'écran</div><a href="${t.screenshot}" target="_blank" style="color:var(--accent);font-size:12px">🖼 Voir le screenshot →</a></div>` : ''}`;
  document.getElementById('trade-modal').classList.remove('hidden');
}

function closeModal() {
  document.getElementById('trade-modal').classList.add('hidden');
  selectedTradeId = null;
}

function deleteTrade() {
  if (!selectedTradeId) return;
  if (!confirm('Supprimer ce trade définitivement ?')) return;
  trades = trades.filter(t => t.id !== selectedTradeId);
  saveData();
  closeModal();
  showToast('Trade supprimé', 'error');
  renderPage(currentPage);
}

function editTrade() {
  const t = trades.find(t => t.id === selectedTradeId);
  if (!t) return;
  closeModal();
  editingId = t.id;
  navigateTo('add-trade');
  
  setTimeout(() => {
    document.getElementById('f-instrument').value = t.instrument || '';
    document.getElementById('f-account').value = t.account || '';
    document.getElementById('f-market').value = t.market || 'forex';
    document.getElementById('f-direction').value = t.direction || 'LONG';
    document.getElementById('dir-long').classList.toggle('active', t.direction !== 'SHORT');
    document.getElementById('dir-short').classList.toggle('active', t.direction === 'SHORT');
    document.getElementById('f-strategy').value = t.strategy || '';
    document.getElementById('f-setup').value = t.setup || '';
    document.getElementById('f-entry-date').value = t.entryDate || '';
    document.getElementById('f-entry-price').value = t.entryPrice || '';
    document.getElementById('f-size').value = t.size || '';
    document.getElementById('f-size-unit').value = t.sizeUnit || 'lots';
    document.getElementById('f-sl').value = t.sl || '';
    document.getElementById('f-tp').value = t.tp || '';
    document.getElementById('f-risk').value = t.risk || '';
    document.getElementById('f-exit-date').value = t.exitDate || '';
    document.getElementById('f-exit-price').value = t.exitPrice || '';
    document.getElementById('f-pnl').value = t.pnl || '';
    document.getElementById('f-fees').value = t.fees || 0;
    document.getElementById('f-status').value = t.status || 'win';
    document.getElementById('f-timeframe').value = t.timeframe || '';
    document.getElementById('f-tags').value = t.tags || '';
    document.getElementById('f-emotions').value = t.emotions || '';
    document.getElementById('f-discipline').value = t.discipline || 7;
    document.getElementById('discipline-val').textContent = `${t.discipline || 7}/10`;
    document.getElementById('f-execution').value = t.execution || 7;
    document.getElementById('execution-val').textContent = `${t.execution || 7}/10`;
    document.getElementById('f-reason-entry').value = t.reasonEntry || '';
    document.getElementById('f-lesson').value = t.lesson || '';
    document.getElementById('f-screenshot').value = t.screenshot || '';
    if (t.rules) {
      document.getElementById('r-plan').checked = t.rules.plan !== false;
      document.getElementById('r-sl').checked = t.rules.sl !== false;
      document.getElementById('r-risk').checked = t.rules.risk !== false;
      document.getElementById('r-entry').checked = t.rules.entry !== false;
    }
    if (t.emotions) {
      document.querySelectorAll('.emotion-btn').forEach(b => {
        b.classList.toggle('active', t.emotions.includes(b.dataset.emotion));
      });
    }
    document.querySelector('.form-title').textContent = '✏️ Modifier le trade';
  }, 100);
}

// ============ SETTINGS ============
function loadSettings() {
  const s = settings;
  const el = id => document.getElementById(id);
  if (el('s-capital')) el('s-capital').value = s.capital || '';
  if (el('s-max-risk')) el('s-max-risk').value = s.maxRisk || '';
  if (el('s-monthly-target')) el('s-monthly-target').value = s.monthlyTarget || '';
  if (el('s-max-dd')) el('s-max-dd').value = s.maxDD || '';
  if (el('s-rules')) el('s-rules').value = s.rules || '';
  if (el('s-currency')) el('s-currency').value = s.currency || '$';
  renderTagList('strategy', s.strategies);
  renderTagList('setup', s.setups);
  renderTagList('account', s.accounts);
}

function saveSettings() {
  const el = id => document.getElementById(id);
  settings.capital = parseFloat(el('s-capital')?.value) || settings.capital;
  settings.maxRisk = parseFloat(el('s-max-risk')?.value) || settings.maxRisk;
  settings.monthlyTarget = parseFloat(el('s-monthly-target')?.value) || settings.monthlyTarget;
  settings.maxDD = parseFloat(el('s-max-dd')?.value) || settings.maxDD;
  settings.rules = el('s-rules')?.value || '';
  settings.currency = el('s-currency')?.value || '$';
  saveData();
}

function addTag(type) {
  const el = document.getElementById(`new-${type}`);
  const val = el.value.trim();
  if (!val) return;
  const key = type === 'strategy' ? 'strategies' : type === 'setup' ? 'setups' : 'accounts';
  if (!settings[key].includes(val)) {
    settings[key].push(val);
    saveData();
    renderTagList(type, settings[key]);
    updateDataLists();
  }
  el.value = '';
}

function renderTagList(type, items) {
  const el = document.getElementById(`${type}-tags`);
  if (!el) return;
  const key = type === 'strategy' ? 'strategies' : type === 'setup' ? 'setups' : 'accounts';
  el.innerHTML = items.map(item => `
    <span class="tag">${item}
      <button class="del-tag" onclick="removeTag('${key}','${item}')">✕</button>
    </span>`).join('');
}

function removeTag(key, val) {
  settings[key] = settings[key].filter(v => v !== val);
  saveData();
  const type = key === 'strategies' ? 'strategy' : key === 'setups' ? 'setup' : 'account';
  renderTagList(type, settings[key]);
  updateDataLists();
}

function setTheme(theme) {
  document.body.classList.toggle('light-theme', theme === 'light');
  document.querySelectorAll('.theme-btn').forEach(b => b.classList.remove('active'));
  document.querySelector(`.theme-btn[onclick="setTheme('${theme}')"]`)?.classList.add('active');
  localStorage.setItem('te_theme', theme);
}

// Load saved theme
const savedTheme = localStorage.getItem('te_theme');
if (savedTheme === 'light') {
  document.body.classList.add('light-theme');
  setTimeout(() => document.querySelector(`.theme-btn[onclick="setTheme('light')"]`)?.classList.add('active'), 100);
}

// ============ IMPORT / EXPORT ============
function exportCSV() {
  if (!trades.length) { showToast('Aucun trade à exporter', 'info'); return; }
  const headers = ['id','instrument','market','direction','strategy','setup','entryDate','entryPrice','exitDate','exitPrice','size','sizeUnit','sl','tp','risk','pnl','fees','status','timeframe','emotions','discipline','execution','tags','reasonEntry','lesson','account'];
  const rows = trades.map(t => headers.map(h => {
    const v = t[h];
    if (typeof v === 'object') return JSON.stringify(v);
    return String(v ?? '').replace(/,/g, ';');
  }));
  const csv = [headers, ...rows].map(r => r.join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = `tradeedge_${new Date().toISOString().split('T')[0]}.csv`;
  a.click(); URL.revokeObjectURL(url);
  showToast(`${trades.length} trades exportés`, 'success');
}

function importCSV() {
  const input = document.createElement('input');
  input.type = 'file'; input.accept = '.csv';
  input.onchange = e => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      const lines = ev.target.result.split('\n').filter(Boolean);
      const headers = lines[0].split(',');
      let imported = 0;
      lines.slice(1).forEach(line => {
        const vals = line.split(',');
        const t = {};
        headers.forEach((h, i) => {
          let v = vals[i] || '';
          if (v === 'null' || v === 'undefined') v = null;
          else if (!isNaN(v) && v !== '') v = parseFloat(v);
          t[h.trim()] = v;
        });
        if (!t.id) t.id = Date.now().toString() + Math.random();
        if (!trades.find(x => x.id === t.id)) { trades.push(t); imported++; }
      });
      saveData(); updateDataLists(); renderAccountFilter();
      showToast(`${imported} trades importés`, 'success');
      renderPage(currentPage);
    };
    reader.readAsText(file);
  };
  input.click();
}

// ============ UTILITIES ============
function emptyState(title, sub) {
  return `<div class="empty-state"><div class="empty-icon">📊</div><p style="font-weight:700;margin-bottom:4px">${title}</p><p style="font-size:12px">${sub}</p></div>`;
}

function showToast(msg, type = 'info') {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  document.getElementById('toast-container').appendChild(el);
  setTimeout(() => el.remove(), 3000);
}

function clearAllTrades() {
  if (!confirm('Supprimer TOUS les trades ? Cette action est irréversible !')) return;
  trades = [];
  saveData();
  showToast('Tous les trades supprimés', 'error');
  renderPage(currentPage);
}

function resetAllData() {
  if (!confirm('Réinitialiser TOUTES les données ? Cette action est irréversible !')) return;
  localStorage.removeItem('te_trades');
  localStorage.removeItem('te_settings');
  localStorage.removeItem('te_theme');
  location.reload();
}

// Close modal on overlay click
document.getElementById('trade-modal').addEventListener('click', e => {
  if (e.target === document.getElementById('trade-modal')) closeModal();
});

// ============ DEMO DATA ============
function loadDemoData() {
  if (trades.length > 0) return;
  const instruments = ['EUR/USD', 'BTC/USDT', 'AAPL', 'GBP/JPY', 'ETH/USDT', 'SPX500', 'GOLD', 'NAS100'];
  const strategies = ['Breakout', 'Reversal', 'Scalp', 'Swing', 'Momentum'];
  const emotions = ['focused', 'calm', 'confident', 'fomo', 'fearful', 'revenge'];
  const statuses = ['win', 'win', 'win', 'loss', 'loss', 'breakeven'];
  for (let i = 0; i < 35; i++) {
    const status = statuses[Math.floor(Math.random() * statuses.length)];
    const pnl = status === 'win' ? Math.random() * 400 + 50 : status === 'loss' ? -(Math.random() * 200 + 20) : 0;
    const entryPrice = 100 + Math.random() * 200;
    const direction = Math.random() > 0.5 ? 'LONG' : 'SHORT';
    const daysAgo = Math.floor(Math.random() * 60);
    const d = new Date(); d.setDate(d.getDate() - daysAgo);
    d.setHours(Math.floor(Math.random() * 14) + 7);
    trades.push({
      id: Date.now().toString() + i,
      instrument: instruments[Math.floor(Math.random() * instruments.length)],
      market: ['forex','crypto','stocks','futures'][Math.floor(Math.random() * 4)],
      direction,
      strategy: strategies[Math.floor(Math.random() * strategies.length)],
      setup: 'Support/Resistance',
      entryDate: d.toISOString().slice(0, 16),
      entryPrice: parseFloat(entryPrice.toFixed(4)),
      exitDate: new Date(d.getTime() + 3600000).toISOString().slice(0, 16),
      exitPrice: parseFloat((entryPrice + (direction === 'LONG' ? pnl * 0.01 : -pnl * 0.01)).toFixed(4)),
      size: parseFloat((Math.random() * 2 + 0.1).toFixed(2)),
      sizeUnit: 'lots',
      sl: parseFloat((entryPrice * (direction === 'LONG' ? 0.98 : 1.02)).toFixed(4)),
      tp: parseFloat((entryPrice * (direction === 'LONG' ? 1.04 : 0.96)).toFixed(4)),
      risk: parseFloat((Math.random() * 200 + 50).toFixed(2)),
      pnl: parseFloat(pnl.toFixed(2)),
      fees: parseFloat((Math.random() * 5 + 1).toFixed(2)),
      status,
      timeframe: ['M15','H1','H4','D1'][Math.floor(Math.random() * 4)],
      emotions: emotions[Math.floor(Math.random() * emotions.length)],
      discipline: Math.floor(Math.random() * 4) + 6,
      execution: Math.floor(Math.random() * 4) + 6,
      tags: '',
      reasonEntry: 'Signal de cassure avec volume confirmé',
      lesson: status === 'loss' ? 'Entrée trop tôt, attendre confirmation chandelle suivante' : '',
      account: 'Compte Principal',
      rules: { plan: Math.random() > 0.2, sl: Math.random() > 0.1, risk: Math.random() > 0.15, entry: Math.random() > 0.2 }
    });
  }
  saveData();
}

// Load demo data if empty
loadDemoData();
renderPage('dashboard');
