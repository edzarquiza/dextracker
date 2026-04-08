import { getTickets, getTicket, updateTicket, deleteTicket, createTimeLog, deleteTimeLog, getStaff, getSprints } from '../api.js';
import { getState, startTimer, stopTimer, getTimerSecs, isTimerRunning, fmtTimer } from '../state.js';
import { esc, fmtTime, fmtDate, today, statusBadge, typeBadge, labelBadge, priorityDot, avatar, toast, openDetailPanel, closeDetailPanel, progressBar, accentCol, isOverdue, loadingHTML, emptyState, confirmDialog } from '../components.js';
import { refreshBadges } from '../main.js';

const WEB_LABELS   = ['WDD-DexIQ', 'WDD-Energin', 'WDD-DexterousGroup', 'WDD-MARKETING'];
const TICKET_TYPES = ['Bug', 'Feature', 'Task', 'Improvement'];
const PRIORITIES   = ['Low', 'Medium', 'High', 'Critical'];
const STATUSES     = ['To Do', 'In Progress', 'Done'];

let filters = { assignee_id: '', type: '', status: '', q: '' };
let sortState = { col: 'created_at', order: 'desc' };
let searchTimeout = null;
let viewContainer = null;
let lastViewMode  = 'all'; // 'all' | 'overdue'

// ── Public renderers ──────────────────────────────────────────────────────────
export async function renderTickets(container) {
  lastViewMode = 'all';
  viewContainer = container;
  await _renderTable(container);
}

export async function renderOverdue(container) {
  lastViewMode = 'overdue';
  viewContainer = container;
  filters.status = 'Overdue';
  await _renderTable(container);
}

// ── Table ─────────────────────────────────────────────────────────────────────
async function _renderTable(container) {
  container.innerHTML = loadingHTML();
  const { activeTeam } = getState();

  const params = { sort: sortState.col, order: sortState.order };
  if (activeTeam !== 'all') params.team = activeTeam;
  if (filters.assignee_id) params.assignee_id = filters.assignee_id;
  if (filters.type)        params.type   = filters.type;  // note: server does not filter by type in SQL — we filter client-side
  if (filters.q)           params.q      = filters.q;

  const [tickets, staff] = await Promise.all([getTickets(params), getStaff()]);
  if (!tickets || !staff) return;

  let list = [...tickets];

  // Client-side filters
  if (filters.type) list = list.filter(t => t.type === filters.type);
  if (filters.status) {
    if (filters.status === 'Overdue') {
      const todayStr = today();
      list = list.filter(t => t.status !== 'Done' && t.due_date && t.due_date < todayStr);
    } else {
      list = list.filter(t => t.status === filters.status);
    }
  }

  const teamStaff = activeTeam === 'all' ? staff : staff.filter(s => s.team === activeTeam);

  const th = (label, col) => {
    const isSorted = sortState.col === col;
    const icon = isSorted ? (sortState.order === 'asc' ? '↑' : '↓') : '↕';
    return `<th class="${isSorted ? 'sorted' : ''}" data-sort="${col}">${label} <i class="sort-icon">${icon}</i></th>`;
  };

  container.innerHTML = `
  <div class="card">
    <div class="filter-bar">
      <div class="search-wrap">
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="6.5" cy="6.5" r="4.5"/><line x1="10" y1="10" x2="14" y2="14"/></svg>
        <input class="search-input" id="t-search" placeholder="Search tickets…" value="${esc(filters.q)}">
      </div>
      <select id="f-assignee">
        <option value="">All staff</option>
        ${teamStaff.map(s => `<option value="${s.id}" ${filters.assignee_id == s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
      </select>
      <select id="f-type">
        <option value="">All types</option>
        ${TICKET_TYPES.map(t => `<option value="${t}" ${filters.type === t ? 'selected' : ''}>${t}</option>`).join('')}
      </select>
      <select id="f-status">
        <option value="">All statuses</option>
        ${[...STATUSES, 'Overdue'].map(s => `<option value="${s}" ${filters.status === s ? 'selected' : ''}>${s}</option>`).join('')}
      </select>
      ${(filters.assignee_id || filters.type || filters.status || filters.q)
        ? '<button class="btn btn-sm" id="clear-filters">Clear</button>' : ''}
      <span style="margin-left:auto;font-size:12px;color:var(--text-3)">${list.length} ticket${list.length !== 1 ? 's' : ''}</span>
    </div>
    ${list.length === 0
      ? emptyState('No tickets match', 'Try different filters')
      : `<div style="overflow-x:auto"><table class="tbl"><thead><tr>
          ${th('ID', 'ref')} ${th('Title', 'title')}
          <th>Type</th>
          ${th('Assignee', 'assignee_name')} ${th('Priority', 'priority')}
          <th>Status</th>
          ${th('Due', 'due_date')} ${th('Est.', 'estimate_mins')} <th>Logged</th>
          <th>Timer</th>
        </tr></thead><tbody>
        ${list.map(t => {
          const spent = t.total_mins ?? 0;
          const pct   = t.estimate_mins ? Math.round(spent / t.estimate_mins * 100) : 0;
          const running = isTimerRunning(t.id);
          const secs    = getTimerSecs(t.id);
          return `<tr data-id="${t.id}" class="ticket-row">
            <td class="tid">${esc(t.ref)}</td>
            <td>
              <div style="font-size:13px;font-weight:500;max-width:200px">${esc(t.title)}</div>
              ${t.label ? `<div style="margin-top:2px">${labelBadge(t.label)}</div>` : ''}
              ${t.estimate_mins ? `<div style="margin-top:4px">${progressBar(pct)}</div>` : ''}
            </td>
            <td>${typeBadge(t.type)}</td>
            <td style="color:var(--text-2)">${esc(t.assignee_name ?? '—')}</td>
            <td>${priorityDot(t.priority)} <span style="font-size:12px;color:var(--text-2)">${esc(t.priority)}</span></td>
            <td>${statusBadge(t)}</td>
            <td style="font-family:'DM Mono',monospace;font-size:11.5px;color:${isOverdue(t) ? 'var(--danger)' : 'var(--text-2)'};white-space:nowrap">${fmtDate(t.due_date)}</td>
            <td style="font-family:'DM Mono',monospace;font-size:12px;color:var(--text-2)">${fmtTime(t.estimate_mins)}</td>
            <td style="font-family:'DM Mono',monospace;font-size:12px">${fmtTime(spent)}</td>
            <td onclick="event.stopPropagation()">
              <div style="display:flex;align-items:center;gap:5px">
                <span class="timer-display${running ? ' running' : ''}" id="timer-${t.id}">${fmtTimer(secs)}</span>
                ${t.status !== 'Done' ? `<button class="btn btn-icon btn-sm ${running ? 'btn-danger' : 'btn-success'} timer-btn" data-id="${t.id}" data-action="${running ? 'stop' : 'start'}" title="${running ? 'Stop timer' : 'Start timer'}">
                  <svg viewBox="0 0 12 12" fill="currentColor" width="10" height="10">${running
                    ? '<rect x="2" y="2" width="3" height="8"/><rect x="7" y="2" width="3" height="8"/>'
                    : '<polygon points="3,1 11,6 3,11"/>'
                  }</svg>
                </button>` : ''}
              </div>
            </td>
          </tr>`;
        }).join('')}
        </tbody></table></div>`
    }
  </div>`;

  attachTableEvents(container, list);
}

function attachTableEvents(container, tickets) {
  // Sort headers
  container.querySelectorAll('th[data-sort]').forEach(th => {
    th.addEventListener('click', () => {
      const col = th.dataset.sort;
      sortState.order = sortState.col === col && sortState.order === 'asc' ? 'desc' : 'asc';
      sortState.col = col;
      _renderTable(container);
    });
  });

  // Search (debounced)
  const searchEl = container.querySelector('#t-search');
  if (searchEl) {
    searchEl.addEventListener('input', e => {
      clearTimeout(searchTimeout);
      searchTimeout = setTimeout(() => { filters.q = e.target.value; _renderTable(container); }, 220);
    });
  }

  // Filter dropdowns
  container.querySelector('#f-assignee')?.addEventListener('change', e => { filters.assignee_id = e.target.value; _renderTable(container); });
  container.querySelector('#f-type')?.addEventListener('change', e => { filters.type = e.target.value; _renderTable(container); });
  container.querySelector('#f-status')?.addEventListener('change', e => { filters.status = e.target.value; _renderTable(container); });
  container.querySelector('#clear-filters')?.addEventListener('click', () => {
    filters = { assignee_id: '', type: '', status: '', q: '' };
    _renderTable(container);
  });

  // Timer buttons
  container.addEventListener('click', async e => {
    const btn = e.target.closest('.timer-btn');
    if (!btn) return;
    const id = Number(btn.dataset.id);
    const action = btn.dataset.action;

    if (action === 'start') {
      startTimer(id, secs => {
        const el = document.getElementById('timer-' + id);
        if (el) { el.textContent = fmtTimer(secs); el.className = 'timer-display running'; }
      });
      toast(`Timer started · ${tickets.find(t => t.id === id)?.ref}`);
      btn.dataset.action = 'stop';
      btn.className = 'btn btn-icon btn-sm btn-danger timer-btn';
      btn.innerHTML = `<svg viewBox="0 0 12 12" fill="currentColor" width="10" height="10"><rect x="2" y="2" width="3" height="8"/><rect x="7" y="2" width="3" height="8"/></svg>`;
    } else {
      const mins = stopTimer(id);
      if (mins > 0) {
        const t = tickets.find(t => t.id === id);
        const { currentUserId } = getState();
        await createTimeLog({ ticket_id: id, staff_id: currentUserId || null, date: today(), mins });
        toast(`Logged ${fmtTime(mins)} to ${t?.ref}`, 'success');
        _renderTable(container);
      } else {
        toast('Under 1 min — not logged');
        _renderTable(container);
      }
    }
  });

  // Row click → detail
  container.querySelectorAll('.ticket-row').forEach(row => {
    row.addEventListener('click', () => openDetail(row.dataset.id, container, () => _renderTable(container)));
  });
}

// ── Detail panel ──────────────────────────────────────────────────────────────
export async function openDetail(ticketId, parentContainer, onUpdate) {
  const [t, staff, sprints] = await Promise.all([
    getTicket(ticketId),
    getStaff(),
    getSprints(),
  ]);
  if (!t) return;

  const spent = t.total_mins ?? 0;
  const pct   = t.estimate_mins ? Math.round(spent / t.estimate_mins * 100) : null;
  const types = TICKET_TYPES;

  const panelHTML = `
  <div class="detail-header">
    <div style="flex:1;min-width:0">
      <div style="display:flex;align-items:center;gap:6px;margin-bottom:6px;flex-wrap:wrap">
        <span class="tid" style="font-size:12px">${esc(t.ref)}</span>
        ${statusBadge(t)} ${typeBadge(t.type)}
        ${t.label ? labelBadge(t.label) : ''}
      </div>
      <div style="font-size:15px;font-weight:600;line-height:1.35">${esc(t.title)}</div>
    </div>
    <button class="btn btn-icon btn-sm" id="close-detail">
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" width="14" height="14"><line x1="3" y1="3" x2="13" y2="13"/><line x1="13" y1="3" x2="3" y2="13"/></svg>
    </button>
  </div>
  <div class="tab-nav">
    <button class="tab-btn active" data-tab="info">Info</button>
    <button class="tab-btn" data-tab="time">Time Logs</button>
    <button class="tab-btn" data-tab="edit">Edit</button>
  </div>

  <!-- INFO TAB -->
  <div id="dtab-info" class="detail-body">
    <div style="margin-bottom:16px">
      <div class="ds-label">Details</div>
      <table style="width:100%;font-size:13px;border-collapse:collapse">
        ${[
          ['Assignee', t.assignee_name ?? '—'],
          ['Team', t.team],
          ['Priority', t.priority],
          ['Sprint', t.sprint_name ?? 'No sprint'],
          ['Due date', fmtDate(t.due_date)],
          ['Created', fmtDate(t.created_at?.split('T')[0])],
          ['Estimate', fmtTime(t.estimate_mins)],
        ].map(([k, v]) => `
          <tr><td style="color:var(--text-3);padding:6px 0;border-bottom:1px solid var(--border);width:110px">${k}</td>
          <td style="padding:6px 0;border-bottom:1px solid var(--border);font-weight:500">${esc(String(v))}</td></tr>`
        ).join('')}
      </table>
    </div>
    ${pct !== null ? `<div style="margin-bottom:16px">
      <div class="ds-label">Time progress</div>
      <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--text-2);margin-bottom:5px">
        <span>${fmtTime(spent)} logged</span><span>${pct}% of estimate</span>
      </div>
      ${progressBar(pct)}
    </div>` : ''}
    ${t.description ? `<div style="margin-bottom:16px"><div class="ds-label">Description</div>
      <p style="font-size:13px;color:var(--text-2);line-height:1.6">${esc(t.description)}</p></div>` : ''}
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      ${t.status !== 'Done' ? `<button class="btn btn-success btn-sm" id="btn-mark-done">Mark done</button>` : `<button class="btn btn-sm" id="btn-reopen">Reopen</button>`}
      <button class="btn btn-sm" id="btn-log-time">+ Log time</button>
      <button class="btn btn-sm btn-danger" id="btn-delete">Delete</button>
    </div>
  </div>

  <!-- TIME LOGS TAB -->
  <div id="dtab-time" class="detail-body" style="display:none">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
      <div class="ds-label" style="margin:0">Time entries</div>
      <button class="btn btn-sm" id="btn-add-log">+ Add</button>
    </div>
    <div id="log-list">${renderLogList(t)}</div>
    <div style="margin-top:12px;padding-top:12px;border-top:1px solid var(--border);display:flex;justify-content:space-between;font-size:13px">
      <span style="color:var(--text-2)">Total logged</span>
      <span style="font-weight:600;font-family:'DM Mono',monospace">${fmtTime(spent)}</span>
    </div>
  </div>

  <!-- EDIT TAB -->
  <div id="dtab-edit" class="detail-body" style="display:none">
    <div style="display:flex;flex-direction:column;gap:14px">
      <div class="form-group"><label class="form-label">Title</label>
        <input class="form-control" id="e-title" value="${esc(t.title)}"></div>
      <div class="form-group"><label class="form-label">Description</label>
        <textarea class="form-control" id="e-desc">${esc(t.description)}</textarea></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
        <div class="form-group"><label class="form-label">Status</label>
          <select class="form-control" id="e-status">${STATUSES.map(s => `<option ${t.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
        <div class="form-group"><label class="form-label">Priority</label>
          <select class="form-control" id="e-priority">${PRIORITIES.map(p => `<option ${t.priority === p ? 'selected' : ''}>${p}</option>`).join('')}</select></div>
        <div class="form-group"><label class="form-label">Assignee</label>
          <select class="form-control" id="e-assignee">
            <option value="">Unassigned</option>
            ${staff.map(s => `<option value="${s.id}" ${t.assignee_id == s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
          </select></div>
        <div class="form-group"><label class="form-label">Type</label>
          <select class="form-control" id="e-type">${types.map(ty => `<option ${t.type === ty ? 'selected' : ''}>${ty}</option>`).join('')}</select></div>
        <div class="form-group"><label class="form-label">Due date</label>
          <input type="date" class="form-control" id="e-due" value="${t.due_date}"></div>
        <div class="form-group"><label class="form-label">Estimate (mins)</label>
          <input type="number" class="form-control" id="e-est" value="${t.estimate_mins}" min="0"></div>
        <div class="form-group"><label class="form-label">Sprint</label>
          <select class="form-control" id="e-sprint">
            <option value="">No sprint</option>
            ${sprints.filter(s => s.team === t.team).map(s => `<option value="${s.id}" ${t.sprint_id == s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
          </select></div>
        ${t.team === 'Web' ? `<div class="form-group"><label class="form-label">Label</label>
          <select class="form-control" id="e-label">
            <option value="">None</option>
            ${WEB_LABELS.map(l => `<option value="${l}" ${t.label === l ? 'selected' : ''}>${l}</option>`).join('')}
          </select></div>` : '<div></div>'}
      </div>
      <button class="btn btn-primary" id="btn-save-edit">Save changes</button>
    </div>
  </div>`;

  const ov = openDetailPanel(panelHTML);

  // Tab switching
  ov.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      ov.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      ['info', 'time', 'edit'].forEach(tab => {
        const el = document.getElementById('dtab-' + tab);
        if (el) el.style.display = tab === btn.dataset.tab ? '' : 'none';
      });
    });
  });

  document.getElementById('close-detail')?.addEventListener('click', closeDetailPanel);

  // Mark done
  document.getElementById('btn-mark-done')?.addEventListener('click', async () => {
    await updateTicket(t.id, { status: 'Done' });
    toast(`${t.ref} marked done`, 'success');
    closeDetailPanel();
    refreshBadges();
    if (onUpdate) onUpdate();
  });

  // Reopen
  document.getElementById('btn-reopen')?.addEventListener('click', async () => {
    await updateTicket(t.id, { status: 'To Do' });
    toast(`${t.ref} reopened`);
    closeDetailPanel();
    if (onUpdate) onUpdate();
  });

  // Log time
  document.getElementById('btn-log-time')?.addEventListener('click', () => promptLogTime(t, ov, onUpdate, parentContainer));
  document.getElementById('btn-add-log')?.addEventListener('click', () => promptLogTime(t, ov, onUpdate, parentContainer));

  // Delete
  document.getElementById('btn-delete')?.addEventListener('click', async () => {
    if (!confirmDialog(`Delete ${t.ref}? This cannot be undone.`)) return;
    await deleteTicket(t.id);
    toast(`${t.ref} deleted`);
    closeDetailPanel();
    refreshBadges();
    if (onUpdate) onUpdate();
  });

  // Log item remove buttons (delegated)
  ov.addEventListener('click', async e => {
    const rm = e.target.closest('.remove-log');
    if (!rm) return;
    await deleteTimeLog(rm.dataset.id);
    toast('Log entry removed');
    const updated = await getTicket(t.id);
    if (updated) {
      const ll = document.getElementById('log-list');
      if (ll) ll.innerHTML = renderLogList(updated);
    }
    if (onUpdate) onUpdate();
    else if (parentContainer) _renderTable(parentContainer);
  });

  // Save edit
  document.getElementById('btn-save-edit')?.addEventListener('click', async () => {
    const body = {
      title:        document.getElementById('e-title').value.trim(),
      description:  document.getElementById('e-desc').value.trim(),
      status:       document.getElementById('e-status').value,
      priority:     document.getElementById('e-priority').value,
      assignee_id:  document.getElementById('e-assignee').value || null,
      type:         document.getElementById('e-type').value,
      due_date:     document.getElementById('e-due').value,
      estimate_mins:Number(document.getElementById('e-est').value) || 0,
      sprint_id:    document.getElementById('e-sprint')?.value || null,
      label:        document.getElementById('e-label')?.value || '',
    };
    if (!body.title) { toast('Title is required', 'error'); return; }
    const updated = await updateTicket(t.id, body);
    if (updated) {
      toast(`${t.ref} updated`, 'success');
      closeDetailPanel();
      refreshBadges();
      if (onUpdate) onUpdate();
      else if (parentContainer) _renderTable(parentContainer);
    }
  });
}

function renderLogList(t) {
  if (!t.logs?.length) return `<div style="padding:12px 0;color:var(--text-3);font-size:13px">No time logged yet.</div>`;
  return t.logs.map(l => `
    <div class="log-item">
      <span style="font-family:'DM Mono',monospace;font-size:11px;color:var(--text-3)">${fmtDate(l.date)}</span>
      <span style="font-size:12px;color:var(--text-2)">${esc(l.staff_name ?? '—')}</span>
      <span style="font-weight:500">${fmtTime(l.mins)}</span>
      ${l.note ? `<span style="font-size:11px;color:var(--text-3);max-width:120px;overflow:hidden;text-overflow:ellipsis">${esc(l.note)}</span>` : '<span></span>'}
      <button class="btn btn-sm btn-danger remove-log" data-id="${l.id}" style="padding:2px 8px;font-size:11px">Remove</button>
    </div>`).join('');
}

async function promptLogTime(t, ov, onUpdate, parentContainer) {
  const minsStr = prompt('Minutes to log:');
  if (minsStr === null) return;
  const mins = parseInt(minsStr);
  if (isNaN(mins) || mins <= 0) { toast('Enter a valid number of minutes', 'error'); return; }
  const { currentUserId } = getState();
  await createTimeLog({ ticket_id: t.id, staff_id: currentUserId || null, date: today(), mins });
  toast(`Logged ${fmtTime(mins)} to ${t.ref}`, 'success');

  const updated = await getTicket(t.id);
  if (updated) {
    const ll = document.getElementById('log-list');
    if (ll) ll.innerHTML = renderLogList(updated);
  }
  if (onUpdate) onUpdate();
  else if (parentContainer) _renderTable(parentContainer);
}
