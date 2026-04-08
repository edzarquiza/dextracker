import { createTicket, getStaff, getSprints } from '../api.js';
import { getState } from '../state.js';
import { today, toast, esc } from '../components.js';
import { navigate } from '../router.js';
import { refreshBadges } from '../main.js';

const TYPES_IT  = ['Bug', 'Task', 'Feature', 'Improvement'];
const TYPES_WEB = ['Bug', 'Feature', 'Task', 'Improvement'];
const WEB_LABELS = ['WDD-DexIQ', 'WDD-Energin', 'WDD-DexterousGroup', 'WDD-MARKETING'];
const PRIORITIES = ['Low', 'Medium', 'High', 'Critical'];

export async function renderNewTicket(container) {
  const { activeTeam, currentUserId } = getState();
  const defaultTeam = activeTeam !== 'all' ? activeTeam : 'IT';

  const [staff, sprints] = await Promise.all([getStaff(), getSprints()]);
  if (!staff || !sprints) return;

  function buildForm(team) {
    const types = team === 'Web' ? TYPES_WEB : TYPES_IT;
    const teamSprints = sprints.filter(s => s.team === team && s.status !== 'completed');
    const teamStaff = staff.filter(s => s.team === team);

    return `
    <div class="form-group" style="grid-column:span 2">
      <label class="form-label">Title *</label>
      <input class="form-control" id="n-title" placeholder="Brief description of the issue or task" autofocus>
    </div>
    <div class="form-group" style="grid-column:span 2">
      <label class="form-label">Description</label>
      <textarea class="form-control" id="n-desc" placeholder="More detail…"></textarea>
    </div>
    <div class="form-group">
      <label class="form-label">Type</label>
      <select class="form-control" id="n-type">${types.map(t => `<option>${t}</option>`).join('')}</select>
    </div>
    <div class="form-group">
      <label class="form-label">Priority</label>
      <select class="form-control" id="n-priority">
        ${PRIORITIES.map(p => `<option ${p === 'Medium' ? 'selected' : ''}>${p}</option>`).join('')}
      </select>
    </div>
    <div class="form-group">
      <label class="form-label">Assignee</label>
      <select class="form-control" id="n-assignee">
        <option value="">Unassigned</option>
        ${teamStaff.map(s => `<option value="${s.id}" ${currentUserId == s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
      </select>
    </div>
    <div class="form-group">
      <label class="form-label">Sprint</label>
      <select class="form-control" id="n-sprint">
        <option value="">No sprint / Backlog</option>
        ${teamSprints.map(s => `<option value="${s.id}">${esc(s.name)}${s.status === 'active' ? ' ★' : ''}</option>`).join('')}
      </select>
    </div>
    <div class="form-group">
      <label class="form-label">Due date</label>
      <input type="date" class="form-control" id="n-due" value="${today()}">
    </div>
    <div class="form-group">
      <label class="form-label">Estimate (minutes)</label>
      <input type="number" class="form-control" id="n-est" placeholder="e.g. 120" min="0">
    </div>
    ${team === 'Web' ? `<div class="form-group">
      <label class="form-label">Label</label>
      <select class="form-control" id="n-label">
        <option value="">None</option>
        ${WEB_LABELS.map(l => `<option>${l}</option>`).join('')}
      </select>
    </div>` : ''}`;
  }

  container.innerHTML = `
  <div style="max-width:640px">
    <div class="card">
      <div class="card-header">
        <span class="card-title">Create new ticket</span>
      </div>
      <div class="card-body">
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-bottom:14px">
          <div class="form-group">
            <label class="form-label">Team</label>
            <select class="form-control" id="n-team">
              <option value="IT"  ${defaultTeam === 'IT'  ? 'selected' : ''}>IT Support</option>
              <option value="Web" ${defaultTeam === 'Web' ? 'selected' : ''}>Web Dev</option>
            </select>
          </div>
          <div></div>
          <div id="form-fields" style="display:contents">${buildForm(defaultTeam)}</div>
        </div>
        <div style="display:flex;gap:8px">
          <button class="btn btn-primary" id="btn-create">Create ticket</button>
          <button class="btn" id="btn-cancel">Cancel</button>
        </div>
      </div>
    </div>
  </div>`;

  // Team change → rebuild form fields
  document.getElementById('n-team')?.addEventListener('change', e => {
    document.getElementById('form-fields').innerHTML = buildForm(e.target.value);
  });

  // Cancel
  document.getElementById('btn-cancel')?.addEventListener('click', () => navigate('board'));

  // Submit
  document.getElementById('btn-create')?.addEventListener('click', async () => {
    const team  = document.getElementById('n-team').value;
    const title = document.getElementById('n-title')?.value?.trim();
    if (!title) { toast('Title is required', 'error'); document.getElementById('n-title')?.focus(); return; }

    const body = {
      title,
      description:  document.getElementById('n-desc')?.value?.trim() ?? '',
      team,
      type:         document.getElementById('n-type')?.value,
      priority:     document.getElementById('n-priority')?.value,
      assignee_id:  document.getElementById('n-assignee')?.value || null,
      sprint_id:    document.getElementById('n-sprint')?.value || null,
      due_date:     document.getElementById('n-due')?.value ?? '',
      estimate_mins:Number(document.getElementById('n-est')?.value) || 0,
      label:        document.getElementById('n-label')?.value ?? '',
      status:       'To Do',
    };

    const ticket = await createTicket(body);
    if (ticket) {
      toast(`${ticket.ref} created`, 'success');
      refreshBadges();
      navigate('board');
    }
  });

  // Enter key on title
  container.querySelector('#n-title')?.addEventListener('keydown', e => {
    if (e.key === 'Enter') document.getElementById('btn-create')?.click();
  });
}
