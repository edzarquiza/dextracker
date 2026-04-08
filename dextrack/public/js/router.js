// ── Hash-based client-side router ────────────────────────────────────────────

const routes = {};
let currentView = null;
let onBeforeNavigate = null;

export function registerRoute(hash, handler) {
  routes[hash] = handler;
}

export function onBefore(fn) {
  onBeforeNavigate = fn;
}

export function navigate(hash) {
  window.location.hash = '#' + hash;
}

export function getCurrentView() {
  return currentView;
}

function dispatch() {
  const raw = window.location.hash.slice(1) || 'dashboard';
  const [view] = raw.split('?');
  currentView = view;

  if (onBeforeNavigate) onBeforeNavigate(view);

  const handler = routes[view];
  if (handler) {
    handler(view);
  } else {
    const fallback = routes['dashboard'];
    if (fallback) fallback('dashboard');
  }
}

export function initRouter() {
  window.addEventListener('hashchange', dispatch);
  dispatch(); // initial render
}
