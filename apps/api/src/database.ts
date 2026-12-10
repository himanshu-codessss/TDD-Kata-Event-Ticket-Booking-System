import Database from "better-sqlite3";
import bcrypt from "bcryptjs";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";

const databasePath = resolve(process.env.DATABASE_PATH ?? "data/afterglow.sqlite");
mkdirSync(dirname(databasePath), { recursive: true });

export const db = new Database(databasePath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS events (
    id TEXT PRIMARY KEY,
    event_code TEXT NOT NULL UNIQUE COLLATE NOCASE,
    name TEXT NOT NULL,
    venue TEXT NOT NULL,
    category TEXT NOT NULL,
    starts_at TEXT NOT NULL,
    price REAL NOT NULL CHECK (price >= 0),
    available_seats INTEGER NOT NULL CHECK (available_seats >= 0),
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS bookings (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id),
    event_id TEXT NOT NULL REFERENCES events(id) ON DELETE RESTRICT,
    tickets INTEGER NOT NULL CHECK (tickets >= 1),
    total_price REAL NOT NULL CHECK (total_price >= 0),
    status TEXT NOT NULL CHECK (status IN ('confirmed', 'cancelled')),
    booked_at TEXT NOT NULL,
    cancelled_at TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_events_starts_at ON events(starts_at);
  CREATE INDEX IF NOT EXISTS idx_bookings_user_booked_at ON bookings(user_id, booked_at);
`);

const now = new Date();
const admin = db.prepare("SELECT id FROM users WHERE email = ?").get("admin@afterglow.local");
if (!admin) {
  db.prepare(`
    INSERT INTO users (id, name, email, password_hash, role, created_at)
    VALUES (?, ?, ?, ?, 'admin', ?)
  `).run(
    "demo-admin",
    "Afterglow Events",
    "admin@afterglow.local",
    bcrypt.hashSync("AfterglowDemo123!", 10),
    now.toISOString()
  );
}

const eventCount = (db.prepare("SELECT COUNT(*) AS count FROM events").get() as { count: number }).count;
if (eventCount === 0) {
  const insertEvent = db.prepare(`
    INSERT INTO events (id, event_code, name, venue, category, starts_at, price, available_seats, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const samples = [
    ["evt-bloom", "AG-2026-001", "Midnight in Bloom", "The Glasshouse, London", "concert", 12, 48, 180],
    ["evt-afterhours", "AG-2026-002", "After Hours: New Voices", "The Old Truman Brewery, London", "concert", 18, 32, 90],
    ["evt-design", "AG-2026-003", "Future Form — Design Summit", "Tobacco Dock, London", "conference", 27, 85, 240],
    ["evt-cinema", "AG-2026-004", "Cinema Under the Stars", "Somerset House, London", "theatre", 34, 24, 120],
    ["evt-run", "AG-2026-005", "City Lights 10K", "Battersea Park, London", "sports", 41, 18, 500],
    ["evt-jazz", "AG-2026-006", "Blue Note Sessions", "Ronnie Scott's, London", "concert", 55, 39, 72]
  ] as const;
  const seed = db.transaction(() => {
    for (const [id, code, name, venue, category, days, price, seats] of samples) {
      const startsAt = new Date(now);
      startsAt.setDate(startsAt.getDate() + days);
      startsAt.setHours(19, 30, 0, 0);
      insertEvent.run(id, code, name, venue, category, startsAt.toISOString(), price, seats, now.toISOString());
    }
  });
  seed();
}
