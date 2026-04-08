'use strict';
const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DB_PATH  = path.join(DATA_DIR, 'dextrack.db');

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('synchronous = NORMAL');

// ─── Schema ───────────────────────────────────────────────────────────────────
db.exec(`
  CREATE TABLE IF NOT EXISTS staff (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    name       TEXT    NOT NULL,
    role       TEXT    NOT NULL DEFAULT '',
    team       TEXT    NOT NULL,
    created_at TEXT    NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS sprints (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    name       TEXT    NOT NULL,
    team       TEXT    NOT NULL,
    goal       TEXT    NOT NULL DEFAULT '',
    status     TEXT    NOT NULL DEFAULT 'planned',
    start_date TEXT    NOT NULL DEFAULT '',
    end_date   TEXT    NOT NULL DEFAULT '',
    created_at TEXT    NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS tickets (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    ref          TEXT    UNIQUE,
    title        TEXT    NOT NULL,
    description  TEXT    NOT NULL DEFAULT '',
    type         TEXT    NOT NULL DEFAULT 'Task',
    priority     TEXT    NOT NULL DEFAULT 'Medium',
    status       TEXT    NOT NULL DEFAULT 'To Do',
    team         TEXT    NOT NULL,
    sprint_id    INTEGER REFERENCES sprints(id) ON DELETE SET NULL,
    assignee_id  INTEGER REFERENCES staff(id)   ON DELETE SET NULL,
    estimate_mins INTEGER NOT NULL DEFAULT 0,
    due_date     TEXT    NOT NULL DEFAULT '',
    label        TEXT    NOT NULL DEFAULT '',
    kanban_order INTEGER NOT NULL DEFAULT 0,
    created_at   TEXT    NOT NULL DEFAULT (datetime('now')),
    updated_at   TEXT    NOT NULL DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_tickets_status   ON tickets(status);
  CREATE INDEX IF NOT EXISTS idx_tickets_sprint   ON tickets(sprint_id);
  CREATE INDEX IF NOT EXISTS idx_tickets_team     ON tickets(team);
  CREATE INDEX IF NOT EXISTS idx_tickets_assignee ON tickets(assignee_id);

  CREATE TABLE IF NOT EXISTS time_logs (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    ticket_id  INTEGER NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
    staff_id   INTEGER REFERENCES staff(id) ON DELETE SET NULL,
    date       TEXT    NOT NULL,
    mins       INTEGER NOT NULL,
    note       TEXT    NOT NULL DEFAULT '',
    created_at TEXT    NOT NULL DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_timelogs_ticket ON time_logs(ticket_id);
  CREATE INDEX IF NOT EXISTS idx_timelogs_staff  ON time_logs(staff_id);
`);

// ─── Seed default staff if empty ─────────────────────────────────────────────
const staffCount = db.prepare('SELECT COUNT(*) as n FROM staff').get().n;
if (staffCount === 0) {
  const ins = db.prepare('INSERT INTO staff (name, role, team) VALUES (?, ?, ?)');
  ins.run('Alex',  'IT Support Specialist', 'IT');
  ins.run('Jamie', 'IT Support Specialist', 'IT');
  ins.run('Sam',   'Web Developer',         'Web');
  ins.run('Riley', 'Web Developer',         'Web');
}

// ─── Seed sample tickets if empty ────────────────────────────────────────────
const ticketCount = db.prepare('SELECT COUNT(*) as n FROM tickets').get().n;
if (ticketCount === 0) {
  const d = (off) => {
    const dt = new Date();
    dt.setDate(dt.getDate() + off);
    return dt.toISOString().split('T')[0];
  };

  // Get staff ids
  const alexId  = db.prepare("SELECT id FROM staff WHERE name='Alex'").get()?.id;
  const jamieId = db.prepare("SELECT id FROM staff WHERE name='Jamie'").get()?.id;
  const samId   = db.prepare("SELECT id FROM staff WHERE name='Sam'").get()?.id;
  const rileyId = db.prepare("SELECT id FROM staff WHERE name='Riley'").get()?.id;

  // Create a sample sprint
  db.prepare(`INSERT INTO sprints (name, team, goal, status, start_date, end_date)
              VALUES (?, ?, ?, ?, ?, ?)`
  ).run('Sprint 1', 'IT', 'Resolve all pending support tickets', 'active', d(-7), d(7));
  db.prepare(`INSERT INTO sprints (name, team, goal, status, start_date, end_date)
              VALUES (?, ?, ?, ?, ?, ?)`
  ).run('Sprint 1', 'Web', 'Launch DexIQ dashboard and fix Energin bugs', 'active', d(-5), d(9));

  const sprint1Id = db.prepare("SELECT id FROM sprints WHERE team='IT'").get()?.id;
  const sprint2Id = db.prepare("SELECT id FROM sprints WHERE team='Web'").get()?.id;

  const ins = db.prepare(`
    INSERT INTO tickets (title, type, priority, status, team, sprint_id, assignee_id, estimate_mins, due_date, label, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertAndRef = (title, type, priority, status, team, sprintId, assigneeId, est, due, label, created) => {
    const info = ins.run(title, type, priority, status, team, sprintId, assigneeId, est, due, label, created);
    db.prepare("UPDATE tickets SET ref = 'DXT-' || printf('%03d', id) WHERE id = ?").run(info.lastInsertRowid);
    return info.lastInsertRowid;
  };

  const t1 = insertAndRef('Email sync broken — marketing team',       'Bug',       'High',     'Done',        'IT',  sprint1Id, alexId,  120, d(-3), '',                d(-7));
  const t2 = insertAndRef('VPN access setup — new staff batch',       'Task',      'High',     'Done',        'IT',  sprint1Id, jamieId, 60,  d(-2), '',                d(-5));
  const t3 = insertAndRef('Password reset portal upgrade',            'Feature',   'Medium',   'Done',        'IT',  sprint1Id, alexId,  180, d(-1), '',                d(-4));
  const t4 = insertAndRef('Printer offline — accounts dept',          'Task',      'Medium',   'In Progress', 'IT',  sprint1Id, jamieId, 45,  d(2),  '',                d(0));
  const t5 = insertAndRef('Network latency investigation',            'Task',      'Critical', 'To Do',       'IT',  sprint1Id, alexId,  240, d(1),  '',                d(0));
  const t6 = insertAndRef('Landing page redesign — Dexterous',        'Feature',   'Medium',   'In Progress', 'Web', sprint2Id, samId,   480, d(4),  'WDD-DexterousGroup', d(-3));
  const t7 = insertAndRef('Contact form bug on Energin site',         'Bug',       'Critical', 'To Do',       'Web', sprint2Id, rileyId, 90,  d(1),  'WDD-Energin',     d(0));
  const t8 = insertAndRef('DexIQ client dashboard performance',       'Feature',   'High',     'To Do',       'Web', sprint2Id, samId,   360, d(-1), 'WDD-DexIQ',       d(-6));
  const t9 = insertAndRef('Marketing campaign landing page',          'Task',      'Low',      'Done',        'Web', sprint2Id, rileyId, 200, d(-4), 'WDD-MARKETING',   d(-8));
  const t10= insertAndRef('DexIQ portal SEO improvements',            'Task',      'Medium',   'Done',        'Web', sprint2Id, samId,   120, d(-2), 'WDD-DexIQ',       d(-5));

  const logIns = db.prepare('INSERT INTO time_logs (ticket_id, staff_id, date, mins) VALUES (?, ?, ?, ?)');
  logIns.run(t1, alexId,  d(-5), 45);
  logIns.run(t1, alexId,  d(-4), 60);
  logIns.run(t2, jamieId, d(-1), 90);
  logIns.run(t3, alexId,  d(-2), 150);
  logIns.run(t4, jamieId, d(0),  20);
  logIns.run(t6, samId,   d(-1), 180);
  logIns.run(t8, samId,   d(-3), 120);
  logIns.run(t9, rileyId, d(-5), 180);
  logIns.run(t10,samId,   d(-3), 100);
}

module.exports = db;
