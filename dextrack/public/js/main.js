// ── Bootstrap ─────────────────────────────────────────────────────────────────
import { getStaff } from './api.js';
import { getState, setCurrentUser, setActiveTeam, setStaff, loadPreferences } from './state.js';
import { initRouter, registerRoute, navigate, onBefore } from './router.js';
import { toast } from './components.js';

import { renderDashboard }  from './views/dashboard.js';
import { renderBoard }      from './views/board.js';
import { renderTickets }    from './views/tickets.js';
import { renderOverdue }    from './views/tickets.js';
import { renderSprints }    from './views/sprints.js';
import { renderBenchmarks } from './views/benchmarks.js';
import { renderNewTicket }  from './views/newticket.js';
import { renderSettings }   from './views/settings.js';

// ── Nav definition ────────────────────────────────────────────────────────────
const NAV_ITEMS = [
  {
    section: 'Overview',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="1" y="1" width="6" height="6" rx="1"/><rect x="9" y="1" width="6" height="6" rx="1"/><rect x="1" y="9" width="6" height="6" rx="1"/><rect x="9" y="9" width="6" height="6" rx="1"/></svg>` },
      { id: 'benchmarks', label: 'Benchmarks', icon: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><polyline points="1,13 5,7 9,10 15,3"/><line x1="1" y1="13" x2="15" y2="13"/></svg>` },
    ]
  },
  {
    section: 'Boards',
    items: [
      { id: 'board',   label: 'Jira Board', badge: 'board',   icon: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="1" y="3" width="4" height="10" rx="1"/><rect x="6" y="3" width="4" height="10" rx="1"/><rect x="11" y="3" width="4" height="10" rx="1"/></svg>` },
      { id: 'sprints', label: 'Sprints',    icon: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2 8C2 4.69 4.69 2 8 2s6 2.69 6 6"/><polyline points="12,6 14,8 16,6"/><line x1="8" y1="5" x2="8" y2="9"/><circle cx="8" cy="9" r=".8" fill="currentColor"/></svg>` },
    ]
  },
  {
    section: 'Tickets',
    items: [
      { id: 'tickets', label: 'All Tickets', badge: 'all',     icon: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="3" width="12" height="2" rx=".5"/><rect x="2" y="7" width="12" height="2" rx=".5"/><rect x="2" y="11" width="8" height="2" rx=".5"/></svg>` },
      { id: 'overdue', label: 'Overdue',     badge: 'overdue', icon: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="8" cy="8" r="6"/><line x1="8" y1="5" x2="8" y2="8"/><circle cx="8" cy="11" r=".5" fill="currentColor"/></svg>` },
    ]
  },
  {
    section: 'Actions',
    items: [
      { id: 'new', label: 'New Ticket', icon: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><line x1="8" y1="3" x2="8" y2="13"/><line x1="3" y1="8" x2="13" y2="8"/></svg>` },
    ]
  }
];

// ── Build sidebar ─────────────────────────────────────────────────────────────
function buildSidebar() {
  const nav = document.getElementById('sb-nav');
  nav.innerHTML = NAV_ITEMS.map(section => `
    <div class="sb-section">
      <div class="sb-label">${section.section}</div>
      ${section.items.map(item => `
        <button class="nav-item" id="nav-${item.id}" data-view="${item.id}">
          ${item.icon}
          <span>${item.label}</span>
          ${item.badge ? `<span class="nav-badge" id="badge-${item.badge}">0</span>` : ''}
        </button>
      `).join('')}
    </div>
  `).join('');

  // Settings footer
  document.getElementById('nav-settings').addEventListener('click', () => navigate('settings'));

  // Delegate nav clicks
  nav.addEventListener('click', e => {
    const btn = e.target.closest('[data-view]');
    if (btn) navigate(btn.dataset.view);
  });
}

// ── Update badges ─────────────────────────────────────────────────────────────
export async function refreshBadges() {
  const { activeTeam } = getState();
  const params = {};
  if (activeTeam !== 'all') params.team = activeTeam;

  const tickets = await import('./api.js').then(m => m.getTickets(params));
  if (!tickets) return;

  const allBadge     = document.getElementById('badge-all');
  const boardBadge   = document.getElementById('badge-board');
  const overdueBadge = document.getElementById('badge-overdue');

  if (allBadge)     allBadge.textContent     = tickets.length;
  if (boardBadge)   boardBadge.textContent   = tickets.filter(t => t.status !== 'Done').length;
  if (overdueBadge) {
    const today = new Date().toISOString().split('T')[0];
    overdueBadge.textContent = tickets.filter(t => t.status !== 'Done' && t.due_date && t.due_date < today).length;
  }
}

// ── Active nav state ──────────────────────────────────────────────────────────
function setActiveNav(view) {
  document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));
  document.getElementById('nav-' + view)?.classList.add('active');

  const TEAM_VIEWS = ['board', 'tickets', 'overdue', 'benchmarks', 'sprints'];
  const toggle = document.getElementById('team-toggle');
  toggle.style.display = TEAM_VIEWS.includes(view) ? 'flex' : 'none';

  const titles = {
    dashboard: 'Dashboard', board: 'Jira Board', tickets: 'All Tickets',
    overdue: 'Overdue Tickets', new: 'New Ticket', benchmarks: 'Benchmarks',
    sprints: 'Sprints', settings: 'Settings'
  };
  document.getElementById('page-title').textContent = titles[view] ?? view;

  const actions = document.getElementById('topbar-actions');
  if (['board', 'tickets', 'overdue', 'sprints'].includes(view)) {
    actions.innerHTML = `<button class="btn btn-primary btn-sm" id="action-new-ticket">
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" width="12" height="12"><line x1="8" y1="3" x2="8" y2="13"/><line x1="3" y1="8" x2="13" y2="8"/></svg>
      New Ticket
    </button>`;
    document.getElementById('action-new-ticket')?.addEventListener('click', () => navigate('new'));
  } else {
    actions.innerHTML = '';
  }
}

// ── Work week chip ────────────────────────────────────────────────────────────
function updateWeekChip() {
  const now = new Date();
  const day = now.getDay();
  const diffMon = day === 0 ? -6 : 1 - day;
  const mon = new Date(now); mon.setDate(now.getDate() + diffMon);
  const fri = new Date(mon); fri.setDate(mon.getDate() + 4);
  const fmt = d => d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
  document.getElementById('week-chip').textContent = `Week: ${fmt(mon)} – ${fmt(fri)}, ${fri.getFullYear()}`;
}

// ── Team toggle ───────────────────────────────────────────────────────────────
function initTeamToggle() {
  document.getElementById('team-toggle').addEventListener('click', e => {
    const btn = e.target.closest('[data-team]');
    if (!btn) return;
    setActiveTeam(btn.dataset.team);
    document.querySelectorAll('.tt-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    // Re-render current view
    const hash = window.location.hash.slice(1) || 'dashboard';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });

  // Restore saved team
  const { activeTeam } = getState();
  document.querySelectorAll('.tt-btn').forEach(b => b.classList.remove('active'));
  document.getElementById('tt-' + activeTeam)?.classList.add('active') ||
  document.getElementById('tt-all')?.classList.add('active');
}

// ── User selector ─────────────────────────────────────────────────────────────
async function initUserSelector() {
  const staff = await getStaff();
  if (!staff) return;
  setStaff(staff);

  const sel = document.getElementById('user-select');
  sel.innerHTML = `<option value="">— Who am I? —</option>` +
    staff.map(s => `<option value="${s.id}">${s.name} (${s.team})</option>`).join('');

  const { currentUserId } = getState();
  if (currentUserId) sel.value = currentUserId;

  sel.addEventListener('change', () => setCurrentUser(sel.value));
}

// ── View registry ─────────────────────────────────────────────────────────────
const VIEW_RENDERERS = {
  dashboard:  renderDashboard,
  board:      renderBoard,
  tickets:    renderTickets,
  overdue:    renderOverdue,
  sprints:    renderSprints,
  benchmarks: renderBenchmarks,
  new:        renderNewTicket,
  settings:   renderSettings,
};

// ── Init ──────────────────────────────────────────────────────────────────────
async function init() {
  loadPreferences();
  buildSidebar();
  updateWeekChip();
  initTeamToggle();
  await initUserSelector();

  onBefore(view => {
    setActiveNav(view);
    refreshBadges();
  });

  for (const [view, renderer] of Object.entries(VIEW_RENDERERS)) {
    registerRoute(view, () => {
      const container = document.getElementById('view-root');
      renderer(container);
    });
  }

  initRouter();
}

init();
