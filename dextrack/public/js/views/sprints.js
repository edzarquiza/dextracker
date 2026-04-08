import { getSprints, createSprint, updateSprint, completeSprint, deleteSprint, patchTicketSprint, getTickets } from '../api.js';
import { getState } from '../state.js';
import { esc, fmtDate, today, toast, openModal, closeModal, sprintStatusBadge, statusBadge, loadingHTML, emptyState, confirmDialog } from '../components.js';

export async function renderSprints(container) {
  container.innerHTML = loadingHTML();
  const { activeTeam } = getState();
  const params = {};
  if (activeTeam !== 'all') params.team = activeTeam;

  const sprints = await getSprints(params);
  if (!sprints) return;

  const active    = sprints.filter(s => s.status === 'active');
  const planned   = sprints.filter(s => s.status === 'planned');
  const completed = sprints.filter(s => s.status === 'completed');

  container.innerHTML = `
  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:18px">
    <div>
      <h2 style="font-size:15px;font-weight:600">Sprints</h2>
      <p style="font-size:12px;color:var(--text-3);margin-top:2px">${sprints.length} sprint${sprints.length !== 1 ? 's' : ''} total</p>
    </div>
    <button class="btn btn-primary btn-sm" id="btn-new-sprint">+ New Sprint</button>
  </div>

  ${active.length ? `<div style="margin-bottom:20px">
    <div style="font-size:11px;font-weight:500;color:var(--text-3);text-transform:uppercase;letter-spacing:.8px;margin-bottom:10px">Active</div>
    <div class="sprint-grid">${active.map(s => sprintCard(s, true)).join('')}</div>
  </div>` : ''}

  ${planned.length ? `<div style="margin-bottom:20px">
    <div style="font-size:11px;font-weight:500;color:var(--text-3);text-transform:uppercase;letter-spacing:.8px;margin-bottom:10px">Planned</div>
    <div class="sprint-grid">${planned.map(s => sprintCard(s, false)).join('')}</div>
  </div>` : ''}

  ${completed.length ? `<div style="margin-bottom:20px">
    <div style="font-size:11px;font-weight:500;color:var(--text-3);text-transform:uppercase;letter-spacing:.8px;margin-bottom:10px">Completed</div>
    <div class="sprint-grid">${completed.map(s => sprintCard(s, false)).join('')}</div>
  </div>` : ''}

  ${sprints.length === 0 ? emptyState('No sprints yet', 'Create a sprint to start organizing tickets') : ''}`;

  // New sprint button
  document.getElementById('btn-new-sprint')?.addEventListener('click', () => showSprintModal(null, container));

  // Sprint action buttons (delegated)
  container.addEventListener('click', async e => {
    const btn = e.target.closest('[data-sprint-action]');
    if (!btn) return;
    const id = btn.dataset.sprintId;
    const action = btn.dataset.sprintAction;

    if (action === 'edit') {
      const sprint = sprints.find(s => s.id == id);
      if (sprint) showSprintModal(sprint, container);
    }
    if (action === 'start') {
      await updateSprint(id, { status: 'active' });
      toast('Sprint started', 'success');
      renderSprints(container);
    }
    if (action === 'complete') {
      const sprint = sprints.find(s => s.id == id);
      const incomplete = (sprint?.ticket_counts?.['To Do'] ?? 0) + (sprint?.ticket_counts?.['In Progress'] ?? 0);
      const msg = incomplete > 0
        ? `Complete sprint? ${incomplete} unfinished ticket${incomplete !== 1 ? 's' : ''} will return to the backlog.`
        : 'Complete this sprint?';
      if (!confirmDialog(msg)) return;
      const result = await completeSprint(id);
      if (result) {
        toast(`Sprint completed. ${result.incomplete_returned} tickets returned to backlog.`, 'success');
        renderSprints(container);
      }
    }
    if (action === 'delete') {
      if (!confirmDialog('Delete this sprint? Tickets will be unassigned.')) return;
      await deleteSprint(id);
      toast('Sprint deleted');
      renderSprints(container);
    }
    if (action === 'board') {
      showSprintBoard(sprints.find(s => s.id == id), container);
    }
  });
}

function sprintCard(s, isActive) {
  const total = s.total_tickets ?? 0;
  const done  = s.ticket_counts?.['Done'] ?? 0;
  const pct   = total ? Math.round(done / total * 100) : 0;
  const todo  = s.ticket_counts?.['To Do'] ?? 0;
  const inProg= s.ticket_counts?.['In Progress'] ?? 0;

  return `<div class="sprint-card${isActive ? ' active-sprint' : ''}">
    <div class="sprint-header">
      <div>
        <div class="sprint-name">${esc(s.name)}</div>
        <div class="sprint-dates">
          ${s.start_date ? `${fmtDate(s.start_date)} – ${fmtDate(s.end_date)}` : 'No dates set'}
        </div>
      </div>
      ${sprintStatusBadge(s.status)}
    </div>
    ${s.goal ? `<p style="font-size:12px;color:var(--text-2);margin-bottom:10px;line-height:1.5">${esc(s.goal)}</p>` : ''}
    <div class="sprint-progress"><div class="sprint-progress-fill" style="width:${pct}%"></div></div>
    <div style="display:flex;justify-content:space-between;font-size:11.5px;color:var(--text-3);margin-bottom:12px">
      <span>${done}/${total} done · ${pct}%</span>
      <span>${todo} todo · ${inProg} in progress</span>
    </div>
    <div style="display:flex;gap:6px;flex-wrap:wrap">
      <button class="btn btn-sm" data-sprint-action="board" data-sprint-id="${s.id}">View Board</button>
      ${s.status === 'planned' ? `<button class="btn btn-sm btn-success" data-sprint-action="start" data-sprint-id="${s.id}">Start</button>` : ''}
      ${s.status === 'active' ? `<button class="btn btn-sm btn-warning" data-sprint-action="complete" data-sprint-id="${s.id}">Complete</button>` : ''}
      ${s.status !== 'completed' ? `<button class="btn btn-sm" data-sprint-action="edit" data-sprint-id="${s.id}">Edit</button>` : ''}
      ${s.status !== 'active' ? `<button class="btn btn-sm btn-danger" data-sprint-action="delete" data-sprint-id="${s.id}">Delete</button>` : ''}
    </div>
  </div>`;
}

// ── Sprint board modal ────────────────────────────────────────────────────────
async function showSprintBoard(sprint, container) {
  if (!sprint) return;
  const tickets = await getTickets({ sprint_id: sprint.id });
  if (!tickets) return;

  const byStatus = { 'To Do': [], 'In Progress': [], 'Done': [] };
  for (const t of tickets) { (byStatus[t.status] = byStatus[t.status] ?? []).push(t); }

  const colHtml = (status, list) => `
    <div>
      <div style="font-size:12px;font-weight:600;color:var(--text-2);margin-bottom:8px;padding-bottom:6px;border-bottom:2px solid ${
        status === 'Done' ? 'var(--success)' : status === 'In Progress' ? 'var(--blue)' : 'var(--border-2)'
      }">${status} <span style="font-weight:400;color:var(--text-3)">(${list.length})</span></div>
      ${list.map(t => `
        <div style="background:var(--surface);border:1px solid var(--border);border-radius:var(--r);padding:10px 12px;margin-bottom:6px">
          <div style="font-family:'DM Mono',monospace;font-size:10px;color:var(--text-3);margin-bottom:3px">${esc(t.ref)}</div>
          <div style="font-size:12.5px;font-weight:500">${esc(t.title)}</div>
          <div style="margin-top:6px;display:flex;gap:6px;align-items:center">
            <span style="font-size:11px;color:var(--text-3)">${esc(t.assignee_name ?? '—')}</span>
            ${statusBadge(t)}
          </div>
        </div>`).join('')}
    </div>`;

  openModal(`
    <div class="modal" style="width:800px">
      <div class="modal-header">
        <div>
          <span class="modal-title">${esc(sprint.name)}</span>
          <span style="margin-left:10px">${sprintStatusBadge(sprint.status)}</span>
        </div>
        <button class="btn btn-icon btn-sm" id="close-modal">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" width="13" height="13"><line x1="3" y1="3" x2="13" y2="13"/><line x1="13" y1="3" x2="3" y2="13"/></svg>
        </button>
      </div>
      <div class="modal-body">
        ${sprint.goal ? `<p style="font-size:13px;color:var(--text-2);margin-bottom:16px">${esc(sprint.goal)}</p>` : ''}
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px">
          ${colHtml('To Do',       byStatus['To Do'] ?? [])}
          ${colHtml('In Progress', byStatus['In Progress'] ?? [])}
          ${colHtml('Done',        byStatus['Done'] ?? [])}
        </div>
        ${tickets.length === 0 ? '<p style="color:var(--text-3);text-align:center;font-size:13px;padding:24px 0">No tickets in this sprint yet.</p>' : ''}
      </div>
    </div>`);

  document.getElementById('close-modal')?.addEventListener('click', closeModal);
}

// ── Sprint create/edit modal ──────────────────────────────────────────────────
function showSprintModal(sprint, container) {
  const isEdit = !!sprint;
  openModal(`
    <div class="modal">
      <div class="modal-header">
        <span class="modal-title">${isEdit ? 'Edit Sprint' : 'New Sprint'}</span>
        <button class="btn btn-icon btn-sm" id="close-sprint-modal">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" width="13" height="13"><line x1="3" y1="3" x2="13" y2="13"/><line x1="13" y1="3" x2="3" y2="13"/></svg>
        </button>
      </div>
      <div class="modal-body" style="display:flex;flex-direction:column;gap:14px">
        <div class="form-group">
          <label class="form-label">Sprint name *</label>
          <input class="form-control" id="s-name" value="${esc(sprint?.name ?? '')}" placeholder="e.g. Sprint 2 – May 2026">
        </div>
        <div class="form-group">
          <label class="form-label">Team</label>
          <select class="form-control" id="s-team">
            <option value="IT"  ${sprint?.team === 'IT'  ? 'selected' : ''}>IT Support</option>
            <option value="Web" ${sprint?.team === 'Web' ? 'selected' : ''}>Web Dev</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Goal</label>
          <textarea class="form-control" id="s-goal" placeholder="What is the sprint trying to achieve?">${esc(sprint?.goal ?? '')}</textarea>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
          <div class="form-group">
            <label class="form-label">Start date</label>
            <input type="date" class="form-control" id="s-start" value="${sprint?.start_date ?? today()}">
          </div>
          <div class="form-group">
            <label class="form-label">End date</label>
            <input type="date" class="form-control" id="s-end" value="${sprint?.end_date ?? ''}">
          </div>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn" id="close-sprint-modal-2">Cancel</button>
        <button class="btn btn-primary" id="save-sprint">${isEdit ? 'Save changes' : 'Create sprint'}</button>
      </div>
    </div>`);

  document.getElementById('close-sprint-modal')?.addEventListener('click', closeModal);
  document.getElementById('close-sprint-modal-2')?.addEventListener('click', closeModal);
  document.getElementById('s-name')?.focus();

  document.getElementById('save-sprint')?.addEventListener('click', async () => {
    const body = {
      name:       document.getElementById('s-name').value.trim(),
      team:       document.getElementById('s-team').value,
      goal:       document.getElementById('s-goal').value.trim(),
      start_date: document.getElementById('s-start').value,
      end_date:   document.getElementById('s-end').value,
    };
    if (!body.name) { toast('Sprint name is required', 'error'); return; }

    const result = isEdit ? await updateSprint(sprint.id, body) : await createSprint(body);
    if (result) {
      toast(isEdit ? 'Sprint updated' : 'Sprint created', 'success');
      closeModal();
      renderSprints(container);
    }
  });
}
