// ── App state ─────────────────────────────────────────────────────────────────
// Minimal shared state. All mutations go through setters so callers can react.

const state = {
  currentUserId: null,   // selected staff id (from topbar)
  activeTeam: 'all',     // 'all' | 'IT' | 'Web'
  staff: [],             // full staff list, loaded on init
  timers: {},            // { ticketId: { interval, secs } }
};

// Persist UI preferences to localStorage
const LS_USER = 'dextrack_user';
const LS_TEAM = 'dextrack_team';

export function getState() { return state; }

export function setCurrentUser(id) {
  state.currentUserId = id;
  try { localStorage.setItem(LS_USER, id); } catch (e) {}
}

export function setActiveTeam(team) {
  state.activeTeam = team;
  try { localStorage.setItem(LS_TEAM, team); } catch (e) {}
}

export function setStaff(staff) {
  state.staff = staff;
}

export function loadPreferences() {
  try {
    const userId = localStorage.getItem(LS_USER);
    if (userId) state.currentUserId = userId;
    const team = localStorage.getItem(LS_TEAM);
    if (team) state.activeTeam = team;
  } catch (e) {}
}

// ── Client-side timers ────────────────────────────────────────────────────────
export function startTimer(ticketId, onTick) {
  if (state.timers[ticketId]?.interval) return;
  if (!state.timers[ticketId]) state.timers[ticketId] = { secs: 0, interval: null };
  state.timers[ticketId].interval = setInterval(() => {
    state.timers[ticketId].secs++;
    onTick(state.timers[ticketId].secs);
  }, 1000);
}

export function stopTimer(ticketId) {
  const t = state.timers[ticketId];
  if (!t?.interval) return 0;
  clearInterval(t.interval);
  t.interval = null;
  const mins = Math.round(t.secs / 60);
  t.secs = 0;
  return mins;
}

export function getTimerSecs(ticketId) {
  return state.timers[ticketId]?.secs ?? 0;
}

export function isTimerRunning(ticketId) {
  return !!(state.timers[ticketId]?.interval);
}

export function fmtTimer(secs) {
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  return [h, m, s].map(x => String(x).padStart(2, '0')).join(':');
}
