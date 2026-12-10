# Afterglow — Event discovery and ticket booking

**Good plans. Better memories.**

Hello, I’m **Himanshu**, a B.Tech Computer Science and Engineering student at **KL University**. I built Afterglow as a full-stack project to make it easier to find local events, book tickets, and manage event listings.

The app is designed around a simple idea: spend less time searching and more time enjoying the event. You can browse a curated selection, search and filter by category, price, or date, book tickets, and manage your bookings. Organisers have a separate studio for managing events and seat availability.

## A quick look

![Afterglow event discovery page](./screenshots/event-discovery.png)

![Afterglow mobile layout](./screenshots/event-discovery-mobile.png)

## Try the demo

The project includes sample events and a local administrator account so a reviewer can explore the full flow.

1. Follow the [local setup](#run-it-on-your-computer) instructions and start the app.
2. Open [http://localhost:5173](http://localhost:5173).
3. Use these credentials to sign in and open **Studio**:

   | | Local demo value |
   |---|---|
   | Email | `admin@afterglow.local` |
   | Password | `AfterglowDemo123!` |

These are **demo-only credentials for a local copy** of the project. They are public by design and must never be used for a deployed or production system. The project is not currently deployed.

To try the attendee experience, sign out and create an account from the app. You can then book a ticket and find it under **My tickets**.

## What you can do

- **Discover events:** Browse concerts, conferences, sports, theatre, comedy, and nightlife.
- **Find a good fit:** Search by event or venue and filter by category, date, and ticket price.
- **Book with confidence:** Reserve tickets, see your booking details, and cancel an eligible upcoming booking.
- **Manage events:** Admins can add, edit, and remove events and update seat inventory.
- **Use it on different screens:** The layout adapts to mobile and desktop, and respects reduced-motion preferences.

## How it works

The web app is built with **React, TypeScript, and Vite**. It talks to an **Express** API that validates requests, authenticates users with signed JWTs, and stores users, events, and bookings in **SQLite**. Passwords are hashed with **bcrypt**.

Booking and cancellation update ticket inventory and booking records together in database transactions. The API also checks access permissions, prevents duplicate event codes, rejects invalid ticket quantities, and prevents bookings after an event starts.

### Main parts of the project

```text
apps/
  api/
    src/app.ts          API routes, validation, authentication, and booking rules
    src/database.ts     SQLite schema and local demo data
    test/api.test.ts    API integration tests
  web/
    src/App.tsx         Event discovery, account, booking, and organiser flows
    src/api.ts          Typed API client and frontend models
    src/styles.css      Responsive styles and visual design
screenshots/            Desktop and mobile previews
```

## Run it on your computer

### Requirements

- Node.js 20 or newer
- npm 10 or newer

### Setup

From the project folder in PowerShell:

```powershell
npm install
Copy-Item apps\api\.env.example apps\api\.env
Copy-Item apps\web\.env.example apps\web\.env.local
npm run dev
```

Then open:

- Web app: [http://localhost:5173](http://localhost:5173)
- API health check: [http://localhost:4000/api/health](http://localhost:4000/api/health)

The API creates and seeds `apps\api\data\afterglow.sqlite` on first run. The database is local and is excluded from Git.

For any deployment, set a unique `JWT_SECRET` of at least 32 characters, use a production database and HTTPS, and replace the demo administrator account and password. The example environment files are for local development only.

## Tests and build

Run these commands from the project folder:

```powershell
npm test
npm run build
```

The API integration tests cover authentication, access control, event search and management, ticket booking, cancellation, and inventory rules. The build checks and builds both the API and web app.

## API at a glance

API routes use the `/api` prefix. Protected routes require a bearer token.

| Method | Route | Access | What it does |
|---|---|---|---|
| `POST` | `/auth/register` | Public | Create an attendee account |
| `POST` | `/auth/login` | Public | Sign in |
| `GET` | `/events` | Public | List upcoming events |
| `GET` | `/events/search` | Public | Search and filter events |
| `POST` | `/events` | Admin | Create an event |
| `PUT` | `/events/:id` | Admin | Update an event |
| `DELETE` | `/events/:id` | Admin | Delete an event without booking history |
| `POST` | `/events/:id/book` | Attendee | Reserve tickets |
| `GET` | `/bookings/me` | Attendee | View the signed-in user's bookings |
| `POST` | `/bookings/:id/cancel` | Booking owner | Cancel an eligible booking |

## A note on AI assistance

I used GitHub Copilot in VS Code as a coding assistant while working on the project. It helped me explore the requirements, develop API and UI code, think through edge cases, and prepare documentation. I reviewed the changes and used tests and browser checks to verify the main flows. I remain responsible for the code and for understanding how the application works.

## Current scope

Afterglow is a local demo project; it is not deployed. A production launch would need deployment configuration, production secrets, hosted persistent database storage, and a production-ready administrator provisioning process.
