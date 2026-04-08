import { getTickets, patchTicketStatus, createTimeLog } from '../api.js';
import { getState, startTimer, stopTimer, getTimerSecs, isTimerRunning, fmtTimer } from '../state.js';
import { esc, fmtTime, statusBadge, typeBadge, labelBadge, priorityDot, avatar, toast, loadingHTML, isOverdue } from '../components.js';
import { openDetail } from './tickets.js';
import { refreshBadges } from '../main.js';

let dragId = null;
let dragDropped = false;
let boardContainer = null;

export async function renderBoard(container) {
  boardContainer = container;
  container.innerHTML = loadingHTML();
  const { activeTeam } = getState();
  const params = {};
  if (activeTeam !== 'all') params.team = activeTeam;

  const tickets = await getTickets(params);
  if (!tickets) return;

  const todo   = tickets.filter(t => t.status === 'To Do');
  const inProg = tickets.filter(t => t.status === 'In Progress');
  const done   = tickets.filter(t => t.status === 'Done');

  container.innerHTML = `
  <div class="board-wrap">
    <div class="board-col col-todo"   id="col-To Do">
      <div class="board-col-header"><span class="board-col-title">To Do</span><span class="col-count">${todo.length}</span></div>
      <div class="board-cards" id="cards-todo">${todo.map(boardCard).join('')}</div>
    </div>
    <div class="board-col col-progress" id="col-In Progress">
      <div class="board-col-header"><span class="board-col-title">In Progress</span><span class="col-count">${inProg.length}</span></div>
      <div class="board-cards" id="cards-prog">${inProg.map(boardCard).join('')}</div>
    </div>
    <div class="board-col col-done"  id="col-Done">
      <div class="board-col-header"><span class="board-col-title">Done</span><span class="col-count">${done.length}</span></div>
      <div class="board-cards" id="cards-done">${done.map(boardCard).join('')}</div>
    </div>
  </div>`;

  attachBoardEvents(container, tickets);
}

function boardCard(t) {
  const running = isTimerRunning(t.id);
  const secs    = getTimerSecs(t.id);
  const spent   = t.total_mins ?? 0;
  const overdue = isOverdue(t);
  const badge   = t.label ? labelBadge(t.label) : typeBadge(t.type);

  return `<div class="board-card" id="bcard-${t.id}" draggable="true" data-id="${t.id}">
    <div class="board-card-id">${esc(t.ref)}${overdue ? ' <span class="badge b-overdue" style="font-size:9px;padding:1px 5px">Overdue</span>' : ''}</div>
    <div class="board-card-title">${esc(t.title)}</div>
    <div class="board-card-meta">${priorityDot(t.priority)} ${badge}</div>
    <div class="board-card-footer">
      ${avatar(t.assignee_name ?? '?')}
      <span class="timer-chip${running ? ' running' : ''}" id="bc-${t.id}">${running ? fmtTimer(secs) : (spent ? fmtTime(spent) : 'No time')}</span>
      ${t.status !== 'Done' ? `<button class="btn btn-sm ${running ? 'btn-danger' : 'btn-success'} timer-btn" style="margin-left:auto;font-size:10px;padding:2px 8px" data-id="${t.id}" data-action="${running ? 'stop' : 'start'}">${running ? 'Stop' : 'Start'}</button>` : ''}
    </div>
  </div>`;
}

function attachBoardEvents(container, tickets) {
  // Timer buttons
  container.addEventListener('click', async e => {
    const btn = e.target.closest('.timer-btn');
    if (!btn) return;
    e.stopPropagation();
    const id = Number(btn.dataset.id);
    const action = btn.dataset.action;

    if (action === 'start') {
      startTimer(id, secs => {
        const chip = document.getElementById('bc-' + id);
        if (chip) { chip.textContent = fmtTimer(secs); chip.className = 'timer-chip running'; }
      });
      toast(`Timer started · ${tickets.find(t => t.id === id)?.ref}`, 'success');
      btn.textContent = 'Stop';
      btn.dataset.action = 'stop';
      btn.className = 'btn btn-sm btn-danger timer-btn';
    } else {
      const { activeTeam } = getState();
      const mins = stopTimer(id);
      if (mins > 0) {
        const t = tickets.find(t => t.id === id);
        const { currentUserId } = getState();
        await createTimeLog({ ticket_id: id, staff_id: currentUserId || null, date: new Date().toISOString().split('T')[0], mins });
        toast(`Logged ${fmtTime(mins)} to ${t?.ref}`, 'success');
        renderBoard(container);
      } else {
        toast('Under 1 min — not logged', 'default');
        renderBoard(container);
      }
    }
  });

  // Card click → detail
  container.addEventListener('click', e => {
    if (e.target.closest('.timer-btn')) return;
    const card = e.target.closest('.board-card');
    if (card && !dragDropped) openDetail(card.dataset.id, container, () => renderBoard(container));
    dragDropped = false;
  });

  // Drag & drop
  container.querySelectorAll('.board-card').forEach(card => {
    card.addEventListener('dragstart', e => {
      dragId = card.dataset.id;
      dragDropped = false;
      e.dataTransfer.effectAllowed = 'move';
      setTimeout(() => card.classList.add('dragging'), 0);
    });
    card.addEventListener('dragend', () => {
      card.classList.remove('dragging');
      container.querySelectorAll('.board-col').forEach(c => c.classList.remove('drag-over'));
    });
  });

  container.querySelectorAll('.board-col').forEach(col => {
    col.addEventListener('dragover', e => {
      e.preventDefault();
      col.classList.add('drag-over');
    });
    col.addEventListener('dragleave', e => {
      if (!col.contains(e.relatedTarget)) col.classList.remove('drag-over');
    });
    col.addEventListener('drop', async e => {
      e.preventDefault();
      dragDropped = true;
      const newStatus = col.id.replace('col-', '');
      const id = Number(dragId);
      const t = tickets.find(t => t.id === id);
      if (!t || t.status === newStatus) {
        col.classList.remove('drag-over');
        return;
      }

      // Auto-log timer if moving to Done
      if (newStatus === 'Done' && isTimerRunning(id)) {
        const mins = stopTimer(id);
        if (mins > 0) {
          const { currentUserId } = getState();
          await createTimeLog({ ticket_id: id, staff_id: currentUserId || null, date: new Date().toISOString().split('T')[0], mins });
          toast(`Auto-logged ${fmtTime(mins)} · ${t.ref} → Done`);
        }
      }

      await patchTicketStatus(id, { status: newStatus });
      if (newStatus !== 'Done') toast(`${t.ref} → ${newStatus}`);
      refreshBadges();
      renderBoard(container);
    });
  });
}
