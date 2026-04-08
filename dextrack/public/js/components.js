// ── Shared UI components & utilities ─────────────────────────────────────────

export function esc(str) {
  return (str ?? '').toString()
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function fmtTime(mins) {
  mins = parseInt(mins) || 0;
  if (!mins) return '—';
  if (mins < 60) return mins + 'm';
  const h = Math.floor(mins / 60), r = mins % 60;
  return r ? `${h}h ${r}m` : `${h}h`;
}

export function fmtDate(s) {
  if (!s) return '—';
  try { return new Date(s + 'T00:00:00').toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }); }
  catch (e) { return s; }
}

export function today() {
  return new Date().toISOString().split('T')[0];
}

export function isOverdue(t) {
  if (!t || t.status === 'Done' || !t.due_date) return false;
  return t.due_date < today();
}

export function accentCol(pct) {
  return pct <= 100 ? 'var(--accent)' : pct <= 125 ? 'var(--warning)' : 'var(--danger)';
}

// ── Badges ────────────────────────────────────────────────────────────────────
export function statusBadge(t) {
  if (isOverdue(t)) return `<span class="badge b-overdue">Overdue</span>`;
  const map = { 'To Do': 'b-todo', 'In Progress': 'b-progress', 'Done': 'b-done' };
  return `<span class="badge ${map[t.status] ?? 'b-open'}">${esc(t.status)}</span>`;
}

export function typeBadge(type) {
  const map = { Bug: 'b-bug', Feature: 'b-feature', Task: 'b-task', Improvement: 'b-improvement' };
  return `<span class="badge ${map[type] ?? 'b-task'}">${esc(type)}</span>`;
}

export function labelBadge(label) {
  if (!label) return '';
  const map = { 'WDD-DexIQ': 'b-label-dexiq', 'WDD-Energin': 'b-label-energin', 'WDD-DexterousGroup': 'b-label-dex', 'WDD-MARKETING': 'b-label-marketing' };
  return `<span class="badge ${map[label] ?? 'b-open'}">${esc(label)}</span>`;
}

export function priorityDot(p) {
  const cls = { Low: 'p-low', Medium: 'p-medium', High: 'p-high', Critical: 'p-critical' };
  return `<span class="pdot ${cls[p] ?? 'p-low'}" title="${esc(p)}"></span>`;
}

export function sprintStatusBadge(status) {
  const map = { planned: 'b-sprint-planned', active: 'b-sprint-active', completed: 'b-sprint-completed' };
  return `<span class="badge ${map[status] ?? 'b-open'}">${status.charAt(0).toUpperCase() + status.slice(1)}</span>`;
}

// ── Avatar ────────────────────────────────────────────────────────────────────
export function avatar(name, size = 22) {
  const initials = (name ?? '?').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
  return `<div class="avatar" style="width:${size}px;height:${size}px" title="${esc(name)}">${initials}</div>`;
}

// ── Toast ─────────────────────────────────────────────────────────────────────
export function toast(msg, type = 'default') {
  const el = document.createElement('div');
  el.className = `toast${type === 'error' ? ' toast-error' : type === 'success' ? ' toast-success' : ''}`;
  const icon = type === 'error' ? '✕' : type === 'success' ? '✓' : 'ℹ';
  el.innerHTML = `<span>${icon}</span>${esc(msg)}`;
  document.getElementById('toast-root').appendChild(el);
  setTimeout(() => el.remove(), 3000);
}

// ── Modal helpers ─────────────────────────────────────────────────────────────
export function openModal(html) {
  closeModal();
  const ov = document.createElement('div');
  ov.className = 'overlay';
  ov.id = 'modal-overlay';
  ov.innerHTML = html;
  ov.addEventListener('click', e => { if (e.target === ov) closeModal(); });
  document.getElementById('modal-root').appendChild(ov);
  return ov;
}

export function closeModal() {
  document.getElementById('modal-overlay')?.remove();
}

// ── Detail panel ──────────────────────────────────────────────────────────────
export function openDetailPanel(html) {
  closeDetailPanel();
  const ov = document.createElement('div');
  ov.className = 'detail-overlay';
  ov.id = 'detail-overlay';
  ov.innerHTML = `<div class="detail-panel">${html}</div>`;
  ov.addEventListener('click', e => { if (e.target === ov) closeDetailPanel(); });
  document.getElementById('modal-root').appendChild(ov);
  return ov;
}

export function closeDetailPanel() {
  document.getElementById('detail-overlay')?.remove();
}

// ── Donut chart (Canvas) ──────────────────────────────────────────────────────
export function donutSVG(segments, size = 120) {
  const total = segments.reduce((a, s) => a + s.val, 0);
  const r = size * 0.38, cx = size / 2, cy = size / 2;
  const sw = size * 0.13;

  if (!total) {
    return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#E4E4E7" stroke-width="${sw}"/>
    </svg>`;
  }

  const filtered = segments.filter(s => s.val > 0);
  let paths = '', offset = -90;

  filtered.forEach(seg => {
    const pct = seg.val / total;
    const angle = pct * 360;
    const large = angle > 180 ? 1 : 0;
    const s = offset * Math.PI / 180;
    const e = (offset + angle) * Math.PI / 180;
    const x1 = cx + r * Math.cos(s), y1 = cy + r * Math.sin(s);
    const x2 = cx + r * Math.cos(e), y2 = cy + r * Math.sin(e);

    if (filtered.length === 1) {
      paths += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${seg.col}" stroke-width="${sw}"/>`;
    } else {
      const innerR = r - sw / 2, outerR = r + sw / 2;
      const xi1 = cx + innerR * Math.cos(s), yi1 = cy + innerR * Math.sin(s);
      const xo1 = cx + outerR * Math.cos(s), yo1 = cy + outerR * Math.sin(s);
      const xi2 = cx + innerR * Math.cos(e), yi2 = cy + innerR * Math.sin(e);
      const xo2 = cx + outerR * Math.cos(e), yo2 = cy + outerR * Math.sin(e);
      paths += `<path d="M${xi1.toFixed(1)},${yi1.toFixed(1)} L${xo1.toFixed(1)},${yo1.toFixed(1)} A${outerR},${outerR} 0 ${large},1 ${xo2.toFixed(1)},${yo2.toFixed(1)} L${xi2.toFixed(1)},${yi2.toFixed(1)} A${innerR},${innerR} 0 ${large},0 ${xi1.toFixed(1)},${yi1.toFixed(1)} Z" fill="${seg.col}" opacity=".9"/>`;
    }
    offset += angle;
  });

  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${paths}</svg>`;
}

// ── Confirm dialog ────────────────────────────────────────────────────────────
export function confirmDialog(message) {
  return window.confirm(message);
}

// ── Progress bar ──────────────────────────────────────────────────────────────
export function progressBar(pct) {
  const fill = Math.min(Math.max(pct, 0), 100);
  return `<div class="progress-wrap"><div class="progress-fill" style="width:${fill}%;background:${accentCol(pct)}"></div></div>`;
}

// ── Loading placeholder ───────────────────────────────────────────────────────
export function loadingHTML() {
  return `<div class="loading"><div class="spinner"></div> Loading...</div>`;
}

// ── Empty state ───────────────────────────────────────────────────────────────
export function emptyState(title = 'No items found', sub = '') {
  return `<div class="empty-state">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2">
      <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
    </svg>
    <p>${esc(title)}</p>${sub ? `<small>${esc(sub)}</small>` : ''}
  </div>`;
}
