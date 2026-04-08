# DexTrack

Ticket & time tracking for Dexterous Group IT and Web Dev teams.

## Quick start

```bash
npm install
npm start
```

Open **http://localhost:3000** in your browser.

## LAN access (team)

Other team members on the same network can access via your machine's IP:

```
http://192.168.x.x:3000
```

Use a custom port: `PORT=8080 npm start`

## Dev mode (auto-restart)

```bash
npm run dev
```

## Features

- **Dashboard** — metrics, team workload, week summary
- **Jira Board** — drag-and-drop Kanban (To Do / In Progress / Done)
- **Sprints** — create sprints, assign tickets, complete sprints (returns backlog)
- **All Tickets** — searchable, sortable, filterable table
- **Overdue** — tickets past due date
- **Benchmarks** — on-time rate, time logged, estimate accuracy by date range
- **Time tracking** — start/stop timer per ticket, manual log entries
- **Settings** — manage team members, export time logs as CSV

## Data

SQLite database at `data/dextrack.db` — created automatically on first run.  
Sample data (staff + 10 tickets + 2 sprints) is seeded on first run.

The `data/` folder is git-ignored. Back it up to SharePoint if needed.
