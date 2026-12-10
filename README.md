# Afterglow — Event Ticket Booking

**Good plans. Better memories.** Afterglow is a full-stack event discovery and ticket booking app built around an editorial, dark-mode visual identity. Browse a curated line-up, filter events, reserve seats, and keep track of upcoming plans. Organisers get a separate studio for managing events and inventory.

![Afterglow event discovery page](./screenshots/event-discovery.png)

![Afterglow responsive mobile layout](./screenshots/event-discovery-mobile.png)

## What’s inside

- **A considered, responsive experience** — mobile-friendly event discovery, category and text search, price filtering, event details, booking and ticket management.
- **Motion with intent** — animated ambient lighting, editorial hero and marquee, reveal-on-scroll sections, and tactile hover states; operating-system reduced-motion preferences are respected.
- **Complete account flows** — registration and login with signed, expiring JWTs; users can only see and cancel their own bookings.
- **An organiser studio** — admins can create, edit, and delete events, prevent duplicate event codes, and add inventory.
- **Reliable booking rules** — validated ticket quantities, atomic seat decrement/restore, booking-time price snapshots, event-start cutoffs, and explicit error responses.
- **Persistent storage** — SQLite database on disk (not an in-memory application database), created and seeded on first run.
- **Meaningful API tests** — integration coverage for authentication, access control, search, inventory, booking, cancellation, and event management.

## Run locally

### Requirements

- Node.js 20 or newer
- npm 10 or newer

### Setup

From the project root:

```powershell
npm install
Copy-Item apps\api\.env.example apps\api\.env
Copy-Item apps\web\.env.example apps\web\.env.local
```

Set a unique, long `JWT_SECRET` in `apps\api\.env` before using this outside a local demo. The default example is only a placeholder.

Start the API and frontend together:

```powershell
npm run dev
```

- Web app: <http://localhost:5173>
- API: <http://localhost:4000>
- Health check: <http://localhost:4000/api/health>

The API creates `apps\api\data\afterglow.sqlite` and seeds six sample events plus a demo administrator the first time it starts. The database file is git-ignored and retains events, accounts, bookings, and inventory across restarts.

### Demo administrator

- Email: `admin@afterglow.local`
- Password: `AfterglowDemo123!`

Use the **Studio** control after signing in to manage events and seats. Replace/remove this demo account and password before any deployment.

### Useful commands

```powershell
npm run test
npm run build
npm run dev --workspace=@afterglow/api
npm run dev --workspace=@afterglow/web
```

`npm run test` runs the API integration suite. `npm run build` type-checks and builds both workspaces.

## API overview

All routes are prefixed with `/api`. Protected routes use `Authorization: Bearer <token>`. Event dates are ISO 8601 timestamps.

| Method | Route | Access | Purpose |
|---|---|---|---|
| `POST` | `/auth/register` | Public | Create an attendee account |
| `POST` | `/auth/login` | Public | Sign in and receive a JWT |
| `GET` | `/events` | Public | List upcoming events |
| `GET` | `/events/search` | Public | Filter by `q`, `category`, `from`, `to`, `minPrice`, `maxPrice` |
| `POST` | `/events` | Admin | Create an event |
| `PUT` | `/events/:id` | Admin | Update event details |
| `DELETE` | `/events/:id` | Admin | Delete an event without booking history |
| `POST` | `/events/:id/book` | Attendee | Reserve `{ "tickets": 2 }` |
| `POST` | `/events/:id/add-seats` | Admin | Add `{ "seats": 50 }` |
| `GET` | `/bookings/me` | Attendee | List the signed-in user’s bookings |
| `POST` | `/bookings/:id/cancel` | Owner | Cancel before the event starts |

### Rules enforced by the API

- Event codes are unique, case-insensitively; duplicate create/update attempts return `409`.
- Ticket counts must be whole numbers of at least one, and cannot exceed available seats. Booking inventory changes and record creation run in one SQLite transaction.
- Past events cannot be booked. A cancellation is allowed only for the owner, while the event is still upcoming, and only once.
- Cancellation updates booking status and returns the seats in one transaction. Events with booking history cannot be deleted, preserving ticket records.
- Each booking stores the ticket count, confirmed/cancelled status, booking time, and total calculated from the ticket price at the time of booking.
- Request bodies and search filters are validated; errors are returned as `{ "error": "..." }` with an appropriate HTTP status.

## Project structure

```text
apps/
  api/
    src/app.ts          Express routes, validation, authentication, and business rules
    src/database.ts     SQLite schema, indexes, and local demo seed
    test/api.test.ts    API integration tests
  web/
    src/App.tsx         React SPA, booking flows, and admin studio
    src/api.ts          Typed API client and frontend models
    src/styles.css      Responsive theme and component styling
screenshots/
prompts/
```

## Test report

Run `npm test` from the root. The API suite uses a temporary SQLite file so test runs do not alter the local demo database.

Latest local verification:

```text
API integration tests: 8 passed
Production builds: API TypeScript build passed; React/Vite build passed
Dependency audit: 0 vulnerabilities
Browser smoke checks: registration → booking → cancellation with seat restoration; search filters; admin event create/edit/add-seats/delete
```

## My AI Usage

I used **GitHub Copilot in VS Code (Copilot SDK)** as an AI coding assistant during this assessment. I asked it to help turn the requirements into an API and data model, draft the initial test-first backend coverage, implement the booking and authentication flows, and build the React interface. I also used it to diagnose TypeScript/build and dependency-audit findings and to prepare the setup and API documentation.

AI accelerated the initial implementation and helped surface edge cases such as duplicate event codes, cancellation ownership, inventory consistency, and event-start cutoffs. I checked the generated changes against the requirements, ran the automated tests and production build, and exercised the customer booking/cancellation path in a browser. AI output still needs careful review: the tests and explicit business rules were useful checks, not a substitute for understanding or explaining the code.

### Conversation history

The assessment chat is represented in `prompts/Copilot-Session.txt`. This environment did not provide an unbounded raw chat-export operation; the available session-history view truncates long messages. Before submitting, export the complete original conversation from Copilot in VS Code and replace/append the file if the IDE offers the full transcript. Do not present a partial transcript as a complete tool export.

## Git and submission

This is a fresh local repository for the kata. The commit sequence documents the test-first specification and implementation. Each AI-assisted commit includes a Copilot co-author trailer. To share privately as a Git bundle after committing:

```powershell
git bundle create afterglow-event-booking.bundle --all
git bundle verify afterglow-event-booking.bundle
```

To publish publicly, create a new public GitHub repository and push this repository’s branch. No deployment is configured; the app is ready to deploy once production secrets, database hosting/persistence, and an HTTPS origin are configured.
