export const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:4000/api";

export type User = {
  id: string;
  name: string;
  email: string;
  role: "user" | "admin";
};

export type EventItem = {
  id: string;
  eventCode: string;
  name: string;
  venue: string;
  category: string;
  startsAt: string;
  price: number;
  availableSeats: number;
};

export type Booking = {
  id: string;
  eventId: string;
  eventCode: string;
  eventName: string;
  venue: string;
  category: string;
  startsAt: string;
  tickets: number;
  totalPrice: number;
  status: "confirmed" | "cancelled";
  bookedAt: string;
};

export async function api<T>(path: string, options: RequestInit = {}, token?: string | null): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const response = await fetch(`${API_URL}${path}`, { ...options, headers });
  if (response.status === 204) return undefined as T;
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof payload.error === "string" ? payload.error : "Something went wrong. Please try again.");
  }
  return payload as T;
}
