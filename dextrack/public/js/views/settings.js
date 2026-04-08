import { getStaff, createStaff, updateStaff, deleteStaff } from '../api.js';
import { getTimeLogs } from '../api.js';
import { today, toast, openModal, closeModal, esc, confirmDialog } from '../components.js';
import { setStaff } from '../state.js';

export async function renderSettings(container) {
  const staff = await getStaff();
  if (!staff) return;
  setStaff(staff);

  container.innerHTML = `
  <div style="max-width:600px;display:flex;flex-direction:column;gap:14px">

    <!-- Team Members -->
    <div class="card">
      <div class="card-header">
        <span class="card-title">Team members</span>
        <button class="btn btn-sm btn-primary" id="btn-add-staff">+ Add member</button>
      </div>
      <div class="card-body"><div id="staff-list">${renderStaffList(staff)}</div></div>
    </div>

    <!-- Export -->
    <div class="card">
      <div class="card-header"><span class="card-title">Export data</span></div>
      <div class="card-body" style="display:flex;flex-direction:column;gap:10px">
        <div style="display:flex;align-items:center;justify-content:space-between;padding:10px;border:1px solid var(--border);border-radius:var(--r)">
          <div>
            <div style="font-size:13px;font-weight:500">Export time logs as CSV</div>
            <div style="font-size:12px;color:var(--text-3);margin-top:2px">Download all time log entries for Excel or reporting</div>
          </div>
          <button class="btn btn-sm" id="btn-export-logs">Export</button>
        </div>
      </div>
    </div>

    <!-- About -->
    <div class="card">
      <div class="card-header"><span class="card-title">About DexTrack</span></div>
      <div class="card-body" style="font-size:13px;color:var(--text-2);line-height:1.7">
        <p>Self-contained ticket &amp; time tracking for Dexterous Group. No cloud, no login required.</p>
        <p style="margin-top:8px">Data is stored in a local SQLite database. Export to CSV and upload to SharePoint for shared records.</p>
        <p style="margin-top:8px;font-family:'DM Mono',monospace;font-size:11px;color:var(--text-3)">Version 1.0 · Dexterous Group IT</p>
      </div>
    </div>
  </div>`;

  // Add staff
  document.getElementById('btn-add-staff')?.addEventListener('click', () => showAddStaffModal(container));

  // Export logs
  document.getElementById('btn-export-logs')?.addEventListener('click', async () => {
    const logs = await getTimeLogs();
    if (!logs?.length) { toast('No time logs to export', 'error'); return; }
    const headers = ['Log ID', 'Ticket Ref', 'Ticket Title', 'Staff', 'Date', 'Minutes', 'Note'];
    const rows = logs.map(l => [
      l.id, l.ticket_ref ?? '', `"${(l.ticket_title ?? '').replace(/"/g, '""')}"`,
      l.staff_name ?? '', l.date, l.mins, `"${(l.note ?? '').replace(/"/g, '""')}"`
    ]);
    const csv = [headers, ...rows].map(r => r.join(',')).join('\n');
    const a = document.createElement('a');
    a.href = 'data:text/csv;charset=utf-8,' + encodeURIComponent(csv);
    a.download = `DexTrack_TimeLogs_${today()}.csv`;
    a.click();
    toast(`Exported ${logs.length} log entries`, 'success');
  });

  // Staff list actions (delegated)
  container.addEventListener('click', async e => {
    const btn = e.target.closest('[data-staff-action]');
    if (!btn) return;
    const id = btn.dataset.staffId;
    const action = btn.dataset.staffAction;

    if (action === 'delete') {
      const member = staff.find(s => s.id == id);
      if (!confirmDialog(`Remove ${member?.name} from the team?`)) return;
      await deleteStaff(id);
      toast(`${member?.name} removed`);
      await refreshStaffList(container);
    }
    if (action === 'edit') {
      const member = staff.find(s => s.id == id);
      if (member) showEditStaffModal(member, container);
    }
  });
}

function renderStaffList(staff) {
  if (!staff.length) return `<p style="color:var(--text-3);font-size:13px">No team members yet.</p>`;
  return staff.map(s => `
    <div class="staff-item">
      <div class="staff-avatar">${esc(s.name.charAt(0).toUpperCase())}</div>
      <div style="flex:1;margin-left:8px">
        <div style="font-size:13px;font-weight:500">${esc(s.name)}</div>
        <div style="font-size:11.5px;color:var(--text-3)">${esc(s.role)} · ${esc(s.team)}</div>
      </div>
      <button class="btn btn-sm" data-staff-action="edit" data-staff-id="${s.id}" style="margin-right:6px">Edit</button>
      <button class="btn btn-sm btn-danger" data-staff-action="delete" data-staff-id="${s.id}">Remove</button>
    </div>`).join('');
}

async function refreshStaffList(container) {
  const staff = await getStaff();
  if (!staff) return;
  setStaff(staff);
  const el = container.querySelector('#staff-list');
  if (el) el.innerHTML = renderStaffList(staff);
}

function showAddStaffModal(container) {
  openModal(`
    <div class="modal">
      <div class="modal-header">
        <span class="modal-title">Add team member</span>
        <button class="btn btn-icon btn-sm" id="close-staff-modal">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" width="13" height="13"><line x1="3" y1="3" x2="13" y2="13"/><line x1="13" y1="3" x2="3" y2="13"/></svg>
        </button>
      </div>
      <div class="modal-body" style="display:flex;flex-direction:column;gap:14px">
        <div class="form-group"><label class="form-label">Name *</label>
          <input class="form-control" id="m-name" placeholder="First name"></div>
        <div class="form-group"><label class="form-label">Role</label>
          <input class="form-control" id="m-role" placeholder="e.g. Web Developer"></div>
        <div class="form-group"><label class="form-label">Team</label>
          <select class="form-control" id="m-team">
            <option value="IT">IT Support</option>
            <option value="Web">Web Dev</option>
            <option value="Other">Other</option>
          </select></div>
      </div>
      <div class="modal-footer">
        <button class="btn" id="close-staff-modal-2">Cancel</button>
        <button class="btn btn-primary" id="save-staff">Add member</button>
      </div>
    </div>`);

  document.getElementById('close-staff-modal')?.addEventListener('click', closeModal);
  document.getElementById('close-staff-modal-2')?.addEventListener('click', closeModal);
  document.getElementById('m-name')?.focus();

  document.getElementById('save-staff')?.addEventListener('click', async () => {
    const name = document.getElementById('m-name')?.value?.trim();
    const role = document.getElementById('m-role')?.value?.trim() ?? '';
    const team = document.getElementById('m-team')?.value;
    if (!name) { toast('Name is required', 'error'); return; }
    const result = await createStaff({ name, role, team });
    if (result) {
      toast(`${name} added`, 'success');
      closeModal();
      await refreshStaffList(container);
    }
  });
}

function showEditStaffModal(member, container) {
  openModal(`
    <div class="modal">
      <div class="modal-header">
        <span class="modal-title">Edit ${esc(member.name)}</span>
        <button class="btn btn-icon btn-sm" id="close-edit-staff">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" width="13" height="13"><line x1="3" y1="3" x2="13" y2="13"/><line x1="13" y1="3" x2="3" y2="13"/></svg>
        </button>
      </div>
      <div class="modal-body" style="display:flex;flex-direction:column;gap:14px">
        <div class="form-group"><label class="form-label">Name *</label>
          <input class="form-control" id="em-name" value="${esc(member.name)}"></div>
        <div class="form-group"><label class="form-label">Role</label>
          <input class="form-control" id="em-role" value="${esc(member.role)}"></div>
        <div class="form-group"><label class="form-label">Team</label>
          <select class="form-control" id="em-team">
            <option value="IT"    ${member.team === 'IT'    ? 'selected' : ''}>IT Support</option>
            <option value="Web"   ${member.team === 'Web'   ? 'selected' : ''}>Web Dev</option>
            <option value="Other" ${member.team === 'Other' ? 'selected' : ''}>Other</option>
          </select></div>
      </div>
      <div class="modal-footer">
        <button class="btn" id="close-edit-staff-2">Cancel</button>
        <button class="btn btn-primary" id="update-staff">Save changes</button>
      </div>
    </div>`);

  document.getElementById('close-edit-staff')?.addEventListener('click', closeModal);
  document.getElementById('close-edit-staff-2')?.addEventListener('click', closeModal);

  document.getElementById('update-staff')?.addEventListener('click', async () => {
    const name = document.getElementById('em-name')?.value?.trim();
    const role = document.getElementById('em-role')?.value?.trim() ?? '';
    const team = document.getElementById('em-team')?.value;
    if (!name) { toast('Name is required', 'error'); return; }
    const result = await updateStaff(member.id, { name, role, team });
    if (result) {
      toast(`${name} updated`, 'success');
      closeModal();
      await refreshStaffList(container);
    }
  });
}
