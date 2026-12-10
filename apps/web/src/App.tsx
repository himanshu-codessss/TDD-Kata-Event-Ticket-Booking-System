import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  ArrowDownRight, ArrowRight, ArrowUpRight, CalendarDays, Check, ChevronDown,
  Clock3, Compass, LogOut, MapPin, Menu, Plus, Search, ShieldCheck,
  SlidersHorizontal, Sparkles, Ticket, X
} from "lucide-react";
import { api, type Booking, type EventItem, type User } from "./api";

type Page = "discover" | "bookings";
type AuthMode = "login" | "register";
type EventPayload = Omit<EventItem, "id">;

const categories = ["All events", "Concert", "Conference", "Sports", "Theatre", "Comedy", "Nightlife"];
const photos: Record<string, string> = {
  concert: "photo-1501386761578-eac5c94b800a",
  conference: "photo-1540575467063-178a50c2df87",
  sports: "photo-1461896836934-ffe607ba8211",
  theatre: "photo-1503095396549-807759245b35",
  comedy: "photo-1527224857830-43a7acc85260",
  nightlife: "photo-1514525253161-7a46d19cd819",
  other: "photo-1492684223066-81342ee5ff30"
};
const imageUrl = (category: string, width = 900) =>
  `https://images.unsplash.com/${photos[category] ?? photos.other}?auto=format&fit=crop&w=${width}&q=85`;

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short" }).format(new Date(value));
}

function formatTime(value: string) {
  return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" }).format(new Date(value));
}

function currency(value: number) {
  return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 2 }).format(value);
}

function App() {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem("afterglow-token"));
  const [user, setUser] = useState<User | null>(() => {
    try {
      const saved = localStorage.getItem("afterglow-user");
      return saved ? JSON.parse(saved) as User : null;
    } catch {
      return null;
    }
  });
  const [page, setPage] = useState<Page>("discover");
  const [events, setEvents] = useState<EventItem[]>([]);
  const [adminEvents, setAdminEvents] = useState<EventItem[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All events");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [authMode, setAuthMode] = useState<AuthMode | null>(null);
  const [bookingEvent, setBookingEvent] = useState<EventItem | null>(null);
  const [adminOpen, setAdminOpen] = useState(false);
  const [toast, setToast] = useState("");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const filterQuery = useMemo(() => {
    const params = new URLSearchParams();
    if (search.trim()) params.set("q", search.trim());
    if (category !== "All events") params.set("category", category.toLowerCase());
    if (minPrice) params.set("minPrice", minPrice);
    if (maxPrice) params.set("maxPrice", maxPrice);
    if (dateFrom) params.set("from", new Date(`${dateFrom}T00:00:00`).toISOString());
    if (dateTo) params.set("to", new Date(`${dateTo}T23:59:59.999`).toISOString());
    return params.toString();
  }, [search, category, minPrice, maxPrice, dateFrom, dateTo]);

  const loadEvents = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await api<{ events: EventItem[] }>(
        `/events${filterQuery ? `/search?${filterQuery}` : ""}`
      );
      setEvents(result.events);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to load events.");
    } finally {
      setLoading(false);
    }
  }, [filterQuery]);

  const loadBookings = useCallback(async () => {
    if (!token) {
      setBookings([]);
      return;
    }
    try {
      const result = await api<{ bookings: Booking[] }>("/bookings/me", {}, token);
      setBookings(result.bookings);
    } catch (requestError) {
      showToast(requestError instanceof Error ? requestError.message : "Unable to load your bookings.");
    }
  }, [token]);

  const loadAdminEvents = useCallback(async () => {
    if (!token) return;
    try {
      const result = await api<{ events: EventItem[] }>("/events", {}, token);
      setAdminEvents(result.events);
    } catch (requestError) {
      showToast(requestError instanceof Error ? requestError.message : "Unable to load events for the studio.");
    }
  }, [token]);

  useEffect(() => {
    const timeout = window.setTimeout(() => void loadEvents(), 180);
    return () => window.clearTimeout(timeout);
  }, [loadEvents]);

  useEffect(() => {
    if (page === "bookings") void loadBookings();
  }, [page, loadBookings]);

  useEffect(() => {
    const targets = document.querySelectorAll<HTMLElement>(".scroll-reveal:not(.is-visible)");
    if (typeof IntersectionObserver === "undefined") {
      targets.forEach((target) => target.classList.add("is-visible"));
      return;
    }

    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting && entry.target instanceof HTMLElement) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -24px 0px" });

    targets.forEach((target) => observer.observe(target));
    return () => observer.disconnect();
  }, [events.length, loading, page]);

  function showToast(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(""), 3800);
  }

  function saveSession(nextToken: string, nextUser: User) {
    localStorage.setItem("afterglow-token", nextToken);
    localStorage.setItem("afterglow-user", JSON.stringify(nextUser));
    setToken(nextToken);
    setUser(nextUser);
    setAuthMode(null);
    showToast(`Welcome${nextUser.name ? `, ${nextUser.name.split(" ")[0]}` : ""}. You're on the list.`);
  }

  function signOut() {
    localStorage.removeItem("afterglow-token");
    localStorage.removeItem("afterglow-user");
    setToken(null);
    setUser(null);
    setPage("discover");
    setBookings([]);
    showToast("You've been signed out.");
  }

  async function submitBooking(tickets: number) {
    if (!bookingEvent) return;
    if (!token) {
      setAuthMode("login");
      showToast("Sign in to save your spot.");
      return;
    }
    try {
      await api(`/events/${bookingEvent.id}/book`, {
        method: "POST",
        body: JSON.stringify({ tickets })
      }, token);
      setBookingEvent(null);
      showToast("It's yours. Your tickets are confirmed.");
      await Promise.all([loadEvents(), loadBookings()]);
    } catch (requestError) {
      showToast(requestError instanceof Error ? requestError.message : "We couldn't complete your booking.");
      await loadEvents();
    }
  }

  async function cancelBooking(booking: Booking) {
    if (!token) return;
    try {
      await api(`/bookings/${booking.id}/cancel`, { method: "POST" }, token);
      showToast("Booking cancelled. Your seats are back on sale.");
      await Promise.all([loadBookings(), loadEvents()]);
    } catch (requestError) {
      showToast(requestError instanceof Error ? requestError.message : "Unable to cancel this booking.");
    }
  }

  const canBook = (event: EventItem) =>
    event.availableSeats > 0 && new Date(event.startsAt).getTime() > Date.now();

  return (
    <div className="app-shell min-h-screen">
      <header className="topbar">
        <a className="brand" href="#" onClick={(event) => { event.preventDefault(); setPage("discover"); }}>
          <span className="brand-mark"><span /></span>
          <span>afterglow<span className="brand-period">.</span></span>
        </a>
        <button className="mobile-menu" onClick={() => setMobileNavOpen((open) => !open)} aria-label="Toggle navigation">
          {mobileNavOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
        <nav className={`main-nav ${mobileNavOpen ? "nav-open" : ""}`}>
          <button className={page === "discover" ? "nav-link active" : "nav-link"} onClick={() => { setPage("discover"); setMobileNavOpen(false); }}>
            Discover
          </button>
          {user && (
            <button className={page === "bookings" ? "nav-link active" : "nav-link"} onClick={() => { setPage("bookings"); setMobileNavOpen(false); }}>
              My tickets
            </button>
          )}
          <a className="nav-link subtle-link" href="#about" onClick={() => setMobileNavOpen(false)}>Our story</a>
        </nav>
        <div className="topbar-actions">
          {user?.role === "admin" && (
            <button className="admin-pill" onClick={() => { setAdminOpen(true); void loadAdminEvents(); }}><ShieldCheck size={14} /> Studio</button>
          )}
          {user ? (
            <div className="account-menu">
              <button className="avatar-button" onClick={() => setPage("bookings")} title={user.name}>
                <span className="avatar">{user.name.slice(0, 1).toUpperCase()}</span>
                <span className="account-name">{user.name.split(" ")[0]}</span>
                <ChevronDown size={14} />
              </button>
              <button className="icon-button logout-button" onClick={signOut} aria-label="Sign out"><LogOut size={17} /></button>
            </div>
          ) : (
            <>
              <button className="sign-in-link" onClick={() => setAuthMode("login")}>Sign in</button>
              <button className="button button-small button-light" onClick={() => setAuthMode("register")}>
                Get started <ArrowUpRight size={15} />
              </button>
            </>
          )}
        </div>
      </header>

      <main>
        {page === "discover" ? (
          <>
            <section className="hero">
              <div className="hero-copy">
                <div className="eyebrow"><span className="eyebrow-dot" /> THE CITY, A LITTLE CLOSER</div>
                <h1>Make room<br />for <span>the feeling.</span></h1>
                <p className="hero-description">The kind of nights you talk about for years. Find your people, find your thing, and be there when it happens.</p>
                <div className="hero-actions">
                  <a className="button button-primary" href="#events">Find your next thing <ArrowRight size={17} /></a>
                  <div className="attendee-proof"><Sparkles size={15} /><span>Thoughtful picks, <strong>real memories.</strong></span></div>
                </div>
                <div className="hero-note"><Sparkles size={14} /> A good plan, waiting to happen.</div>
              </div>
              <div className="hero-visual">
                <div className="hero-image" role="img" aria-label="A concert crowd at a live music show" />
                <div className="hero-image-shade" />
                <div className="image-topline"><span>THE WEEKEND EDIT</span><span className="live-dot" /> LIVE PICKS</div>
                <div className="hero-float-card">
                  <div className="float-card-icon"><CalendarDays size={17} /></div>
                  <div><small>YOUR NEXT NIGHT OUT</small><strong>Starts right here.</strong></div>
                  <ArrowUpRight className="float-arrow" size={17} />
                </div>
                <div className="image-caption">
                  <span className="caption-line" />
                  <span>London after dark <span className="caption-muted">· No. 01</span></span>
                </div>
                <span className="visual-index">01 — 06</span>
              </div>
              <div className="hero-decoration">A</div>
            </section>

            <section className="trust-strip scroll-reveal" aria-label="Our promise">
              <span><Check size={15} /> Real events, real people</span>
              <span><Check size={15} /> Booking in a few clicks</span>
              <span><Check size={15} /> Your next story starts here</span>
              <span className="strip-aside">GOOD PLANS. BETTER MEMORIES.</span>
            </section>

            <div className="city-ticker" aria-label="Find your people, stay for the music, make a night of it">
              <div className="ticker-track" aria-hidden="true">
                <span>FIND YOUR PEOPLE</span><Sparkles size={13} /><span>STAY FOR THE MUSIC</span><Sparkles size={13} /><span>MAKE A NIGHT OF IT</span><Sparkles size={13} /><span>FIND YOUR PEOPLE</span><Sparkles size={13} /><span>STAY FOR THE MUSIC</span><Sparkles size={13} /><span>MAKE A NIGHT OF IT</span><Sparkles size={13} />
              </div>
            </div>

            <section className="events-section" id="events">
              <div className="section-heading scroll-reveal">
                <div>
                  <div className="eyebrow section-eyebrow"><span className="eyebrow-dot" /> AROUND THE CORNER</div>
                  <h2>Find your people.</h2>
                  <p className="section-subtitle">A few things we think you’ll love.</p>
                </div>
                <a className="text-link" href="#all-events">Explore all events <ArrowDownRight size={16} /></a>
              </div>
              <div className="featured-collection scroll-reveal">
                <div className="collection-note"><Compass size={16} /><span>CURATED FOR YOUR CITY</span></div>
                <span className="collection-count">{events.length.toString().padStart(2, "0")} <span>GOOD PLANS</span></span>
              </div>
              <div className="filter-toolbar scroll-reveal" id="all-events">
                <label className="search-field">
                  <Search size={17} />
                  <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Artist, event or venue" aria-label="Search events" />
                  {search && <button className="clear-search" onClick={() => setSearch("")} aria-label="Clear search"><X size={14} /></button>}
                </label>
                <div className="category-list">
                  {categories.map((item) => (
                    <button key={item} className={category === item ? "category-chip selected" : "category-chip"} onClick={() => setCategory(item)}>
                      {item}
                    </button>
                  ))}
                </div>
                <label className="price-filter"><SlidersHorizontal size={15} />
                  <span>Under</span>
                  <span className="currency-sign">£</span>
                  <input type="number" min="0" value={maxPrice} onChange={(event) => setMaxPrice(event.target.value)} placeholder="Any" aria-label="Maximum ticket price" />
                </label>
                <details className="advanced-filter">
                  <summary><SlidersHorizontal size={14} /> Dates & price</summary>
                  <div className="advanced-filter-panel">
                    <label>From<input type="date" value={dateFrom} max={dateTo || undefined} onChange={(event) => setDateFrom(event.target.value)} /></label>
                    <label>To<input type="date" value={dateTo} min={dateFrom || undefined} onChange={(event) => setDateTo(event.target.value)} /></label>
                    <label>Minimum ticket (£)<input type="number" min="0" value={minPrice} onChange={(event) => setMinPrice(event.target.value)} placeholder="Any" /></label>
                  </div>
                </details>
              </div>
              {error && <div className="state-message error-message">{error} <button onClick={() => void loadEvents()}>Try again</button></div>}
              {loading ? (
                <div className="event-grid">
                  {[0, 1, 2].map((item) => <div className="event-skeleton" key={item}><div /><span /><span /></div>)}
                </div>
              ) : events.length ? (
                <div className="event-grid">
                  {events.map((event, index) => (
                    <EventCard key={event.id} event={event} index={index} onBook={() => setBookingEvent(event)} canBook={canBook(event)} />
                  ))}
                </div>
              ) : (
                <div className="empty-events">
                  <div className="empty-icon"><Search size={21} /></div>
                  <h3>No plans found. Yet.</h3>
                  <p>Try a different search or open up your filters. The good stuff is out there.</p>
                  <button className="text-link" onClick={() => { setSearch(""); setCategory("All events"); setMinPrice(""); setMaxPrice(""); setDateFrom(""); setDateTo(""); }}>Clear all filters <ArrowRight size={15} /></button>
                </div>
              )}
              <div className="browse-footer"><span>THAT’S THE LINE-UP FOR NOW</span><span className="browse-footer-line" /><span>MADE FOR YOUR MOMENTS</span></div>
            </section>

            <section className="manifesto scroll-reveal" id="about">
              <div className="manifesto-mark"><Sparkles size={21} /></div>
              <div>
                <div className="eyebrow">A LITTLE MORE LIFE, PLEASE</div>
                <h2>Less scrolling.<br /><span>More stories.</span></h2>
              </div>
              <p>We think the best moments don’t happen on a screen. They happen in the crowd, in the conversation, in the “you had to be there.” We’re just here to help you get there.</p>
              <span className="manifesto-scribble">see you out there ↗</span>
            </section>
          </>
        ) : (
          <section className="bookings-page">
            <div className="eyebrow section-eyebrow"><span className="eyebrow-dot" /> YOUR AFTERGLOW</div>
            <div className="bookings-title-row">
              <div><h1>Your plans,<br /><span>all in one place.</span></h1><p>Every ticket is a little promise to yourself.</p></div>
              <div className="booking-stats"><Ticket size={21} /><span><strong>{bookings.filter((booking) => booking.status === "confirmed").length}</strong> upcoming plans</span></div>
            </div>
            {bookings.length ? (
              <div className="booking-list">
                {bookings.map((booking) => {
                  const upcoming = new Date(booking.startsAt).getTime() > Date.now();
                  const canCancel = booking.status === "confirmed" && upcoming;
                  return (
                    <article className={`booking-row ${booking.status === "cancelled" ? "booking-cancelled" : ""}`} key={booking.id}>
                      <div className="booking-date"><strong>{new Intl.DateTimeFormat("en-GB", { day: "2-digit" }).format(new Date(booking.startsAt))}</strong><span>{new Intl.DateTimeFormat("en-GB", { month: "short" }).format(new Date(booking.startsAt)).toUpperCase()}</span></div>
                      <div className="booking-info"><span className="event-category">{booking.category}</span><h2>{booking.eventName}</h2><p><MapPin size={14} /> {booking.venue}</p></div>
                      <div className="booking-meta"><span><Clock3 size={14} /> {formatTime(booking.startsAt)}</span><span><Ticket size={14} /> {booking.tickets} {booking.tickets === 1 ? "ticket" : "tickets"}</span></div>
                      <div className="booking-total"><span>{currency(booking.totalPrice)}</span><small>{booking.status === "cancelled" ? "Cancelled" : "Confirmed"}</small></div>
                      {canCancel ? <button className="cancel-button" onClick={() => void cancelBooking(booking)}>Cancel booking</button> : <span className="booking-status">{booking.status === "cancelled" ? "Cancelled" : "Event passed"}</span>}
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="empty-bookings"><div className="empty-icon"><Ticket size={22} /></div><h2>Your calendar’s looking a little quiet.</h2><p>Let’s change that. Your next favourite night is just around the corner.</p><button className="button button-primary" onClick={() => setPage("discover")}>Discover events <ArrowRight size={16} /></button></div>
            )}
          </section>
        )}
      </main>

      <footer className="footer">
        <a className="brand footer-brand" href="#"><span className="brand-mark"><span /></span><span>afterglow<span className="brand-period">.</span></span></a>
        <span>Good plans. Better memories.</span>
        <span className="footer-right">MADE FOR THE MOMENTS THAT MATTER <span>© 2026 AFTERGLOW</span></span>
      </footer>

      {bookingEvent && <BookingModal event={bookingEvent} onClose={() => setBookingEvent(null)} onConfirm={submitBooking} signedIn={Boolean(user)} />}
      {authMode && <AuthModal mode={authMode} onModeChange={setAuthMode} onClose={() => setAuthMode(null)} onSuccess={saveSession} />}
      {adminOpen && user?.role === "admin" && <AdminModal events={adminEvents} token={token} onClose={() => setAdminOpen(false)} onChanged={() => { void loadEvents(); void loadAdminEvents(); showToast("Your event studio is up to date."); }} />}
      {toast && <div className="toast"><span className="toast-check"><Check size={14} /></span>{toast}</div>}
    </div>
  );
}

function EventCard({ event, index, onBook, canBook }: { event: EventItem; index: number; onBook: () => void; canBook: boolean }) {
  return (
    <article className="event-card scroll-reveal" style={{ transitionDelay: `${Math.min(index * 70, 350)}ms` }}>
      <div className="event-art" style={{ backgroundImage: `linear-gradient(180deg,rgba(0,0,0,.03) 20%,rgba(0,0,0,.68) 100%),url("${imageUrl(event.category)}")` }}>
        <span className="event-category">{event.category}</span>
        <button className="save-event" onClick={onBook} aria-label={`Book ${event.name}`}><ArrowUpRight size={17} /></button>
        <div className="event-date-card"><span>{new Intl.DateTimeFormat("en-GB", { day: "2-digit" }).format(new Date(event.startsAt))}</span><small>{new Intl.DateTimeFormat("en-GB", { month: "short" }).format(new Date(event.startsAt)).toUpperCase()}</small></div>
        <div className="event-art-title"><h3>{event.name}</h3><span><MapPin size={13} /> {event.venue}</span></div>
        <span className="event-art-index">Nº {String(index + 1).padStart(2, "0")}</span>
      </div>
      <div className="event-card-bottom">
        <div className="event-card-detail"><span><Clock3 size={14} /> {formatTime(event.startsAt)}</span><span>{event.availableSeats > 0 ? `${event.availableSeats} spots left` : "Sold out"}</span></div>
        <div className="event-card-action"><div><small>FROM</small><strong>{currency(event.price)}</strong></div>
          <button className="book-button" onClick={onBook} disabled={!canBook}>{canBook ? "Get tickets" : event.availableSeats ? "Started" : "Sold out"} <ArrowRight size={14} /></button>
        </div>
      </div>
    </article>
  );
}

function AuthModal({ mode, onModeChange, onClose, onSuccess }: {
  mode: AuthMode;
  onModeChange: (mode: AuthMode) => void;
  onClose: () => void;
  onSuccess: (token: string, user: User) => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await api<{ token: string; user: User }>(`/auth/${mode === "register" ? "register" : "login"}`, {
        method: "POST",
        body: JSON.stringify(mode === "register" ? { name, email, password } : { email, password })
      });
      onSuccess(result.token, result.user);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to sign in.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="modal auth-modal" role="dialog" aria-modal="true" aria-labelledby="auth-title">
        <button className="modal-close" onClick={onClose} aria-label="Close"><X size={19} /></button>
        <div className="auth-visual"><span className="brand-mark"><span /></span><span className="auth-visual-copy">The best nights<br />start with a <em>yes.</em></span><span className="auth-visual-foot">YOUR CITY IS CALLING ↗</span></div>
        <div className="auth-content">
          <div className="eyebrow"><span className="eyebrow-dot" /> {mode === "login" ? "GOOD TO SEE YOU" : "YOUR NEXT CHAPTER"}</div>
          <h2 id="auth-title">{mode === "login" ? "Welcome back." : "Come on in."}</h2>
          <p>{mode === "login" ? "Your next favourite memory is waiting." : "A little more life is just a few clicks away."}</p>
          <form onSubmit={submit} className="form-stack">
            {mode === "register" && <label>Your name<input value={name} onChange={(event) => setName(event.target.value)} placeholder="Alex Morgan" minLength={2} required autoComplete="name" /></label>}
            <label>Email address<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" required autoComplete="email" /></label>
            <label>Password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder={mode === "register" ? "At least 8 characters" : "Your password"} minLength={mode === "register" ? 8 : 1} required autoComplete={mode === "register" ? "new-password" : "current-password"} /></label>
            {error && <div className="form-error">{error}</div>}
            <button className="button button-primary form-submit" type="submit" disabled={busy}>{busy ? "One moment..." : mode === "login" ? "Sign in" : "Create your account"} <ArrowRight size={16} /></button>
          </form>
          <p className="auth-switch">{mode === "login" ? "New around here?" : "Already have an account?"} <button onClick={() => { onModeChange(mode === "login" ? "register" : "login"); setError(""); }}>{mode === "login" ? "Create an account" : "Sign in"}</button></p>
        </div>
      </section>
    </div>
  );
}

function BookingModal({ event, onClose, onConfirm, signedIn }: {
  event: EventItem;
  onClose: () => void;
  onConfirm: (tickets: number) => void;
  signedIn: boolean;
}) {
  const [tickets, setTickets] = useState(1);
  const maxTickets = Math.min(event.availableSeats, 8);
  return (
    <div className="modal-backdrop" onMouseDown={(click) => { if (click.target === click.currentTarget) onClose(); }}>
      <section className="modal booking-modal" role="dialog" aria-modal="true" aria-labelledby="booking-title">
        <button className="modal-close" onClick={onClose} aria-label="Close"><X size={19} /></button>
        <div className="booking-modal-art" style={{ backgroundImage: `linear-gradient(0deg,rgba(0,0,0,.58),transparent 90%),url("${imageUrl(event.category, 1100)}")` }}>
          <span className="event-category">{event.category}</span>
          <div><span className="eyebrow">YOUR NEXT GOOD NIGHT</span><h2 id="booking-title">{event.name}</h2></div>
        </div>
        <div className="booking-modal-content">
          <div className="booking-modal-detail"><span><CalendarDays size={16} /> {formatDate(event.startsAt)}</span><span><Clock3 size={16} /> {formatTime(event.startsAt)}</span></div>
          <div className="booking-modal-detail"><span><MapPin size={16} /> {event.venue}</span><span>{event.availableSeats} left</span></div>
          <div className="ticket-selector"><span>How many tickets?</span><div className="quantity-control"><button aria-label="Remove one ticket" onClick={() => setTickets((count) => Math.max(1, count - 1))} disabled={tickets <= 1}>−</button><strong>{tickets}</strong><button aria-label="Add one ticket" onClick={() => setTickets((count) => Math.min(maxTickets, count + 1))} disabled={tickets >= maxTickets}>+</button></div></div>
          <div className="booking-price-line"><span>{currency(event.price)} × {tickets}</span><strong>{currency(event.price * tickets)}</strong></div>
          <button className="button button-primary form-submit" onClick={() => onConfirm(tickets)}>{signedIn ? "Confirm your tickets" : "Sign in to continue"} <ArrowRight size={16} /></button>
          <p className="booking-fineprint"><ShieldCheck size={14} /> Secure booking · Cancel before the event starts</p>
        </div>
      </section>
    </div>
  );
}

function AdminModal({ events, token, onClose, onChanged }: {
  events: EventItem[];
  token: string | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [editing, setEditing] = useState<EventItem | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    eventCode: "", name: "", venue: "", category: "concert",
    startsAt: "", price: "", availableSeats: ""
  });

  function clearForm() {
    setEditing(null);
    setError("");
    setForm({ eventCode: "", name: "", venue: "", category: "concert", startsAt: "", price: "", availableSeats: "" });
  }

  function editEvent(event: EventItem) {
    setEditing(event);
    setForm({
      eventCode: event.eventCode,
      name: event.name,
      venue: event.venue,
      category: event.category,
      startsAt: new Date(event.startsAt).toISOString().slice(0, 16),
      price: String(event.price),
      availableSeats: String(event.availableSeats)
    });
    document.querySelector(".admin-form")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function saveEvent(event: FormEvent) {
    event.preventDefault();
    if (!token) return;
    setBusy(true);
    setError("");
    const body: EventPayload = {
      ...form,
      startsAt: new Date(form.startsAt).toISOString(),
      price: Number(form.price),
      availableSeats: Number(form.availableSeats)
    };
    try {
      await api(editing ? `/events/${editing.id}` : "/events", {
        method: editing ? "PUT" : "POST",
        body: JSON.stringify(body)
      }, token);
      clearForm();
      onChanged();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to save event.");
    } finally {
      setBusy(false);
    }
  }

  async function addSeats(event: EventItem) {
    const amount = window.prompt(`How many seats would you like to add to “${event.name}”?`);
    if (amount === null) return;
    const seats = Number(amount);
    if (!Number.isInteger(seats) || seats < 1) {
      setError("Enter a whole number greater than zero.");
      return;
    }
    try {
      await api(`/events/${event.id}/add-seats`, { method: "POST", body: JSON.stringify({ seats }) }, token);
      onChanged();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to add seats.");
    }
  }

  async function deleteEvent(event: EventItem) {
    if (!token || !window.confirm(`Delete “${event.name}”? This cannot be undone.`)) return;
    try {
      await api(`/events/${event.id}`, { method: "DELETE" }, token);
      if (editing?.id === event.id) clearForm();
      onChanged();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to delete event.");
    }
  }

  return (
    <div className="modal-backdrop admin-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="modal admin-modal" role="dialog" aria-modal="true" aria-labelledby="admin-title">
        <div className="admin-header"><div><div className="eyebrow"><span className="eyebrow-dot" /> ADMIN STUDIO</div><h2 id="admin-title">The good stuff<br /><span>starts here.</span></h2></div><button className="modal-close" onClick={onClose} aria-label="Close"><X size={19} /></button></div>
        <div className="admin-content">
          <div className="admin-list-heading"><span>YOUR EVENTS <span className="admin-count">{events.length}</span></span><span>MANAGE THE LINE-UP</span></div>
          {events.length ? <div className="admin-event-list">{events.map((event) => <div className="admin-event-row" key={event.id}>
            <div className="admin-event-date">{formatDate(event.startsAt).split(" ").slice(1).join(" ").toUpperCase()}</div>
            <div className="admin-event-details"><strong>{event.name}</strong><span>{event.venue} · {event.availableSeats} seats</span></div>
            <button className="admin-action" onClick={() => editEvent(event)} aria-label={`Edit ${event.name}`}>Edit</button>
            <button className="admin-action" onClick={() => void addSeats(event)}>+ Seats</button>
            <button className="admin-delete" onClick={() => void deleteEvent(event)} aria-label={`Delete ${event.name}`}><X size={16} /></button>
          </div>)}</div> : <p className="admin-empty">No upcoming events in the line-up right now.</p>}
          <form onSubmit={saveEvent} className="admin-form">
            <div className="admin-form-title"><div><span className="eyebrow">{editing ? "GIVE IT A POLISH" : "ADD SOMETHING GOOD"}</span><h3>{editing ? "Edit event" : "New event"}</h3></div>{editing && <button className="text-link" type="button" onClick={clearForm}>Clear <X size={14} /></button>}</div>
            <div className="admin-fields">
              <label>Event code<input required minLength={2} maxLength={32} value={form.eventCode} onChange={(e) => setForm({ ...form, eventCode: e.target.value })} placeholder="AG-2026-007" /></label>
              <label>Event name<input required minLength={2} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="A night to remember" /></label>
              <label>Venue<input required minLength={2} value={form.venue} onChange={(e) => setForm({ ...form, venue: e.target.value })} placeholder="Venue, city" /></label>
              <label>Category<select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>{categories.slice(1).map((value) => <option value={value.toLowerCase()} key={value}>{value}</option>)}</select></label>
              <label>Date & time<input type="datetime-local" required value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} /></label>
              <label>Ticket price (£)<input type="number" min="0" step="0.01" required value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} placeholder="25.00" /></label>
              <label>Available seats<input type="number" min="0" step="1" required value={form.availableSeats} onChange={(e) => setForm({ ...form, availableSeats: e.target.value })} placeholder="120" /></label>
            </div>
            {error && <div className="form-error">{error}</div>}
            <button className="button button-primary admin-submit" type="submit" disabled={busy}>{busy ? "Saving..." : editing ? "Save changes" : "Add event"} {editing ? <Check size={16} /> : <Plus size={16} />}</button>
          </form>
        </div>
      </section>
    </div>
  );
}

export default App;
