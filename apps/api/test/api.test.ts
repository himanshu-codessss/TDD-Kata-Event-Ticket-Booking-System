import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import supertest from "supertest";
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const databasePath = join(tmpdir(), `afterglow-test-${process.pid}.sqlite`);
process.env.DATABASE_PATH = databasePath;
process.env.JWT_SECRET = "test-only-secret-with-enough-length";

const { app } = await import("../src/app.js");
const { db } = await import("../src/database.js");
const request = supertest(app);

let attendeeToken: string;
let adminToken: string;

const futureDate = (days = 10) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  date.setHours(19, 30, 0, 0);
  return date.toISOString();
};

const eventDetails = (overrides: Record<string, unknown> = {}) => ({
  eventCode: `EVT-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
  name: "Midnight in Bloom",
  venue: "The Glasshouse, London",
  category: "concert",
  startsAt: futureDate(),
  price: 42.5,
  availableSeats: 10,
  ...overrides
});

beforeAll(async () => {
  await request.post("/api/auth/register").send({
    name: "Alex Morgan",
    email: "alex@example.com",
    password: "passphrase-123"
  }).expect(201);
  const attendee = await request.post("/api/auth/login").send({
    email: "alex@example.com",
    password: "passphrase-123"
  }).expect(200);
  attendeeToken = attendee.body.token;

  const admin = await request.post("/api/auth/login").send({
    email: "admin@afterglow.local",
    password: "AfterglowDemo123!"
  }).expect(200);
  adminToken = admin.body.token;
});

beforeEach(() => {
  db.prepare("DELETE FROM bookings").run();
  db.prepare("DELETE FROM events").run();
});

afterAll(() => {
  db.close();
  rmSync(databasePath, { force: true });
});

describe("authentication and event management", () => {
  it("rejects duplicate accounts and invalid credentials", async () => {
    await request.post("/api/auth/register").send({
      name: "Alex Morgan",
      email: "alex@example.com",
      password: "passphrase-123"
    }).expect(409);

    await request.post("/api/auth/login").send({
      email: "alex@example.com",
      password: "incorrect-password"
    }).expect(401);
  });

  it("requires an admin token to create an event and rejects duplicate event codes", async () => {
    await request.post("/api/events").send(eventDetails()).expect(401);
    const payload = eventDetails({ eventCode: "UNIQUE-001" });
    await request.post("/api/events").set("Authorization", `Bearer ${adminToken}`).send(payload).expect(201);
    const duplicate = await request.post("/api/events")
      .set("Authorization", `Bearer ${adminToken}`)
      .send(eventDetails({ eventCode: "UNIQUE-001" }))
      .expect(409);
    expect(duplicate.body.error).toMatch(/event code/i);
  });

  it("updates event details, rejects duplicate codes on update, and preserves booked event history", async () => {
    const first = await request.post("/api/events").set("Authorization", `Bearer ${adminToken}`)
      .send(eventDetails({ eventCode: "EDIT-001" })).expect(201);
    const second = await request.post("/api/events").set("Authorization", `Bearer ${adminToken}`)
      .send(eventDetails({ eventCode: "EDIT-002" })).expect(201);

    await request.put(`/api/events/${second.body.event.id}`).set("Authorization", `Bearer ${adminToken}`)
      .send({ eventCode: "EDIT-001" }).expect(409);
    await request.put(`/api/events/${second.body.event.id}`).set("Authorization", `Bearer ${adminToken}`)
      .send({ name: "A new name" }).expect(200);
    expect((await request.get("/api/events")).body.events.find((event: Event) => event.id === second.body.event.id).name)
      .toBe("A new name");

    await request.post(`/api/events/${first.body.event.id}/book`)
      .set("Authorization", `Bearer ${attendeeToken}`).send({ tickets: 1 }).expect(201);
    await request.delete(`/api/events/${first.body.event.id}`)
      .set("Authorization", `Bearer ${adminToken}`).expect(409);
    await request.delete(`/api/events/${second.body.event.id}`)
      .set("Authorization", `Bearer ${adminToken}`).expect(204);
  });

  it("lists upcoming events and filters by search query and price", async () => {
    await request.post("/api/events").set("Authorization", `Bearer ${adminToken}`)
      .send(eventDetails({ name: "Jazz Under Stars", category: "concert", price: 25 })).expect(201);
    await request.post("/api/events").set("Authorization", `Bearer ${adminToken}`)
      .send(eventDetails({ name: "Design Futures", category: "conference", price: 90 })).expect(201);

    const response = await request.get("/api/events/search?q=jazz&maxPrice=30").expect(200);
    expect(response.body.events).toHaveLength(1);
    expect(response.body.events[0].name).toBe("Jazz Under Stars");

    const filtered = await request.get(`/api/events/search?category=conference&minPrice=80&from=${encodeURIComponent(futureDate(1))}&to=${encodeURIComponent(futureDate(40))}`).expect(200);
    expect(filtered.body.events).toHaveLength(1);
    expect(filtered.body.events[0].name).toBe("Design Futures");
  });
});

describe("booking business rules", () => {
  it("books tickets, records the price at booking time, and rejects invalid quantities without changing inventory", async () => {
    const created = await request.post("/api/events").set("Authorization", `Bearer ${adminToken}`)
      .send(eventDetails({ availableSeats: 3, price: 19.99 })).expect(201);
    const id = created.body.event.id;

    await request.post(`/api/events/${id}/book`).set("Authorization", `Bearer ${attendeeToken}`)
      .send({ tickets: 0 }).expect(400);
    await request.post(`/api/events/${id}/book`).set("Authorization", `Bearer ${attendeeToken}`)
      .send({ tickets: 4 }).expect(409);
    expect((await request.get("/api/events")).body.events[0].availableSeats).toBe(3);

    const booking = await request.post(`/api/events/${id}/book`)
      .set("Authorization", `Bearer ${attendeeToken}`).send({ tickets: 2 }).expect(201);
    expect(booking.body.booking.totalPrice).toBe(39.98);
    expect(booking.body.booking.status).toBe("confirmed");
    expect((await request.get("/api/events")).body.events[0].availableSeats).toBe(1);
  });

  it("restores seats on cancellation, prevents repeat cancellation, and enforces ownership", async () => {
    const event = await request.post("/api/events").set("Authorization", `Bearer ${adminToken}`)
      .send(eventDetails({ availableSeats: 4 })).expect(201);
    const booking = await request.post(`/api/events/${event.body.event.id}/book`)
      .set("Authorization", `Bearer ${attendeeToken}`).send({ tickets: 2 }).expect(201);
    const bookingId = booking.body.booking.id;

    await request.post(`/api/bookings/${bookingId}/cancel`).expect(401);
    await request.post(`/api/auth/register`).send({
      name: "Sam Lee",
      email: "sam@example.com",
      password: "passphrase-123"
    }).expect(201);
    const other = await request.post("/api/auth/login").send({
      email: "sam@example.com",
      password: "passphrase-123"
    }).expect(200);
    await request.post(`/api/bookings/${bookingId}/cancel`)
      .set("Authorization", `Bearer ${other.body.token}`).expect(403);

    await request.post(`/api/bookings/${bookingId}/cancel`)
      .set("Authorization", `Bearer ${attendeeToken}`).expect(200);
    await request.post(`/api/bookings/${bookingId}/cancel`)
      .set("Authorization", `Bearer ${attendeeToken}`).expect(409);
    expect((await request.get("/api/events")).body.events[0].availableSeats).toBe(4);
    const mine = await request.get("/api/bookings/me")
      .set("Authorization", `Bearer ${attendeeToken}`).expect(200);
    expect(mine.body.bookings[0].status).toBe("cancelled");
  });

  it("rejects booking past events and restricts seat management to admins", async () => {
    const event = await request.post("/api/events").set("Authorization", `Bearer ${adminToken}`)
      .send(eventDetails({ startsAt: "2000-01-01T10:00:00.000Z" })).expect(201);
    await request.post(`/api/events/${event.body.event.id}/book`)
      .set("Authorization", `Bearer ${attendeeToken}`).send({ tickets: 1 }).expect(409);

    const future = await request.post("/api/events").set("Authorization", `Bearer ${adminToken}`)
      .send(eventDetails()).expect(201);
    await request.post(`/api/events/${future.body.event.id}/add-seats`)
      .set("Authorization", `Bearer ${attendeeToken}`).send({ seats: 5 }).expect(403);
    await request.post(`/api/events/${future.body.event.id}/add-seats`)
      .set("Authorization", `Bearer ${adminToken}`).send({ seats: 5 }).expect(200);
  });

  it("does not restore seats when a cancellation is attempted after the event starts", async () => {
    const event = await request.post("/api/events").set("Authorization", `Bearer ${adminToken}`)
      .send(eventDetails({ availableSeats: 2 })).expect(201);
    const booking = await request.post(`/api/events/${event.body.event.id}/book`)
      .set("Authorization", `Bearer ${attendeeToken}`).send({ tickets: 1 }).expect(201);

    db.prepare("UPDATE events SET starts_at = ? WHERE id = ?").run("2000-01-01T10:00:00.000Z", event.body.event.id);
    await request.post(`/api/bookings/${booking.body.booking.id}/cancel`)
      .set("Authorization", `Bearer ${attendeeToken}`).expect(409);
    expect(db.prepare("SELECT available_seats AS seats FROM events WHERE id = ?").get(event.body.event.id))
      .toEqual({ seats: 1 });
  });
});
