import express, { type NextFunction, type Request, type Response } from "express";
import cors from "cors";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { randomUUID } from "node:crypto";
import { z, ZodError } from "zod";
import { db } from "./database.js";

const app = express();
const jwtSecret = process.env.JWT_SECRET ?? (process.env.NODE_ENV === "production" ? "" : "local-development-secret-change-me");
if (!jwtSecret || (process.env.NODE_ENV === "production" && jwtSecret.length < 32)) {
  throw new Error("Set JWT_SECRET to at least 32 characters before starting in production.");
}
const categories = ["concert", "conference", "sports", "theatre", "comedy", "nightlife", "other"] as const;

app.use(cors({ origin: process.env.WEB_ORIGIN?.split(",") ?? true }));
app.use(express.json({ limit: "32kb" }));

type UserRole = "user" | "admin";
type AuthRequest = Request & { user?: { id: string; role: UserRole } };
type EventRecord = {
  id: string;
  eventCode: string;
  name: string;
  venue: string;
  category: string;
  startsAt: string;
  price: number;
  availableSeats: number;
  createdAt: string;
};

const eventColumns = `
  id, event_code AS eventCode, name, venue, category,
  starts_at AS startsAt, price, available_seats AS availableSeats,
  created_at AS createdAt
`;
const eventInput = z.object({
  eventCode: z.string().trim().min(2).max(32),
  name: z.string().trim().min(2).max(120),
  venue: z.string().trim().min(2).max(160),
  category: z.enum(categories),
  startsAt: z.string().datetime({ offset: true }),
  price: z.number().finite().min(0).max(100000),
  availableSeats: z.number().int().min(0).max(1000000)
});
const registerInput = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(254),
  password: z.string().min(8).max(72)
});
const loginInput = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(72)
});

function respondError(res: Response, status: number, error: string) {
  return res.status(status).json({ error });
}

function authenticate(req: AuthRequest, res: Response, next: NextFunction) {
  const authorization = req.header("authorization");
  if (!authorization?.startsWith("Bearer ")) {
    return respondError(res, 401, "A valid bearer token is required.");
  }
  try {
    const payload = jwt.verify(authorization.slice(7), jwtSecret) as jwt.JwtPayload;
    if (typeof payload.sub !== "string" || (payload.role !== "user" && payload.role !== "admin")) {
      return respondError(res, 401, "The provided token is invalid.");
    }
    req.user = { id: payload.sub, role: payload.role };
    return next();
  } catch {
    return respondError(res, 401, "The provided token is invalid or has expired.");
  }
}

function requireAdmin(req: AuthRequest, res: Response, next: NextFunction) {
  if (req.user?.role !== "admin") {
    return respondError(res, 403, "Administrator access is required.");
  }
  return next();
}

function issueToken(user: { id: string; name: string; email: string; role: UserRole }) {
  return jwt.sign({ role: user.role }, jwtSecret, { subject: user.id, expiresIn: "2h" });
}

function isUniqueConstraint(error: unknown) {
  return error instanceof Error && error.message.includes("UNIQUE constraint failed");
}

app.get("/api/health", (_req, res) => res.json({ status: "ok" }));

app.post("/api/auth/register", (req, res) => {
  const parsed = registerInput.safeParse(req.body);
  if (!parsed.success) return respondError(res, 400, parsed.error.issues[0]?.message ?? "Invalid registration details.");
  const { name, email, password } = parsed.data;
  const user = { id: randomUUID(), name, email: email.toLowerCase(), role: "user" as const };
  try {
    db.prepare(`
      INSERT INTO users (id, name, email, password_hash, role, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(user.id, user.name, user.email, bcrypt.hashSync(password, 10), user.role, new Date().toISOString());
    return res.status(201).json({ user, token: issueToken(user) });
  } catch (error) {
    if (isUniqueConstraint(error)) return respondError(res, 409, "An account with this email already exists.");
    throw error;
  }
});

app.post("/api/auth/login", (req, res) => {
  const parsed = loginInput.safeParse(req.body);
  if (!parsed.success) return respondError(res, 400, parsed.error.issues[0]?.message ?? "Invalid login details.");
  const row = db.prepare(`
    SELECT id, name, email, password_hash AS passwordHash, role
    FROM users WHERE email = ? COLLATE NOCASE
  `).get(parsed.data.email) as ({ id: string; name: string; email: string; passwordHash: string; role: UserRole } | undefined);
  if (!row || !bcrypt.compareSync(parsed.data.password, row.passwordHash)) {
    return respondError(res, 401, "Email or password is incorrect.");
  }
  const user = { id: row.id, name: row.name, email: row.email, role: row.role };
  return res.json({ user, token: issueToken(user) });
});

app.get("/api/events", (_req, res) => {
  const events = db.prepare(`
    SELECT ${eventColumns} FROM events
    WHERE starts_at > ?
    ORDER BY starts_at ASC
  `).all(new Date().toISOString()) as EventRecord[];
  return res.json({ events });
});

app.get("/api/events/search", (req, res) => {
  const query = z.object({
    q: z.string().trim().max(120).optional(),
    category: z.enum(categories).optional(),
    from: z.string().datetime({ offset: true }).optional(),
    to: z.string().datetime({ offset: true }).optional(),
    minPrice: z.coerce.number().finite().min(0).optional(),
    maxPrice: z.coerce.number().finite().min(0).optional()
  }).safeParse(req.query);
  if (!query.success) return respondError(res, 400, query.error.issues[0]?.message ?? "Invalid search filters.");

  const filters = query.data;
  const conditions = ["starts_at > ?"];
  const values: (string | number)[] = [new Date().toISOString()];
  if (filters.q) {
    conditions.push("(name LIKE ? COLLATE NOCASE OR venue LIKE ? COLLATE NOCASE)");
    values.push(`%${filters.q}%`, `%${filters.q}%`);
  }
  if (filters.category) {
    conditions.push("category = ?");
    values.push(filters.category);
  }
  if (filters.from) {
    conditions.push("starts_at >= ?");
    values.push(filters.from);
  }
  if (filters.to) {
    conditions.push("starts_at <= ?");
    values.push(filters.to);
  }
  if (filters.minPrice !== undefined) {
    conditions.push("price >= ?");
    values.push(filters.minPrice);
  }
  if (filters.maxPrice !== undefined) {
    conditions.push("price <= ?");
    values.push(filters.maxPrice);
  }
  if (filters.minPrice !== undefined && filters.maxPrice !== undefined && filters.minPrice > filters.maxPrice) {
    return respondError(res, 400, "Minimum price cannot exceed maximum price.");
  }
  const events = db.prepare(`
    SELECT ${eventColumns} FROM events
    WHERE ${conditions.join(" AND ")}
    ORDER BY starts_at ASC
  `).all(...values) as EventRecord[];
  return res.json({ events });
});

app.post("/api/events", authenticate, requireAdmin, (req, res) => {
  const parsed = eventInput.safeParse(req.body);
  if (!parsed.success) return respondError(res, 400, parsed.error.issues[0]?.message ?? "Invalid event details.");
  const event = { id: randomUUID(), ...parsed.data, createdAt: new Date().toISOString() };
  try {
    db.prepare(`
      INSERT INTO events (id, event_code, name, venue, category, starts_at, price, available_seats, created_at)
      VALUES (@id, @eventCode, @name, @venue, @category, @startsAt, @price, @availableSeats, @createdAt)
    `).run(event);
    return res.status(201).json({ event });
  } catch (error) {
    if (isUniqueConstraint(error)) return respondError(res, 409, "An event with this event code already exists.");
    throw error;
  }
});

app.put("/api/events/:id", authenticate, requireAdmin, (req, res) => {
  const parsed = eventInput.partial().safeParse(req.body);
  if (!parsed.success || Object.keys(parsed.data ?? {}).length === 0) {
    return respondError(res, 400, parsed.success ? "Provide at least one event field to update." : parsed.error.issues[0]?.message ?? "Invalid event details.");
  }
  const current = db.prepare(`SELECT ${eventColumns} FROM events WHERE id = ?`).get(req.params.id) as EventRecord | undefined;
  if (!current) return respondError(res, 404, "Event not found.");
  const updated = { ...current, ...parsed.data };
  try {
    db.prepare(`
      UPDATE events
      SET event_code = @eventCode, name = @name, venue = @venue, category = @category,
          starts_at = @startsAt, price = @price, available_seats = @availableSeats
      WHERE id = @id
    `).run(updated);
    return res.json({ event: updated });
  } catch (error) {
    if (isUniqueConstraint(error)) return respondError(res, 409, "An event with this event code already exists.");
    throw error;
  }
});

app.delete("/api/events/:id", authenticate, requireAdmin, (req, res) => {
  try {
    const result = db.prepare("DELETE FROM events WHERE id = ?").run(req.params.id);
    if (result.changes === 0) return respondError(res, 404, "Event not found.");
    return res.status(204).end();
  } catch (error) {
    if (error instanceof Error && error.message.includes("FOREIGN KEY constraint failed")) {
      return respondError(res, 409, "Events with booking history cannot be deleted.");
    }
    throw error;
  }
});

app.post("/api/events/:id/add-seats", authenticate, requireAdmin, (req, res) => {
  const parsed = z.object({ seats: z.number().int().min(1).max(1000000) }).safeParse(req.body);
  if (!parsed.success) return respondError(res, 400, parsed.error.issues[0]?.message ?? "Seats must be a positive whole number.");
  const result = db.prepare(`
    UPDATE events SET available_seats = available_seats + ? WHERE id = ?
  `).run(parsed.data.seats, req.params.id);
  if (result.changes === 0) return respondError(res, 404, "Event not found.");
  const event = db.prepare(`SELECT ${eventColumns} FROM events WHERE id = ?`).get(req.params.id);
  return res.json({ event });
});

app.post("/api/events/:id/book", authenticate, (req: AuthRequest, res) => {
  const parsed = z.object({ tickets: z.number().int().min(1).max(1000) }).safeParse(req.body);
  if (!parsed.success) return respondError(res, 400, parsed.error.issues[0]?.message ?? "Tickets must be a whole number of at least one.");
  const event = db.prepare(`SELECT ${eventColumns} FROM events WHERE id = ?`).get(req.params.id) as EventRecord | undefined;
  if (!event) return respondError(res, 404, "Event not found.");
  if (new Date(event.startsAt).getTime() <= Date.now()) return respondError(res, 409, "This event has already started and cannot be booked.");

  const booking = {
    id: randomUUID(),
    userId: req.user!.id,
    eventId: event.id,
    tickets: parsed.data.tickets,
    totalPrice: Math.round(event.price * parsed.data.tickets * 100) / 100,
    status: "confirmed",
    bookedAt: new Date().toISOString()
  };
  const book = db.transaction(() => {
    const inventory = db.prepare(`
      UPDATE events SET available_seats = available_seats - ?
      WHERE id = ? AND available_seats >= ?
    `).run(booking.tickets, event.id, booking.tickets);
    if (inventory.changes === 0) return false;
    db.prepare(`
      INSERT INTO bookings (id, user_id, event_id, tickets, total_price, status, booked_at)
      VALUES (@id, @userId, @eventId, @tickets, @totalPrice, @status, @bookedAt)
    `).run(booking);
    return true;
  });
  if (!book()) return respondError(res, 409, "Not enough seats are available for this booking.");
  return res.status(201).json({ booking });
});

app.get("/api/bookings/me", authenticate, (req: AuthRequest, res) => {
  const bookings = db.prepare(`
    SELECT b.id, b.event_id AS eventId, b.tickets, b.total_price AS totalPrice,
           b.status, b.booked_at AS bookedAt, b.cancelled_at AS cancelledAt,
           e.event_code AS eventCode, e.name AS eventName, e.venue, e.category,
           e.starts_at AS startsAt
    FROM bookings b
    JOIN events e ON e.id = b.event_id
    WHERE b.user_id = ?
    ORDER BY b.booked_at DESC
  `).all(req.user!.id);
  return res.json({ bookings });
});

app.post("/api/bookings/:id/cancel", authenticate, (req: AuthRequest, res) => {
  const booking = db.prepare(`
    SELECT id, user_id AS userId, event_id AS eventId, tickets, status
    FROM bookings WHERE id = ?
  `).get(req.params.id) as ({ id: string; userId: string; eventId: string; tickets: number; status: string } | undefined);
  if (!booking) return respondError(res, 404, "Booking not found.");
  if (booking.userId !== req.user!.id) return respondError(res, 403, "You can only cancel your own bookings.");
  if (booking.status !== "confirmed") return respondError(res, 409, "This booking has already been cancelled.");

  const event = db.prepare("SELECT starts_at AS startsAt FROM events WHERE id = ?")
    .get(booking.eventId) as { startsAt: string } | undefined;
  if (!event || new Date(event.startsAt).getTime() <= Date.now()) {
    return respondError(res, 409, "Bookings can only be cancelled before the event starts.");
  }
  const cancel = db.transaction(() => {
    const result = db.prepare(`
      UPDATE bookings SET status = 'cancelled', cancelled_at = ?
      WHERE id = ? AND user_id = ? AND status = 'confirmed'
    `).run(new Date().toISOString(), booking.id, req.user!.id);
    if (result.changes === 0) return false;
    db.prepare("UPDATE events SET available_seats = available_seats + ? WHERE id = ?")
      .run(booking.tickets, booking.eventId);
    return true;
  });
  if (!cancel()) return respondError(res, 409, "This booking has already been cancelled.");
  return res.json({ message: "Booking cancelled and seats returned." });
});

app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (error instanceof ZodError) return respondError(res, 400, error.issues[0]?.message ?? "Invalid request.");
  if (error instanceof SyntaxError) return respondError(res, 400, "Request body must contain valid JSON.");
  console.error("Unhandled API error:", error);
  return respondError(res, 500, "An unexpected server error occurred.");
});

export { app };
