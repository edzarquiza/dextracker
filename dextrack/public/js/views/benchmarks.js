import { getBenchmarkStats } from '../api.js';
import { getState } from '../state.js';
import { fmtTime, today, loadingHTML, esc } from '../components.js';

let preset = 'this-week';
let customFrom = '';
let customTo   = today();

export async function renderBenchmarks(container) {
  container.innerHTML = loadingHTML();
  const { activeTeam } = getState();

  const range = getRange();
  const params = { from: range.start, to: range.end };
  if (activeTeam !== 'all') params.team = activeTeam;

  const stats = await getBenchmarkStats(params);
  if (!stats) return;

  const presets = [
    { key: 'this-week',  label: 'This week' },
    { key: 'last-week',  label: 'Last week' },
    { key: 'this-month', label: 'This month' },
    { key: 'last-month', label: 'Last month' },
    { key: 'all-time',   label: 'All time' },
    { key: 'custom',     label: 'Custom' },
  ];

  const maxMins    = Math.max(...stats.by_staff.map(s => s.logged_mins), 1);
  const maxTypeAvg = Math.max(...stats.by_type.map(t => t.avg_mins), 1);
  const maxAccPct  = Math.max(...stats.estimation.map(t => t.estimate_mins ? Math.round(t.logged_mins / t.estimate_mins * 100) : 0), 100);

  container.innerHTML = `
  <div class="bench-filter">
    <span style="font-size:12px;font-weight:500;color:var(--text-3)">Period:</span>
    <div class="preset-btns">
      ${presets.map(p => `<button class="preset-btn${preset === p.key ? ' active' : ''}" data-preset="${p.key}">${p.label}</button>`).join('')}
    </div>
    ${preset === 'custom' ? `
      <input type="date" id="b-from" value="${customFrom}">
      <span style="font-size:12px;color:var(--text-3)">to</span>
      <input type="date" id="b-to" value="${customTo}">
    ` : ''}
    <span style="margin-left:auto;font-size:12px;color:var(--text-3)">${range.label}</span>
  </div>

  <div class="bench-grid">
    <!-- On-time completion -->
    <div class="card">
      <div class="card-header"><span class="card-title">On-time completion rate</span></div>
      <div class="card-body">
        ${stats.by_staff.length === 0
          ? '<div style="color:var(--text-3);font-size:13px;padding:8px 0">No data for this period</div>'
          : stats.by_staff.map(s => {
            const onTime = stats.on_time_map[s.id] ?? 0;
            const rate   = s.done > 0 ? Math.round(onTime / s.done * 100) : null;
            const col    = rate === null ? 'var(--surface-2)' : rate >= 80 ? 'var(--success-bg)' : rate >= 50 ? 'var(--warning-bg)' : 'var(--danger-bg)';
            const tc     = rate === null ? 'var(--text-3)' : rate >= 80 ? 'var(--success-text)' : rate >= 50 ? 'var(--warning-text)' : 'var(--danger-text)';
            return `<div class="person-stat">
              <div class="rate-circle" style="background:${col};color:${tc}">${rate === null ? '—' : rate + '%'}</div>
              <div>
                <div style="font-size:13px;font-weight:500">${esc(s.name)}</div>
                <div style="font-size:11.5px;color:var(--text-3);margin-top:1px">${s.done} done · ${s.total} total${s.done ? ` · ${onTime} on time` : ''}</div>
              </div>
            </div>`;
          }).join('')
        }
      </div>
    </div>

    <!-- Time logged per staff -->
    <div class="card">
      <div class="card-header"><span class="card-title">Time logged per staff member</span></div>
      <div class="card-body">
        ${stats.by_staff.length === 0
          ? '<div style="color:var(--text-3);font-size:13px;padding:8px 0">No data</div>'
          : stats.by_staff.map(s => `
          <div class="bar-row">
            <span class="bar-name">${esc(s.name)}</span>
            <div class="bar-track"><div class="bar-fill" style="width:${Math.round(s.logged_mins / maxMins * 100)}%;background:var(--accent)"></div></div>
            <span class="bar-val">${fmtTime(s.logged_mins)}</span>
          </div>`).join('')
        }
      </div>
    </div>

    <!-- Avg time per ticket type -->
    <div class="card">
      <div class="card-header"><span class="card-title">Avg. time per ticket type</span></div>
      <div class="card-body">
        ${stats.by_type.length === 0
          ? '<div style="color:var(--text-3);font-size:13px;padding:8px 0">No completed tickets in range</div>'
          : [...stats.by_type].sort((a, b) => b.avg_mins - a.avg_mins).map(t => `
          <div class="bar-row">
            <span class="bar-name">${esc(t.type)}</span>
            <div class="bar-track"><div class="bar-fill" style="width:${Math.round(t.avg_mins / maxTypeAvg * 100)}%;background:var(--blue)"></div></div>
            <span class="bar-val">${fmtTime(Math.round(t.avg_mins))}</span>
          </div>`).join('')
        }
      </div>
    </div>

    <!-- Estimate accuracy -->
    <div class="card">
      <div class="card-header"><span class="card-title">Estimate accuracy (done tickets)</span></div>
      <div class="card-body">
        ${stats.estimation.length === 0
          ? '<div style="color:var(--text-3);font-size:13px;padding:8px 0">No estimated completed tickets</div>'
          : stats.estimation.map(t => {
            const pct = t.estimate_mins ? Math.round(t.logged_mins / t.estimate_mins * 100) : 0;
            const col = pct <= 100 ? 'var(--success)' : pct <= 125 ? 'var(--warning)' : 'var(--danger)';
            return `<div class="bar-row">
              <span class="bar-name" title="${esc(t.title)}">${esc(t.ref)}</span>
              <div class="bar-track"><div class="bar-fill" style="width:${Math.min(Math.round(pct / maxAccPct * 100), 100)}%;background:${col}"></div></div>
              <span class="bar-val" style="color:${col}">${pct}%</span>
            </div>`;
          }).join('')
        }
        ${stats.estimation.length ? '<div style="margin-top:8px;font-size:11.5px;color:var(--text-3)">100% = on estimate · >100% = took longer</div>' : ''}
      </div>
    </div>
  </div>`;

  // Preset buttons
  container.querySelectorAll('[data-preset]').forEach(btn => {
    btn.addEventListener('click', () => {
      preset = btn.dataset.preset;
      renderBenchmarks(container);
    });
  });

  // Custom date inputs
  container.querySelector('#b-from')?.addEventListener('change', e => { customFrom = e.target.value; renderBenchmarks(container); });
  container.querySelector('#b-to')?.addEventListener('change', e => { customTo = e.target.value; renderBenchmarks(container); });
}

function getRange() {
  if (preset === 'this-week')  return workWeek(0);
  if (preset === 'last-week')  return workWeek(-1);
  if (preset === 'this-month') return monthRange(0);
  if (preset === 'last-month') return monthRange(-1);
  if (preset === 'all-time')   return { start: '', end: '', label: 'All time' };
  // custom
  const fmt = s => s ? new Date(s + 'T00:00:00').toLocaleDateString('en-AU', { day: 'numeric', month: 'short' }) : '?';
  return { start: customFrom, end: customTo, label: `${fmt(customFrom)} – ${fmt(customTo)}` };
}

function workWeek(offset) {
  const d = new Date();
  const day = d.getDay();
  d.setDate(d.getDate() - (day === 0 ? 6 : day - 1) + offset * 7);
  const mon = new Date(d); mon.setHours(0, 0, 0, 0);
  const fri = new Date(mon); fri.setDate(mon.getDate() + 4);
  const fmt = dt => dt.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
  return { start: mon.toISOString().split('T')[0], end: fri.toISOString().split('T')[0], label: `${fmt(mon)} – ${fmt(fri)}, ${fri.getFullYear()}` };
}

function monthRange(offset) {
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  const last  = new Date(now.getFullYear(), now.getMonth() + offset + 1, 0);
  return {
    start: first.toISOString().split('T')[0],
    end:   last.toISOString().split('T')[0],
    label: first.toLocaleDateString('en-AU', { month: 'long', year: 'numeric' })
  };
}
