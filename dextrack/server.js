'use strict';
const express = require('express');
const path    = require('path');
const db      = require('./db');

const app  = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ─── Helpers ──────────────────────────────────────────────────────────────────
const today = () => new Date().toISOString().split('T')[0];

function enrichTicket(t) {
  if (!t) return null;
  t.logs = db.prepare(
    `SELECT tl.*, s.name as staff_name
     FROM time_logs tl
     LEFT JOIN staff s ON s.id = tl.staff_id
     WHERE tl.ticket_id = ?
     ORDER BY tl.date, tl.id`
  ).all(t.id);
  t.total_mins = t.logs.reduce((a, l) => a + l.mins, 0);
  return t;
}

// ─── STAFF ────────────────────────────────────────────────────────────────────
app.get('/api/staff', (req, res) => {
  const { team } = req.query;
  let q = 'SELECT * FROM staff';
  const params = [];
  if (team) { q += ' WHERE team = ?'; params.push(team); }
  q += ' ORDER BY team, name';
  res.json(db.prepare(q).all(...params));
});

app.post('/api/staff', (req, res) => {
  const { name, role = '', team } = req.body;
  if (!name?.trim() || !team?.trim()) return res.status(400).json({ error: 'name and team are required' });
  const info = db.prepare('INSERT INTO staff (name, role, team) VALUES (?, ?, ?)').run(name.trim(), role.trim(), team.trim());
  res.status(201).json(db.prepare('SELECT * FROM staff WHERE id = ?').get(info.lastInsertRowid));
});

app.put('/api/staff/:id', (req, res) => {
  const { name, role, team } = req.body;
  const staff = db.prepare('SELECT * FROM staff WHERE id = ?').get(req.params.id);
  if (!staff) return res.status(404).json({ error: 'Not found' });
  db.prepare('UPDATE staff SET name=?, role=?, team=? WHERE id=?').run(
    name ?? staff.name, role ?? staff.role, team ?? staff.team, staff.id
  );
  res.json(db.prepare('SELECT * FROM staff WHERE id = ?').get(staff.id));
});

app.delete('/api/staff/:id', (req, res) => {
  const info = db.prepare('DELETE FROM staff WHERE id = ?').run(req.params.id);
  if (info.changes === 0) return res.status(404).json({ error: 'Not found' });
  res.json({ ok: true });
});

// ─── SPRINTS ──────────────────────────────────────────────────────────────────
app.get('/api/sprints', (req, res) => {
  const { team, status } = req.query;
  let q = 'SELECT * FROM sprints WHERE 1=1';
  const params = [];
  if (team)   { q += ' AND team = ?';   params.push(team); }
  if (status) { q += ' AND status = ?'; params.push(status); }
  q += ' ORDER BY created_at DESC';
  const sprints = db.prepare(q).all(...params);
  // Attach ticket counts
  for (const s of sprints) {
    const counts = db.prepare(
      `SELECT status, COUNT(*) as n FROM tickets WHERE sprint_id = ? GROUP BY status`
    ).all(s.id);
    s.ticket_counts = {};
    for (const c of counts) s.ticket_counts[c.status] = c.n;
    s.total_tickets = counts.reduce((a, c) => a + c.n, 0);
  }
  res.json(sprints);
});

app.post('/api/sprints', (req, res) => {
  const { name, team, goal = '', start_date = '', end_date = '' } = req.body;
  if (!name?.trim() || !team?.trim()) return res.status(400).json({ error: 'name and team are required' });
  const info = db.prepare(
    'INSERT INTO sprints (name, team, goal, start_date, end_date) VALUES (?, ?, ?, ?, ?)'
  ).run(name.trim(), team.trim(), goal.trim(), start_date, end_date);
  res.status(201).json(db.prepare('SELECT * FROM sprints WHERE id = ?').get(info.lastInsertRowid));
});

app.put('/api/sprints/:id', (req, res) => {
  const sprint = db.prepare('SELECT * FROM sprints WHERE id = ?').get(req.params.id);
  if (!sprint) return res.status(404).json({ error: 'Not found' });
  const { name, team, goal, status, start_date, end_date } = req.body;
  db.prepare(`UPDATE sprints SET name=?, team=?, goal=?, status=?, start_date=?, end_date=? WHERE id=?`).run(
    name ?? sprint.name, team ?? sprint.team, goal ?? sprint.goal,
    status ?? sprint.status, start_date ?? sprint.start_date, end_date ?? sprint.end_date,
    sprint.id
  );
  res.json(db.prepare('SELECT * FROM sprints WHERE id = ?').get(sprint.id));
});

app.post('/api/sprints/:id/complete', (req, res) => {
  const sprint = db.prepare('SELECT * FROM sprints WHERE id = ?').get(req.params.id);
  if (!sprint) return res.status(404).json({ error: 'Not found' });
  const incomplete = db.prepare(
    "SELECT COUNT(*) as n FROM tickets WHERE sprint_id = ? AND status != 'Done'"
  ).get(sprint.id).n;
  db.prepare("UPDATE sprints SET status='completed' WHERE id=?").run(sprint.id);
  // Return incomplete tickets to backlog
  db.prepare("UPDATE tickets SET sprint_id=NULL WHERE sprint_id=? AND status!='Done'").run(sprint.id);
  res.json({ ok: true, incomplete_returned: incomplete });
});

app.delete('/api/sprints/:id', (req, res) => {
  const sprint = db.prepare('SELECT * FROM sprints WHERE id = ?').get(req.params.id);
  if (!sprint) return res.status(404).json({ error: 'Not found' });
  if (sprint.status === 'active') return res.status(400).json({ error: 'Cannot delete an active sprint' });
  db.prepare('UPDATE tickets SET sprint_id=NULL WHERE sprint_id=?').run(sprint.id);
  db.prepare('DELETE FROM sprints WHERE id=?').run(sprint.id);
  res.json({ ok: true });
});

// ─── TICKETS ──────────────────────────────────────────────────────────────────
app.get('/api/tickets', (req, res) => {
  const { team, status, assignee_id, sprint_id, q, sort = 'created_at', order = 'desc', no_sprint } = req.query;
  let sql = `
    SELECT t.*, s.name as assignee_name, sp.name as sprint_name
    FROM tickets t
    LEFT JOIN staff s ON s.id = t.assignee_id
    LEFT JOIN sprints sp ON sp.id = t.sprint_id
    WHERE 1=1
  `;
  const params = [];
  if (team)        { sql += ' AND t.team = ?';          params.push(team); }
  if (status)      { sql += ' AND t.status = ?';        params.push(status); }
  if (assignee_id) { sql += ' AND t.assignee_id = ?';   params.push(assignee_id); }
  if (sprint_id)   { sql += ' AND t.sprint_id = ?';     params.push(sprint_id); }
  if (no_sprint === '1') { sql += ' AND t.sprint_id IS NULL'; }
  if (q) {
    sql += ' AND (t.title LIKE ? OR t.ref LIKE ? OR s.name LIKE ? OR t.type LIKE ?)';
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }
  const allowed = ['created_at','due_date','priority','status','title','estimate_mins'];
  const sortCol = allowed.includes(sort) ? sort : 'created_at';
  const sortDir = order === 'asc' ? 'ASC' : 'DESC';
  sql += ` ORDER BY t.${sortCol} ${sortDir}, t.kanban_order ASC`;

  const tickets = db.prepare(sql).all(...params);
  for (const t of tickets) {
    t.total_mins = db.prepare('SELECT COALESCE(SUM(mins),0) as s FROM time_logs WHERE ticket_id=?').get(t.id).s;
  }
  res.json(tickets);
});

app.get('/api/tickets/:id', (req, res) => {
  const t = db.prepare(`
    SELECT t.*, s.name as assignee_name, sp.name as sprint_name
    FROM tickets t
    LEFT JOIN staff s ON s.id = t.assignee_id
    LEFT JOIN sprints sp ON sp.id = t.sprint_id
    WHERE t.id = ?
  `).get(req.params.id);
  if (!t) return res.status(404).json({ error: 'Not found' });
  res.json(enrichTicket(t));
});

app.post('/api/tickets', (req, res) => {
  const { title, description='', type='Task', priority='Medium', status='To Do', team,
          sprint_id=null, assignee_id=null, estimate_mins=0, due_date='', label='' } = req.body;
  if (!title?.trim() || !team?.trim()) return res.status(400).json({ error: 'title and team are required' });

  // Generate next kanban_order for this status column
  const maxOrder = db.prepare(
    "SELECT COALESCE(MAX(kanban_order),0) as m FROM tickets WHERE status=? AND team=?"
  ).get(status, team).m;

  const info = db.prepare(`
    INSERT INTO tickets (title, description, type, priority, status, team, sprint_id, assignee_id, estimate_mins, due_date, label, kanban_order, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
  `).run(title.trim(), description.trim(), type, priority, status, team,
         sprint_id || null, assignee_id || null, Number(estimate_mins), due_date, label, maxOrder + 1000);

  db.prepare("UPDATE tickets SET ref = 'DXT-' || printf('%03d', id) WHERE id = ?").run(info.lastInsertRowid);
  const ticket = db.prepare('SELECT * FROM tickets WHERE id=?').get(info.lastInsertRowid);
  res.status(201).json(enrichTicket(ticket));
});

app.put('/api/tickets/:id', (req, res) => {
  const ticket = db.prepare('SELECT * FROM tickets WHERE id=?').get(req.params.id);
  if (!ticket) return res.status(404).json({ error: 'Not found' });

  const { title, description, type, priority, status, sprint_id, assignee_id, estimate_mins, due_date, label } = req.body;
  db.prepare(`
    UPDATE tickets SET
      title=?, description=?, type=?, priority=?, status=?,
      sprint_id=?, assignee_id=?, estimate_mins=?, due_date=?, label=?,
      updated_at=datetime('now')
    WHERE id=?
  `).run(
    title        ?? ticket.title,
    description  ?? ticket.description,
    type         ?? ticket.type,
    priority     ?? ticket.priority,
    status       ?? ticket.status,
    'sprint_id'  in req.body ? (req.body.sprint_id || null) : ticket.sprint_id,
    'assignee_id'in req.body ? (req.body.assignee_id || null) : ticket.assignee_id,
    estimate_mins !== undefined ? Number(estimate_mins) : ticket.estimate_mins,
    due_date     ?? ticket.due_date,
    label        ?? ticket.label,
    ticket.id
  );
  const updated = db.prepare(`
    SELECT t.*, s.name as assignee_name, sp.name as sprint_name
    FROM tickets t LEFT JOIN staff s ON s.id=t.assignee_id LEFT JOIN sprints sp ON sp.id=t.sprint_id
    WHERE t.id=?
  `).get(ticket.id);
  res.json(enrichTicket(updated));
});

// Kanban drag-drop: update status + reorder
app.patch('/api/tickets/:id/status', (req, res) => {
  const { status, kanban_order } = req.body;
  const ticket = db.prepare('SELECT * FROM tickets WHERE id=?').get(req.params.id);
  if (!ticket) return res.status(404).json({ error: 'Not found' });

  const newOrder = kanban_order !== undefined ? Number(kanban_order)
    : db.prepare("SELECT COALESCE(MAX(kanban_order),0)+1000 as m FROM tickets WHERE status=? AND team=?")
        .get(status, ticket.team).m;

  db.prepare("UPDATE tickets SET status=?, kanban_order=?, updated_at=datetime('now') WHERE id=?")
    .run(status, newOrder, ticket.id);
  res.json({ ok: true });
});

// Assign/remove sprint
app.patch('/api/tickets/:id/sprint', (req, res) => {
  const { sprint_id } = req.body;
  const info = db.prepare("UPDATE tickets SET sprint_id=?, updated_at=datetime('now') WHERE id=?")
    .run(sprint_id || null, req.params.id);
  if (info.changes === 0) return res.status(404).json({ error: 'Not found' });
  res.json({ ok: true });
});

app.delete('/api/tickets/:id', (req, res) => {
  const info = db.prepare('DELETE FROM tickets WHERE id=?').run(req.params.id);
  if (info.changes === 0) return res.status(404).json({ error: 'Not found' });
  res.json({ ok: true });
});

// ─── TIME LOGS ────────────────────────────────────────────────────────────────
app.get('/api/timelogs', (req, res) => {
  const { ticket_id, staff_id, from, to } = req.query;
  let sql = `
    SELECT tl.*, s.name as staff_name, t.ref as ticket_ref, t.title as ticket_title
    FROM time_logs tl
    LEFT JOIN staff s ON s.id = tl.staff_id
    LEFT JOIN tickets t ON t.id = tl.ticket_id
    WHERE 1=1
  `;
  const params = [];
  if (ticket_id) { sql += ' AND tl.ticket_id=?'; params.push(ticket_id); }
  if (staff_id)  { sql += ' AND tl.staff_id=?';  params.push(staff_id); }
  if (from)      { sql += ' AND tl.date>=?';      params.push(from); }
  if (to)        { sql += ' AND tl.date<=?';      params.push(to); }
  sql += ' ORDER BY tl.date DESC, tl.id DESC';
  res.json(db.prepare(sql).all(...params));
});

app.post('/api/timelogs', (req, res) => {
  const { ticket_id, staff_id = null, date, mins, note = '' } = req.body;
  if (!ticket_id || !date || !mins) return res.status(400).json({ error: 'ticket_id, date, mins required' });
  if (Number(mins) <= 0) return res.status(400).json({ error: 'mins must be > 0' });
  const info = db.prepare(
    'INSERT INTO time_logs (ticket_id, staff_id, date, mins, note) VALUES (?, ?, ?, ?, ?)'
  ).run(Number(ticket_id), staff_id || null, date, Number(mins), note.trim());
  db.prepare("UPDATE tickets SET updated_at=datetime('now') WHERE id=?").run(ticket_id);
  res.status(201).json(db.prepare('SELECT * FROM time_logs WHERE id=?').get(info.lastInsertRowid));
});

app.put('/api/timelogs/:id', (req, res) => {
  const log = db.prepare('SELECT * FROM time_logs WHERE id=?').get(req.params.id);
  if (!log) return res.status(404).json({ error: 'Not found' });
  const { date, mins, note } = req.body;
  db.prepare('UPDATE time_logs SET date=?, mins=?, note=? WHERE id=?').run(
    date ?? log.date, mins !== undefined ? Number(mins) : log.mins, note ?? log.note, log.id
  );
  res.json(db.prepare('SELECT * FROM time_logs WHERE id=?').get(log.id));
});

app.delete('/api/timelogs/:id', (req, res) => {
  const info = db.prepare('DELETE FROM time_logs WHERE id=?').run(req.params.id);
  if (info.changes === 0) return res.status(404).json({ error: 'Not found' });
  res.json({ ok: true });
});

// ─── DASHBOARD STATS ──────────────────────────────────────────────────────────
app.get('/api/stats/dashboard', (req, res) => {
  const { team } = req.query;
  const teamWhere = team ? ' AND t.team=?' : '';
  const teamVal   = team ? [team] : [];

  const byStatus = db.prepare(
    `SELECT status, COUNT(*) as n FROM tickets t WHERE 1=1${teamWhere} GROUP BY status`
  ).all(...teamVal);

  const byPriority = db.prepare(
    `SELECT priority, COUNT(*) as n FROM tickets t WHERE 1=1${teamWhere} GROUP BY priority`
  ).all(...teamVal);

  const overdue = db.prepare(
    `SELECT COUNT(*) as n FROM tickets t WHERE status!='Done' AND due_date!='' AND due_date < date('now')${teamWhere}`
  ).get(...teamVal).n;

  const totalLogged = db.prepare(
    `SELECT COALESCE(SUM(tl.mins),0) as s FROM time_logs tl JOIN tickets t ON t.id=tl.ticket_id WHERE 1=1${teamWhere}`
  ).get(...teamVal).s;

  const byAssignee = db.prepare(
    `SELECT s.name, COUNT(*) as total,
            SUM(CASE WHEN t.status='Done' THEN 1 ELSE 0 END) as done,
            SUM(CASE WHEN t.status!='Done' AND t.due_date!='' AND t.due_date < date('now') THEN 1 ELSE 0 END) as overdue
     FROM tickets t JOIN staff s ON s.id=t.assignee_id
     WHERE 1=1${teamWhere}
     GROUP BY s.id ORDER BY s.name`
  ).all(...teamVal);

  const recent = db.prepare(
    `SELECT t.*, s.name as assignee_name FROM tickets t LEFT JOIN staff s ON s.id=t.assignee_id
     WHERE 1=1${teamWhere} ORDER BY t.created_at DESC LIMIT 8`
  ).all(...teamVal);

  // Work week stats
  const weekStart = (() => {
    const d = new Date(); const day = d.getDay();
    d.setDate(d.getDate() - (day === 0 ? 6 : day - 1));
    return d.toISOString().split('T')[0];
  })();
  const weekEnd = (() => {
    const d = new Date(); const day = d.getDay();
    d.setDate(d.getDate() + (day === 0 ? 0 : 5 - day));
    return d.toISOString().split('T')[0];
  })();

  const closedThisWeek = db.prepare(
    `SELECT COUNT(*) as n FROM tickets t
     WHERE status='Done' AND updated_at >= ? AND updated_at <= ?${teamWhere}`
  ).get(weekStart, weekEnd + 'T23:59:59', ...teamVal).n;

  const createdThisWeek = db.prepare(
    `SELECT COUNT(*) as n FROM tickets t
     WHERE created_at >= ? AND created_at <= ?${teamWhere}`
  ).get(weekStart, weekEnd + 'T23:59:59', ...teamVal).n;

  res.json({
    by_status: byStatus,
    by_priority: byPriority,
    overdue,
    total_logged_mins: totalLogged,
    by_assignee: byAssignee,
    recent,
    week: { start: weekStart, end: weekEnd, closed: closedThisWeek, created: createdThisWeek }
  });
});

// ─── BENCHMARK STATS ─────────────────────────────────────────────────────────
app.get('/api/stats/benchmarks', (req, res) => {
  const { team, from, to, sprint_id } = req.query;
  const teamWhere    = team      ? ' AND t.team=?'       : '';
  const fromWhere    = from      ? ' AND t.due_date>=?'  : '';
  const toWhere      = to        ? ' AND t.due_date<=?'  : '';
  const sprintWhere  = sprint_id ? ' AND t.sprint_id=?'  : '';
  const where = `WHERE 1=1${teamWhere}${fromWhere}${toWhere}${sprintWhere}`;
  const params = [...(team?[team]:[]), ...(from?[from]:[]), ...(to?[to]:[]), ...(sprint_id?[sprint_id]:[])];

  const byStaff = db.prepare(`
    SELECT s.name, s.team,
           COUNT(t.id) as total,
           SUM(CASE WHEN t.status='Done' THEN 1 ELSE 0 END) as done,
           COALESCE(SUM(tl.mins),0) as logged_mins
    FROM staff s
    LEFT JOIN tickets t ON t.assignee_id=s.id ${where.replace('WHERE 1=1', 'AND 1=1')}
    LEFT JOIN time_logs tl ON tl.ticket_id=t.id
    ${team ? 'WHERE s.team=?' : ''}
    GROUP BY s.id ORDER BY s.name
  `).all(...params, ...(team?[team]:[]));

  // On-time completion per staff
  const onTime = db.prepare(`
    SELECT t.assignee_id, COUNT(*) as n
    FROM tickets t
    ${where}
    AND t.status='Done'
    AND t.due_date!=''
    AND t.updated_at <= t.due_date||'T23:59:59'
    GROUP BY t.assignee_id
  `).all(...params);
  const onTimeMap = {};
  for (const r of onTime) onTimeMap[r.assignee_id] = r.n;

  const byType = db.prepare(`
    SELECT t.type, COUNT(*) as total,
           SUM(CASE WHEN t.status='Done' THEN 1 ELSE 0 END) as done,
           COALESCE(AVG(CASE WHEN t.status='Done' THEN tl_sum.s END),0) as avg_mins
    FROM tickets t
    LEFT JOIN (SELECT ticket_id, SUM(mins) as s FROM time_logs GROUP BY ticket_id) tl_sum ON tl_sum.ticket_id=t.id
    ${where}
    GROUP BY t.type ORDER BY done DESC
  `).all(...params);

  const estimation = db.prepare(`
    SELECT t.ref, t.title, t.estimate_mins, COALESCE(tl_sum.s,0) as logged_mins
    FROM tickets t
    LEFT JOIN (SELECT ticket_id, SUM(mins) as s FROM time_logs GROUP BY ticket_id) tl_sum ON tl_sum.ticket_id=t.id
    ${where} AND t.status='Done' AND t.estimate_mins > 0
    ORDER BY t.updated_at DESC LIMIT 20
  `).all(...params);

  res.json({ by_staff: byStaff, on_time_map: onTimeMap, by_type: byType, estimation });
});

// ─── Serve SPA for all other routes ──────────────────────────────────────────
app.get('*', (req, res) => {
  if (req.path.startsWith('/api')) return res.status(404).json({ error: 'Not found' });
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`\n  DexTrack running at http://localhost:${PORT}\n`);
});
