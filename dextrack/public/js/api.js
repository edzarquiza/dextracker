// ── API client ───────────────────────────────────────────────────────────────
// All server communication lives here. Views never call fetch() directly.

import { toast } from './components.js';

async function request(method, path, body, params) {
  let url = path;
  if (params) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') qs.set(k, v);
    }
    const s = qs.toString();
    if (s) url += '?' + s;
  }
  try {
    const res = await fetch(url, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json();
    if (!res.ok) {
      toast(json.error || `Request failed (${res.status})`, 'error');
      return null;
    }
    return json;
  } catch (e) {
    toast('Network error — is the server running?', 'error');
    return null;
  }
}

const get    = (path, params) => request('GET',    path, null, params);
const post   = (path, body)   => request('POST',   path, body);
const put    = (path, body)   => request('PUT',    path, body);
const patch  = (path, body)   => request('PATCH',  path, body);
const del    = (path)         => request('DELETE', path);

// ── Staff ─────────────────────────────────────────────────────────────────────
export const getStaff     = (params)   => get('/api/staff', params);
export const createStaff  = (body)     => post('/api/staff', body);
export const updateStaff  = (id, body) => put(`/api/staff/${id}`, body);
export const deleteStaff  = (id)       => del(`/api/staff/${id}`);

// ── Sprints ───────────────────────────────────────────────────────────────────
export const getSprints       = (params)   => get('/api/sprints', params);
export const createSprint     = (body)     => post('/api/sprints', body);
export const updateSprint     = (id, body) => put(`/api/sprints/${id}`, body);
export const completeSprint   = (id)       => post(`/api/sprints/${id}/complete`);
export const deleteSprint     = (id)       => del(`/api/sprints/${id}`);

// ── Tickets ───────────────────────────────────────────────────────────────────
export const getTickets       = (params)   => get('/api/tickets', params);
export const getTicket        = (id)       => get(`/api/tickets/${id}`);
export const createTicket     = (body)     => post('/api/tickets', body);
export const updateTicket     = (id, body) => put(`/api/tickets/${id}`, body);
export const patchTicketStatus= (id, body) => patch(`/api/tickets/${id}/status`, body);
export const patchTicketSprint= (id, body) => patch(`/api/tickets/${id}/sprint`, body);
export const deleteTicket     = (id)       => del(`/api/tickets/${id}`);

// ── Time logs ─────────────────────────────────────────────────────────────────
export const getTimeLogs   = (params)   => get('/api/timelogs', params);
export const createTimeLog = (body)     => post('/api/timelogs', body);
export const updateTimeLog = (id, body) => put(`/api/timelogs/${id}`, body);
export const deleteTimeLog = (id)       => del(`/api/timelogs/${id}`);

// ── Stats ─────────────────────────────────────────────────────────────────────
export const getDashboardStats  = (params) => get('/api/stats/dashboard',  params);
export const getBenchmarkStats  = (params) => get('/api/stats/benchmarks', params);
