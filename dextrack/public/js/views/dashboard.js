import { getDashboardStats } from '../api.js';
import { getState } from '../state.js';
import { donutSVG, fmtTime, fmtDate, statusBadge, loadingHTML, esc } from '../components.js';
import { openDetail } from './tickets.js';

export async function renderDashboard(container) {
  container.innerHTML = loadingHTML();
  const { activeTeam } = getState();
  const params = {};
  if (activeTeam !== 'all') params.team = activeTeam;

  const stats = await getDashboardStats(params);
  if (!stats) return;

  const byStatus = {};
  for (const r of stats.by_status) byStatus[r.status] = r.n;
  const todo = byStatus['To Do'] ?? 0;
  const inProg = byStatus['In Progress'] ?? 0;
  const done = byStatus['Done'] ?? 0;
  const total = todo + inProg + done;

  const onTime = stats.by_assignee.reduce((a, s) => a + (s.done || 0), 0);
  const totalDone = stats.by_assignee.reduce((a, s) => a + (s.done || 0), 0);

  const donutSegs = [
    { val: todo,   col: '#A1A1AA', label: 'To Do' },
    { val: inProg, col: '#3B82F6', label: 'In Progress' },
    { val: done,   col: '#22C55E', label: 'Done' },
  ];

  const week = stats.week;
  const weekLabel = (() => {
    const fmt = s => new Date(s + 'T00:00:00').toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
    return `${fmt(week.start)} – ${fmt(week.end)}`;
  })();

  container.innerHTML = `
  <div class="week-banner">
    <div>
      <div class="week-range">${weekLabel}</div>
      <div class="week-sub">Current work week</div>
    </div>
    <div class="week-stats">
      <div class="week-stat">
        <div class="week-stat-val" style="color:var(--success)">${week.closed}</div>
        <div class="week-stat-label">Closed this week</div>
      </div>
      <div class="week-stat">
        <div class="week-stat-val" style="color:var(--blue)">${week.created}</div>
        <div class="week-stat-label">Created this week</div>
      </div>
      <div class="week-stat">
        <div class="week-stat-val" style="color:${stats.overdue > 0 ? 'var(--danger)' : 'var(--success)'}">${stats.overdue}</div>
        <div class="week-stat-label">Overdue</div>
      </div>
    </div>
  </div>

  <div class="metrics-grid">
    <div class="metric-card m-accent">
      <div class="metric-label">Total Tickets</div>
      <div class="metric-value">${total}</div>
      <div class="metric-sub">${todo} open · ${inProg} in progress</div>
    </div>
    <div class="metric-card m-danger">
      <div class="metric-label">Overdue</div>
      <div class="metric-value">${stats.overdue}</div>
      <div class="metric-sub">Need attention now</div>
    </div>
    <div class="metric-card m-blue">
      <div class="metric-label">Completed</div>
      <div class="metric-value">${done}</div>
      <div class="metric-sub">${total ? Math.round(done / total * 100) : 0}% of all tickets</div>
    </div>
    <div class="metric-card m-accent">
      <div class="metric-label">Time Logged</div>
      <div class="metric-value">${fmtTime(stats.total_logged_mins)}</div>
      <div class="metric-sub">across all tickets</div>
    </div>
  </div>

  <div class="dash-grid">
    <div class="card">
      <div class="card-header">
        <span class="card-title">Ticket Status</span>
        <span style="font-size:11px;color:var(--text-3)">Total: ${total}</span>
      </div>
      <div class="card-body">
        <div style="display:flex;gap:14px;align-items:center">
          <div class="dash-chart-wrap" style="flex-shrink:0">
            ${donutSVG(donutSegs, 120)}
            <div class="donut-center">
              <div class="donut-center-val">${total}</div>
              <div class="donut-center-label">tickets</div>
            </div>
          </div>
          <div class="legend-wrap" style="flex:1">
            ${donutSegs.map(s => {
              const pct = total ? Math.round(s.val / total * 100) : 0;
              return `<div class="legend-item">
                <div class="legend-dot" style="background:${s.col}"></div>
                <span class="legend-label">${s.label}</span>
                <span class="legend-val">${s.val}</span>
                <span class="legend-pct">${pct}%</span>
              </div>`;
            }).join('')}
          </div>
        </div>
        <div class="status-cards" style="margin-top:12px">
          <div class="status-card sc-todo"><div class="sc-label">To Do</div><div class="sc-val">${todo}</div></div>
          <div class="status-card sc-prog"><div class="sc-label">In Progress</div><div class="sc-val">${inProg}</div></div>
          <div class="status-card sc-done"><div class="sc-label">Done</div><div class="sc-val">${done}</div></div>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-header"><span class="card-title">Team Workload</span></div>
      <div class="card-body">
        ${stats.by_assignee.length === 0
          ? '<p style="color:var(--text-3);font-size:13px">No data</p>'
          : stats.by_assignee.map(s => `
          <div class="person-stat">
            <div style="width:32px;height:32px;border-radius:50%;background:var(--accent-bg);color:var(--accent-text);display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:600;flex-shrink:0">${esc(s.name.charAt(0))}</div>
            <div style="flex:1;min-width:0">
              <div style="font-size:13px;font-weight:500">${esc(s.name)}</div>
              <div style="font-size:11.5px;color:var(--text-3);margin-top:1px">${s.total} tickets · ${s.done} done · ${s.overdue} overdue</div>
            </div>
            <div style="font-family:'DM Mono',monospace;font-size:12px;font-weight:600;color:${s.overdue > 0 ? 'var(--danger)' : 'var(--text-2)'}">${s.done}/${s.total}</div>
          </div>`).join('')
        }
      </div>
    </div>
  </div>

  <div class="card">
    <div class="card-header">
      <span class="card-title">Recent Tickets</span>
      <a href="#tickets" class="btn btn-sm">View all</a>
    </div>
    <div>
      ${stats.recent.length === 0
        ? '<div style="padding:16px;color:var(--text-3);font-size:13px">No tickets yet</div>'
        : stats.recent.map(t => `
        <div class="recent-row" data-id="${t.id}" style="padding:10px 18px;border-bottom:1px solid var(--border);display:flex;gap:10px;align-items:center;cursor:pointer;transition:background .1s"
          onmouseover="this.style.background='#FAFAF9'" onmouseout="this.style.background=''">
          <span class="tid" style="min-width:60px">${esc(t.ref)}</span>
          <span style="flex:1;font-size:12.5px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(t.title)}</span>
          <span style="font-size:12px;color:var(--text-3)">${esc(t.assignee_name ?? '—')}</span>
          ${statusBadge(t)}
        </div>`).join('')
      }
    </div>
  </div>`;

  // Attach click handlers for recent rows
  container.querySelectorAll('.recent-row').forEach(row => {
    row.addEventListener('click', () => openDetail(row.dataset.id, container, () => renderDashboard(container)));
  });
}
