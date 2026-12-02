# TravelVista ✈️🏨🧭

A full-stack travel booking website (college project). Customers discover Indian destinations and book **flights**, **trains**, **buses** and **tour packages** using **simulated payments**. Admins manage destinations, listings, dated availability and bookings.

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite, TypeScript, Tailwind CSS v4, React Router 7 |
| Backend | Node.js, Express 5, TypeScript, Zod (validation), JWT + bcrypt (auth) |
| Database | PostgreSQL 16 in Docker Compose, Drizzle ORM (`pg` driver), Drizzle Kit migrations |
| Tests | Vitest + Supertest integration tests against a real PostgreSQL database |

React and Express run directly on your machine. Only PostgreSQL runs in Docker. React gets **all** data through the Express REST API, and Express reads and writes PostgreSQL through Drizzle.

```
TravelBookingPlace/
├── README.md
├── backend/
│   ├── compose.yaml          # PostgreSQL 16 service "db" (127.0.0.1:5433 -> 5432) + named volume
│   ├── .env.example          # copy to .env
│   ├── drizzle.config.ts     # Drizzle Kit reads DATABASE_URL from backend/.env
│   ├── drizzle/              # generated SQL migrations (committed)
│   ├── src/
│   │   ├── db/schema.ts      # all tables, enums, foreign keys, CHECK constraints
│   │   ├── db/seed.ts        # idempotent demo data
│   │   ├── services/bookingService.ts   # checkout / change / cancel transactions
│   │   ├── routes/           # auth, catalog, bookings, community, admin
│   │   └── app.ts, server.ts
│   └── tests/booking.test.ts # integration tests (uses a separate travelvista_test DB)
└── frontend/
    ├── vite.config.ts        # proxies /api -> http://localhost:4000 in development
    └── src/ (pages/, pages/admin/, components/, lib/api.ts …)
```

---

## 1. Setup on Windows (PowerShell)

### Prerequisites

- **Node.js 22 LTS** (or 20.19 or newer) — check with `node -v`. Older versions such as Node 18 or early Node 20 are refused by `npm install`.
- A current browser: Chrome or Edge 111+, Firefox 128+, or Safari 16.4+. Older browsers can't render the styling.
- **Docker Desktop** (running) — check with `docker compose version`
- Git

### First-time setup

Open PowerShell in the folder where you cloned the project.

```powershell
cd backend
```

```powershell
Copy-Item .env.example .env
```

```powershell
docker compose up -d --wait
```

```powershell
npm install
```

```powershell
npm run db:migrate
```

```powershell
npm run db:seed
```

```powershell
npm run dev
```

The API is now at <http://localhost:4000> (check <http://localhost:4000/api/health>). Leave this window open.

Open a **second** PowerShell window in the project folder:

```powershell
cd frontend
```

```powershell
npm install
```

```powershell
npm run dev
```

Open <http://localhost:5173> in your browser.

### Everyday start

```powershell
cd backend; docker compose up -d --wait; npm run dev
```

```powershell
cd frontend; npm run dev
```

**After every `git pull`**, run `npm install`, `npm run db:migrate` and `npm run db:seed` in `backend/`, and `npm install` in `frontend/`. Migrations upgrade your existing database in place, and the seed only adds what is missing. Migration `0001_transport_routes` turns `flights` into `transport_routes` (your existing flights and their bookings are kept) and removes hotels along with any hotel bookings and their payments. Migration `0002` adds station names, data-source notes and tour Instagram links. Migration `0003` adds `bookings.trip_phase_override`, which lets an admin set a trip's status by hand. Migration `0004` adds **travel classes** (`fare_classes`): every existing departure gets one class carrying its current price, seats and bookings, every booking is linked to it, and the next `db:seed` adds the other classes (Sleeper, 2A, Business, AC Sleeper …) to future departures. Trains you seeded before this version stay alongside the new dataset trains.

Stop PostgreSQL with `docker compose stop` (from `backend/`). Your data is kept in the named volume `travelvista_pgdata`. To wipe everything and start again from an empty database:

```powershell
docker compose down -v
```

then run `docker compose up -d --wait`, `npm run db:migrate` and `npm run db:seed` again.

> **Port already in use?** The database is published on `127.0.0.1:5433` so it does not clash with a PostgreSQL you may already have on 5432. If 4000 or 5173 is busy, change `PORT` in `backend/.env` (and the proxy target in `frontend/vite.config.ts`).

### Troubleshooting a new computer

The code works from a fresh clone, so a broken screen on another computer is almost always a setup step that was missed. Run `node -v`, check that Docker Desktop is running, and work through this table:

| What you see | Cause | Fix (PowerShell, from the project folder) |
|---|---|---|
| `npm install` says *Unsupported engine* or *EBADENGINE* | Node.js is too old | Install Node.js 22 LTS, open a **new** PowerShell, then `npm install` again |
| Backend stops with *Invalid environment configuration* / *DATABASE_URL is required* | `backend/.env` was not created (it is not in Git) | `cd backend; Copy-Item .env.example .env` |
| Pages load but show **"Cannot reach the TravelVista server"** | The backend is not running | In a second window: `cd backend; npm run dev` |
| Pages show **"Something went wrong on the server"**, or the backend logs `ECONNREFUSED 127.0.0.1:5433` | PostgreSQL is not running | Start Docker Desktop, then `cd backend; docker compose up -d --wait` |
| Errors such as *relation "offerings" does not exist*, or empty pages | The new database has no tables or data yet | `cd backend; npm run db:migrate; npm run db:seed` |
| `docker compose up` says *port is already allocated* | Something else is using port 5433 | Stop the other program, or change `5433` in `backend/compose.yaml` **and** in `DATABASE_URL` in `backend/.env` |
| Page is unstyled: a **giant TravelVista logo** fills the screen | Tailwind did not find the source files (fixed in the code, so this only happens on an old copy), or a very old browser | `git pull`, then restart `npm run dev` in `frontend`. Also update Chrome / Edge / Firefox |
| Destination photos missing but everything else works | No internet (photos load from Unsplash) | Connect to the internet. Without it, drawn landmark scenes are shown instead |
| `npm run dev` (frontend) fails with a Vite / *rolldown* / *native binding* error | Packages installed with a different Node version | `cd frontend; Remove-Item -Recurse -Force node_modules; npm install` |

### Environment variables

`backend/.env` (copied from `backend/.env.example`; **never commit `.env`** — it is in `.gitignore`):

| Variable | Development value | Purpose |
|---|---|---|
| `DATABASE_URL` | `postgres://travelvista:travelvista_dev_pw@127.0.0.1:5433/travelvista` | Used by **both** Express and Drizzle Kit (migrate, studio) |
| `PORT` | `4000` | Express port |
| `JWT_SECRET` | any long random string | Signs login tokens |
| `CORS_ORIGIN` | `http://localhost:5173` | Allowed browser origin(s), comma separated |
| `UPLOAD_DIR` | `uploads` | Folder for photos uploaded by admins (served at `/uploads`, ignored by git) |

`frontend/.env` (optional, from `frontend/.env.example`):

| Variable | Purpose |
|---|---|
| `VITE_API_URL` | Leave empty in development (Vite proxies `/api`). Set to the public API URL for a production build. |

The password `travelvista_dev_pw` is a **development-only** value shared by `compose.yaml` and `.env.example`.

### Demo accounts (created by `npm run db:seed`)

| Role | Email | Password |
|---|---|---|
| Admin | `admin@travelvista.local` | `Admin@123` |
| Customer | `priya@travelvista.local` | `Customer@123` |
| Customer | `rahul@travelvista.local` | `Customer@123` |

These are local demo accounts only. Public registration **always** creates a `customer` account; admins can only come from the seed (or directly in the database).

### Demo data highlights

- 6 destinations: **Goa, Jaipur, Manali, Kerala** (featured), Agra, Varanasi
- 8 flight routes (IndiGo, Air India…), **21 real trains** from open Indian Railways data (Shatabdi, Rajdhani, Duronto, Garib Rath, Poorva Express…, see [Train data](#train-data)), 5 bus routes (HRTC Himsuta Volvo, KSRTC Airavat…), 6 tour packages, and 121 dated offerings, all in the future relative to the day you seed
- The *Varanasi Ghats & Ganga Aarti* tour shows an Instagram post of the Ganga Aarti (Instagram's official embed)
- **Travel classes with their own price and seats:**
  - Trains: Unreserved (General), Sleeper, AC Chair Car, 3A, 2A, Executive Chair Car, 1A. Each train only runs its real classes, taken from the dataset's coach flags (for example, Rajdhanis are AC only).
  - Flights: Economy, Premium Economy, Business, First. IndiGo and Alliance Air are Economy only, Vistara adds Premium Economy and Business, and Air India has all four.
  - Buses: Non-AC Seater, AC Seater (Chair Car), Non-AC Sleeper, AC Sleeper.
  - Tours: one Standard package.

  Customers see every class, with the ones a departure doesn't run greyed out. Class prices are derived from the base fare with typical Indian fare ratios.
- **Real photos with a mode sticker.** Cards and detail pages show a real photo of the destination (Goa beach, Hawa Mahal for Jaipur, Manali, Kerala backwaters, the Taj Mahal for Agra) with a **Train / Flight / Bus / Tour** sticker and the route (e.g. "Delhi → Varanasi"). Varanasi uses the photo in `frontend/public/places/varanasi.jpg`. Admins can replace any destination's photo under **Admin → Destinations → Upload photo** (JPG, PNG or WebP, max 5 MB, saved in `backend/uploads`). If a photo can't load, for example offline, a drawn scene of the landmark with a red map pin is shown instead (`TravelScene.tsx`).
- **Sold out:** IndiGo 6E-2141 Mumbai → Goa (first departure), both seats held by Rahul (`TV-DEMOSOLD`)
- **Last spot:** the first *Royal Jaipur Explorer* departure has exactly 1 spot (good for the race-condition demo)
- **Completed tour:** Priya travelled on a past *Goa Beaches & Old Goa Heritage* departure (`TV-DEMOPAST`), so she can leave a review

The seed is **safe to rerun**: it uses `ON CONFLICT DO NOTHING` on natural keys (email, slug, mode + service number, tour title), only creates dated offerings for catalog items that have none yet, and never deletes anything, so your bookings are kept.

### Scripts

| Where | Command | What it does |
|---|---|---|
| backend | `npm run dev` | Start Express with auto-reload |
| backend | `npm run db:generate` | Generate a new SQL migration after editing `schema.ts` |
| backend | `npm run db:migrate` | Apply migrations to `DATABASE_URL` |
| backend | `npm run db:seed` | Insert demo data (idempotent) |
| backend | `npm run db:studio` | Open Drizzle Studio on the same database |
| backend | `npm run data:trains` | Rebuild `src/db/data/trains.json` from the DataMeet railway dataset (downloads ~100 MB once) |
| backend | `npm run typecheck` | TypeScript check (source and tests) |
| backend | `npm test` | Integration tests (creates and uses `travelvista_test`) |
| backend | `npm run build` / `npm start` | Compile to `dist/` and run in production mode |
| frontend | `npm run dev` | Vite dev server on port 5173 |
| frontend | `npm run build` | Typecheck and build static files to `frontend/dist` |

### Train data

The trains are **real Indian Railways services** taken from the open [DataMeet Indian Railways dataset](https://github.com/datameet/railways), which is public domain (CC0). Kaggle needs a login and IRCTC does not allow automated downloads, so this open dataset was used instead.

`npm run data:trains` (script: `backend/scripts/build-train-data.ts`) does the following:

1. Downloads `trains.json`, `schedules.json` and `stations.json` (about 100 MB) into `backend/.cache/datameet`. That folder is ignored by git. You can also pass a folder that already has the files: `npm run data:trains -- C:\data\railways`.
2. Walks each train's real stop-by-stop schedule and finds a segment from one of our cities (Delhi, Mumbai, Bengaluru, Kolkata, Chennai) to a destination station (Goa, Jaipur, Agra, Varanasi, Kerala). Manali has no railway station.
3. Keeps the 2 fastest Express / Superfast / Rajdhani / Shatabdi / Duronto trains per city pair with journeys under 26 hours, and writes them to `backend/src/db/data/trains.json`. That file is committed, so the seed works offline.

**What is real and what is estimated:**

| Real (from the dataset) | Estimated or demo |
|---|---|
| Train number and name, boarding station, destination station, departure time, journey time, coach classes | **Fare.** The dataset has no fares, so it is calculated from the distance (sum of the distances between consecutive stops) with per-km rates for each class. |
| | **Dates.** Running days are not in the dataset, so each train gets demo departures 5, 12 and 26 days from seeding. The timetable is a snapshot from around 2016. |

Train pages show this as a note. Live IRCTC availability and fares are listed under future enhancements.

---

## 2. Architecture

```mermaid
flowchart LR
    subgraph Browser
        R["React SPA<br/>(Vite, Tailwind, React Router)"]
    end
    subgraph Host["Your computer"]
        V["Vite dev server :5173<br/>proxy /api"]
        E["Express API :4000<br/>Zod validation · JWT auth · role checks"]
        S["bookingService<br/>(transactions)"]
        D["Drizzle ORM + pg Pool"]
        K["Drizzle Kit<br/>migrate · studio"]
    end
    subgraph Docker
        P[("PostgreSQL 16<br/>127.0.0.1:5433<br/>volume travelvista_pgdata")]
    end
    R -- "fetch /api/... (JSON, Bearer token)" --> V --> E
    E --> S --> D
    E --> D
    D -- SQL --> P
    K -- "same DATABASE_URL" --> P
```

**Request flow, for example "Pay ₹31,497.90":**
React `POST /api/bookings` → `requireAuth` checks the JWT and reloads the user → `requireCustomer` → Zod validates `{ offeringId, quantity, simulatePayment }` → `bookingService.checkout()` opens a PostgreSQL transaction → JSON response → React shows the booking reference.

---

## 3. Database schema

All money is stored as **integer paise** (₹1 = 100 paise) to avoid floating-point errors. The server calculates every total: subtotal = unit price × quantity, GST = 5% (rounded to the nearest paisa), total = subtotal + GST.

```mermaid
erDiagram
    users ||--o{ bookings : places
    users ||--o{ reviews : writes
    users |o--o{ enquiries : sends
    destinations ||--o{ transport_routes : "arrival of"
    destinations ||--o{ tour_packages : has
    transport_routes |o--o{ offerings : "departure of"
    tour_packages |o--o{ offerings : "departure of"
    tour_packages ||--o{ reviews : receives
    offerings ||--|{ fare_classes : "sold in"
    fare_classes ||--o{ bookings : "booked in"
    offerings ||--o{ bookings : "booked as"
    bookings ||--o{ payments : has
    bookings ||--o| reviews : "proves trip for"

    users {
        serial id PK
        varchar name
        varchar email "unique (case-insensitive)"
        varchar phone
        text password_hash "bcrypt"
        user_role role "customer | admin"
    }
    destinations {
        serial id PK
        varchar slug UK
        varchar name
        varchar state
        text image_url
        boolean featured
        boolean is_active
    }
    transport_routes {
        serial id PK
        offering_type mode "flight | bus | train"
        int destination_id FK
        varchar operator "IndiGo, Indian Railways, HRTC"
        varchar service_number "6E-2141, 12049, HRTC-201"
        varchar service_name "Ajmer Shatabdi (optional)"
        varchar service_class "Economy, 3A AC, Volvo Sleeper"
        varchar departure_city
        varchar departure_point "New Delhi (NDLS)"
        varchar arrival_city
        int duration_minutes
        varchar source_note "data source / fare estimate"
        boolean is_active
    }
    tour_packages {
        serial id PK
        int destination_id FK
        varchar title
        int duration_days
        text instagram_url "optional public post"
        boolean is_active
    }
    offerings {
        serial id PK
        offering_type type "flight | bus | train | tour"
        int route_id FK "with type: (route_id, type) -> (id, mode)"
        int tour_package_id FK "set only for tours"
        timestamptz start_at
        timestamptz end_at
        int price_paise "> 0"
        int capacity ">= 0"
        int booked_count "0..capacity"
        boolean is_active
    }
    fare_classes {
        serial id PK
        int offering_id FK
        varchar code "SL, 3A, 1A, UR, ECONOMY, BUSINESS, AC_SLEEPER..."
        varchar label
        int price_paise "> 0"
        int capacity ">= 0"
        int booked_count "0..capacity"
    }
    bookings {
        serial id PK
        varchar reference UK "TV-XXXXXXXX"
        int user_id FK
        int offering_id FK
        int fare_class_id FK "travel class booked"
        int quantity "> 0"
        int unit_price_paise "price at booking time"
        int subtotal_paise
        int tax_paise
        int total_paise "= subtotal + tax"
        booking_status status "confirmed | cancelled | payment_failed"
        trip_phase_override trip_phase_override "NULL | upcoming | completed (admin)"
        timestamptz cancelled_at
    }
    payments {
        serial id PK
        int booking_id FK
        payment_type type "charge | refund"
        payment_status status "success | failed"
        int amount_paise "> 0"
        varchar transaction_ref UK
        varchar description
    }
    reviews {
        serial id PK
        int user_id FK
        int tour_package_id FK
        int booking_id FK
        int rating "1-5"
        text comment
    }
    enquiries {
        serial id PK
        int user_id FK "nullable"
        varchar name
        varchar email
        varchar subject
        text message
        enquiry_status status "new | read"
    }
```

**Catalog vs offering.** `transport_routes` and `tour_packages` describe *what* is sold. Flights, trains and buses share **one** table, because they have the same shape (operator, number, from-city, to-city, journey time); the `mode` column says which kind it is. An **offering** is the specific dated item a customer books:

| Offering type | Parent | `start_at` / `end_at` | `price_paise` is per… | `capacity` counts… |
|---|---|---|---|---|
| flight | `transport_routes` (mode `flight`) | departure / arrival time | seat | seats |
| train | `transport_routes` (mode `train`) | departure / arrival time | seat or berth in the route's class | seats / berths |
| bus | `transport_routes` (mode `bus`) | departure / arrival time | seat | seats |
| tour | `tour_packages` | departure day / last day | person | spots |

**Key constraints, enforced by PostgreSQL itself:**

- `offerings_exactly_one_parent`: transport offerings have `route_id` (and no tour), tours have `tour_package_id` (and no route)
- `offerings_route_matches_type_fk`: a **composite foreign key** `(route_id, type) → transport_routes(id, mode)`. A `train` offering can only point at a train route, even through raw SQL. (`transport_routes_mode_is_transport` stops a route's mode from being `tour`.)
- `fare_classes_booked_within_capacity` and `offerings_booked_within_capacity`: `0 <= booked_count <= capacity` for **each class** and for the departure as a whole, so the database refuses overbooking even if code had a bug
- `fare_classes_offering_code_unique`: a class appears once per departure; `fare_classes_code_known` only allows known class codes
- **Totals:** `offerings.capacity`, `booked_count` and `price_paise` always equal the sum of the classes' capacity, the sum of their bookings, and the cheapest class price (the "from" price). The booking service updates them in the same transaction.
- `offerings_dates_valid` (`end_at > start_at`), positive price, non-negative capacity
- `bookings.reference` UNIQUE; `total = subtotal + tax`; `cancelled_at` is set exactly when the status is `cancelled`
- `reviews_one_per_user_tour`: UNIQUE `(user_id, tour_package_id)`
- Unique `lower(email)`, unique destination slug, unique `(mode, service_number)` per route, one offering per route + departure time
- Foreign keys use `ON DELETE RESTRICT`: nothing with history can be deleted. Admins **deactivate** (`is_active = false`) instead.

**Displayed booking status** comes from the stored status plus the travel dates: `Upcoming`, `In progress`, `Completed`, `Cancelled`, `Payment failed`. An admin can override a confirmed trip to **Upcoming** or **Completed** (`trip_phase_override`), or reset it to follow the dates. One rule (`tripPhase()` in code, `phaseSql` in queries) drives the labels, the admin filters, the dashboard counts and the review check. A trip marked Completed can no longer be changed or cancelled by the customer, and it can be reviewed.

---

## 4. Booking rules and how they are enforced

All of this lives in `backend/src/services/bookingService.ts`. Each operation is **one PostgreSQL transaction**: either every write happens or none does.

### Checkout (`POST /api/bookings`)

```mermaid
sequenceDiagram
    participant C as Customer (React)
    participant API as Express
    participant DB as PostgreSQL
    C->>API: POST /api/bookings {offeringId, quantity, simulatePayment}
    API->>DB: BEGIN
    alt simulatePayment = failure
        API->>DB: check availability (no change to booked_count)
        API->>DB: INSERT booking (status payment_failed) + payment (charge, failed)
        API->>DB: COMMIT
        API-->>C: 402 Payment failed (nothing reserved)
    else simulatePayment = success
        API->>DB: UPDATE offerings SET booked_count = booked_count + q<br/>WHERE id = $1 AND is_active AND start_at > now()<br/>AND booked_count + q <= capacity RETURNING *
        alt 0 rows updated
            API->>DB: ROLLBACK
            API-->>C: 409 "Sorry, this tour is sold out" / "Only 1 spot left"
        else row returned
            API->>DB: INSERT booking (confirmed, unit price from the locked row)
            API->>DB: INSERT payment (charge, success, total)
            API->>DB: COMMIT
            API-->>C: 201 {booking.reference}
        end
    end
```

**Why two customers cannot both get the last spot:** the conditional `UPDATE` locks the offering row. The second transaction waits until the first one commits. PostgreSQL then re-checks the `WHERE` clause against the new `booked_count`, finds `booked_count + 1 <= capacity` is false, updates 0 rows, and that customer gets "sold out". The CHECK constraint is a second safety net.

### Travel classes

Inventory is **per class**. Checkout sends `{ offeringId, fareClass: "SL", quantity }` (the class can be left out only when a departure has a single class, such as a tour). The atomic reservation runs on the class row:

```sql
UPDATE fare_classes SET booked_count = booked_count + $q
WHERE id = $class AND booked_count + $q <= capacity
  AND EXISTS (SELECT 1 FROM offerings o WHERE o.id = $offering AND o.is_active AND o.start_at > now())
RETURNING *;
```

If a row comes back, `offerings.booked_count` is increased by the same amount in the same transaction. Locks are always taken class row first, then offering row, so concurrent bookings can't deadlock. 1A can sell out while Sleeper is still open: the customer sees "Sorry, AC First Class is sold out on this train." Quantity changes and cancellations work on the booking's own class.

### Change quantity (`PATCH /api/bookings/:id`)

1. `SELECT … FOR UPDATE` locks the booking, then the server verifies the **caller owns it** (otherwise **403**).
2. The booking must be `confirmed` and the offering must **not have started** (otherwise **409**).
3. **Increase:** reserve the extra units with the same atomic `UPDATE`, then charge the difference (new total − old total) at the **original unit price**. A simulated failure records a failed charge and changes nothing else.
4. **Decrease:** release units (`booked_count - n`, never below 0) and refund the difference.

### Cancel (`POST /api/bookings/:id/cancel`)

1. Lock the booking `FOR UPDATE` and check ownership, status and start date.
2. `UPDATE bookings SET status='cancelled' WHERE id=$1 AND status='confirmed'`. Only one caller can win this.
3. Release `quantity` back to `booked_count` and refund **net paid** (successful charges − earlier refunds).
4. A repeated cancel (even fired at the same moment) waits for the lock, sees `cancelled`, and gets **409 "already cancelled"**, so availability and the refund happen exactly once.

### Admin rules

- Capacity is edited **per class** (`PATCH /api/admin/fare-classes/:id`) with `UPDATE … WHERE booked_count <= $newCapacity`, so a capacity below what is already booked is rejected with **409**. Admins can add a class to an existing departure, and create departures with any set of classes.
- Price changes only affect **new** bookings, because each booking stores `unit_price_paise`.
- Dates cannot be changed once someone has booked. Deactivating hides an offering from customers but keeps every booking and payment.

### Security

- Passwords are hashed with bcrypt; login uses the same error message for an unknown email and a wrong password.
- A JWT is sent as `Authorization: Bearer …`; the user and role are re-read from the database on every request.
- Every request body and query is validated with Zod (`.strict()` rejects unexpected fields such as `role`).
- `requireCustomer` / `requireAdmin` middleware enforces permissions in the API. The React route guards only improve the user experience.
- Ownership is checked on every booking read, change, cancellation and review.

---

## 5. REST API summary

Base URL: `http://localhost:4000/api`. Errors are returned as `{ "error": { "code", "message", "details?" } }`.

| Method | Endpoint | Access | Description |
|---|---|---|---|
| GET | `/health` | public | API + database status |
| POST | `/auth/register` | public | Create a **customer** account → `{ token, user }` |
| POST | `/auth/login` | public | → `{ token, user }` |
| POST | `/auth/logout` | public | Client discards the token (stateless JWT) |
| GET / PATCH | `/auth/me` | logged in | View / update profile (name, phone, password) |
| GET | `/destinations?featured=true` | public | Destinations with upcoming offering counts |
| GET | `/destinations/:slug` | public | Destination + upcoming offerings |
| GET | `/offerings?type=flight|train|bus|tour&destination=&from=&to=&minPrice=&maxPrice=&departureCity=&q=` | public | Browse upcoming offerings (prices in ₹ for filters, dates `YYYY-MM-DD`) |
| GET | `/offerings/:id` | public | Offering detail (+ reviews and average rating for tours) |
| GET | `/departure-cities?mode=flight\|train\|bus` | public | Departure cities for the "From" filter |
| GET | `/offerings?…&fareClass=1A` | public | Only departures that run a class (e.g. 1A, BUSINESS, AC_SLEEPER) |
| GET | `/bookings/quote?offeringId=&fareClass=&quantity=` | customer | Server-calculated price breakdown for a class |
| POST | `/bookings` | customer | Checkout `{ offeringId, fareClass, quantity, simulatePayment: "success" \| "failure" }` → 201 / 402 / 409 |
| GET | `/bookings` | customer | My bookings with offering details and payments |
| GET | `/bookings/payments` | customer | My payment history |
| GET | `/bookings/:id` | owner | One booking (403 for other customers) |
| PATCH | `/bookings/:id` | owner | Change quantity `{ quantity, simulatePayment }` |
| POST | `/bookings/:id/cancel` | owner | Cancel and refund (409 if already cancelled or started) |
| POST | `/reviews` | customer | `{ bookingId, rating 1-5, comment }` for a completed tour, one per tour package |
| GET | `/reviews/mine` | logged in | My reviews |
| POST | `/enquiries` | public | Contact form → saved to `enquiries` |
| GET | `/admin/stats` | admin | Booking / cancellation counts, charges − refunds |
| GET / POST / PATCH | `/admin/destinations[/:id]` | admin | Manage destinations |
| GET / POST / PATCH | `/admin/routes[/:id]` (body includes `mode`), `/admin/tours[/:id]` | admin | Manage flight / train / bus routes and tour packages |
| GET / POST / PATCH | `/admin/offerings[/:id]` | admin | Dated offerings: price, capacity, dates, activate / deactivate |
| GET | `/admin/bookings?status=&phase=upcoming\|in_progress\|completed&type=&q=&from=&to=` | admin | Filter all bookings (phase = trip dates of confirmed bookings) |
| POST | `/admin/bookings/:id/cancel` | admin | Cancel an upcoming booking for the customer (same transaction rules, full refund) |
| POST | `/admin/offerings` | admin | Create a departure with `classes: [{ code, pricePaise, capacity }]` |
| PATCH | `/admin/fare-classes/:id` | admin | Change one class's price / capacity |
| POST | `/admin/offerings/:id/classes` | admin | Add a class to a departure |
| POST | `/admin/destinations/:id/photo`, `/admin/tours/:id/photo` | admin | Upload a photo (multipart field `photo`, JPG/PNG/WebP, max 5 MB) |
| PATCH | `/admin/bookings/:id/phase` | admin | `{ phase: "upcoming" \| "completed" \| "auto" }`: set a confirmed trip's status by hand, or follow the dates again |
| POST | `/admin/users` | admin | Create another admin `{ name, email, password }` |
| PATCH | `/admin/users/:id/role` | admin | Make a user an admin or a customer (you can't demote yourself or the last admin) |
| GET | `/admin/users` | admin | Registered users |
| GET / PATCH | `/admin/enquiries[/:id]` | admin | Read enquiries, mark as read / new |

---

## 6. Inspecting the database (for the viva)

### Drizzle Studio

From `backend/`:

```powershell
npm run db:studio
```

The terminal prints `Drizzle Studio is up and running on https://local.drizzle.studio`. **Ctrl+click that URL** (or paste it into Chrome or Edge). The page is served by drizzle.team, but it connects to the small local server Drizzle Kit just started on your computer (port 4983), which uses the **same `DATABASE_URL` as Express**. In the left sidebar, open **offerings** (look at `capacity` and `booked_count`), **bookings** (status, quantity, totals) and **payments** (charges and refunds). Press Ctrl+C in the terminal to stop it.

> If the Studio page stays blank, use Chrome or Edge. Some browsers, such as Brave or Safari, block a website from talking to `127.0.0.1`. The psql commands below always work.

### psql inside the container

From `backend/`:

```powershell
docker compose exec db psql -U travelvista -d travelvista
```

Then, at the `travelvista=#` prompt:

```sql
-- List tables
\dt

-- Columns, indexes, CHECK constraints and foreign keys of bookings
\d bookings
\d offerings

-- Remaining availability of every upcoming offering
SELECT o.id, o.type,
       COALESCE(COALESCE(r.service_name, r.operator) || ' ' || r.service_number, t.title) AS item,
       o.start_at AT TIME ZONE 'Asia/Kolkata' AS starts_ist,
       o.price_paise / 100.0 AS price_inr,
       o.capacity, o.booked_count,
       o.capacity - o.booked_count AS remaining
FROM offerings o
LEFT JOIN transport_routes r ON r.id = o.route_id
LEFT JOIN tour_packages t ON t.id = o.tour_package_id
WHERE o.start_at > now()
ORDER BY remaining, o.start_at
LIMIT 15;

-- A booking with its offering and payments, by booking reference
SELECT b.reference, b.status, b.quantity,
       b.unit_price_paise, b.total_paise,
       o.id AS offering_id, o.type, o.capacity, o.booked_count,
       p.transaction_ref, p.type AS payment_type, p.status AS payment_status,
       p.amount_paise, p.description, p.created_at
FROM bookings b
JOIN offerings o ON o.id = b.offering_id
LEFT JOIN payments p ON p.booking_id = b.id
WHERE b.reference = 'TV-DEMOSOLD'
ORDER BY p.id;

-- Seats left per travel class on one departure
SELECT fc.code, fc.label, fc.price_paise / 100.0 AS price_inr, fc.capacity, fc.booked_count,
       fc.capacity - fc.booked_count AS remaining
FROM fare_classes fc
WHERE fc.offering_id = 1
ORDER BY fc.price_paise;

-- A booking with its class
SELECT b.reference, fc.label AS class, b.quantity, b.unit_price_paise, b.total_paise
FROM bookings b JOIN fare_classes fc ON fc.id = b.fare_class_id
ORDER BY b.id DESC LIMIT 5;

-- Offering totals must equal the sum of its classes (expect 0 rows)
SELECT o.id FROM offerings o
WHERE o.capacity <> (SELECT COALESCE(SUM(capacity), 0) FROM fare_classes WHERE offering_id = o.id)
   OR o.booked_count <> (SELECT COALESCE(SUM(booked_count), 0) FROM fare_classes WHERE offering_id = o.id);

-- Consistency check: booked_count must equal confirmed quantities (expect 0 rows)
SELECT o.id, o.booked_count,
       COALESCE(SUM(b.quantity) FILTER (WHERE b.status = 'confirmed'), 0) AS confirmed_qty
FROM offerings o LEFT JOIN bookings b ON b.offering_id = o.id
GROUP BY o.id
HAVING o.booked_count <> COALESCE(SUM(b.quantity) FILTER (WHERE b.status = 'confirmed'), 0);

-- Net simulated revenue (the number on the admin dashboard)
SELECT SUM(amount_paise) FILTER (WHERE type = 'charge') / 100.0 AS charges_inr,
       SUM(amount_paise) FILTER (WHERE type = 'refund') / 100.0 AS refunds_inr,
       (SUM(amount_paise) FILTER (WHERE type = 'charge')
        - COALESCE(SUM(amount_paise) FILTER (WHERE type = 'refund'), 0)) / 100.0 AS net_inr
FROM payments WHERE status = 'success';

-- Show that the database itself refuses overbooking (this UPDATE fails)
UPDATE offerings SET booked_count = capacity + 1 WHERE id = 1;

\q
```

---

## 7. Viva demo walkthrough (about 10 minutes)

1. **Show the schema.** Open `backend/src/db/schema.ts` and the ER diagram above. In psql, run `\dt` and `\d bookings` and point out the foreign keys and CHECK constraints.
2. **Browse without logging in.** Open <http://localhost:5173>. Show the featured destinations and the Flights / Trains / Buses / Tours tabs, then **Trains** and **Buses** filtered by departure city *Delhi*, and **Flights** from *Mumbai*. Open *IndiGo 6E-2141*: the first departure shows **Sold out**.
3. **Travel classes.** Open **Trains**, filter From *Delhi* to *Varanasi*, and open a train. The class list shows UR / SL / 3A / 2A / 1A with their own prices and seats; classes the train doesn't run are greyed out. Pick **Sleeper → Book SL** and switch to **1A** at checkout to watch the price change. In psql, the "Seats left per travel class" query shows the per-class rows.
4. **Book.** Open **Tours → Kerala Backwaters & Munnar** → **Log in to book** → `priya@travelvista.local` / `Customer@123`. Choose 2 travellers and show the server-calculated price breakdown with 5% GST.
5. **Failed payment.** Select **Payment fails** → Pay. The "Payment failed" screen appears and availability is unchanged.
6. **Successful payment.** Click **Try again** → Pay. Note the booking reference, e.g. `TV-7K3QH9PX`.
7. **Find it in the database.** In psql, run the "booking by reference" query with your reference. You should see one `confirmed` booking, one successful `charge` payment, and `booked_count` increased by 2. You can also see this in Drizzle Studio (offerings, bookings, payments).
8. **Change the quantity.** In **My bookings**, choose **Change quantity → 3**. Re-run the query: there is a second `charge` for the difference and `booked_count` went up by 1.
9. **Cancel.** Click **Cancel booking**. Re-run the query: the status is `cancelled`, `cancelled_at` is set, there is **one** `refund` row for the full net amount, and `booked_count` is back to its original value. Clicking cancel again (or calling the API again) returns "already cancelled" and nothing changes.
10. **Review.** On the completed `TV-DEMOPAST` booking, click **Rate & review**. A second review of the same tour is rejected.
11. **Admin.** Log out and log in as `admin@travelvista.local` / `Admin@123`. Show the dashboard totals (net revenue = charges − refunds, matching the SQL query). Click the **Upcoming / Completed / Cancelled** tiles, or the status chips on **Bookings**, to filter. In the **Trip status** column, flip a booking between **Upcoming** and **Completed**; the ↺ button sets it back to the travel dates. **Cancel** cancels an upcoming booking for the customer with a full refund. Under **Users & admins**, use **Add admin** or **Make admin**; every admin has their own avatar menu at the top right. Then filter bookings by your reference, open **Offerings → Classes** on 6E-2141 and try lowering Economy's capacity to 1 (rejected: 2 already booked), upload a real photo for a destination under **Destinations → Upload photo**, deactivate an offering, and read the enquiry from the Contact page.
12. **Run the automated proof:** `npm test` in `backend/`. It runs 27 tests, including 8 customers racing for 1 spot (exactly 1 wins) and 3 simultaneous cancels (exactly 1 refund).

---

## 8. Verification performed

Checked in a clean Linux container with Node 22, Docker and PostgreSQL 16 (`postgres:16-alpine`):

| Check | Result |
|---|---|
| Fresh database: `docker compose down -v` → `up` → `db:migrate` → `db:seed` | ✅ 9 tables, 6 destinations, 34 routes (8 flight, 21 train, 5 bus), 121 offerings, 2 demo bookings |
| Upgrading an existing database (migrations `0001`–`0004`) | ✅ flights kept as flight routes, hotel stays and their bookings/payments removed; resulting schema identical to a fresh build |
| Seed re-run | ✅ same counts, no duplicates, bookings kept |
| `npm run typecheck` (backend), `npm run build` (frontend) | ✅ |
| `npm test` (27 integration tests on real PostgreSQL) | ✅ all pass |
| Travel classes: per-class price and seats, class sells out while others stay open, class required / not offered, race for the last 1A berth, cancel restores that class, admin class editing | ✅ test + browser |
| Migration `0004` on a database with existing bookings: every booking linked to a class, class totals equal offering totals | ✅ psql |
| Admin photo upload (saved, served at `/uploads`, non-images and customers rejected) | ✅ test + browser |
| Admin Upcoming ⇄ Completed override (filters, counts, customer lock, review), reset to dates | ✅ test + browser |
| Adding admins, promoting / demoting, no self-demotion, customers blocked | ✅ test + browser |
| Avatar account menu (customer and admin) including log out; works on mobile | ✅ browser |
| `npm run data:trains` (download and extract from DataMeet) | ✅ 5,208 trains scanned, 21 written; re-running gives identical output |
| Admin booking filters by phase (Upcoming / In progress / Completed), admin cancel with refund (customers get 403) | ✅ test + browser |
| Tour Instagram link validation (only instagram.com post/reel links) | ✅ test |
| Bus and train booking, sold-out train, mode / departure-city filters | ✅ test + browser |
| Offering type must match the route mode (admin API → 400, raw SQL → FK error) | ✅ test |
| Successful checkout (booking + charge + `booked_count` in one transaction, server totals) | ✅ test + browser |
| Failed checkout (402, no availability consumed, `payment_failed` booking + failed charge) | ✅ test + browser |
| 8 simultaneous attempts for the last spot | ✅ exactly 1 × 201, 7 × 409, `booked_count = 1` |
| Quantity increase / decrease (charge / refund of the difference, availability updated) | ✅ test + browser |
| Cancellation restores availability once (3 concurrent + 1 repeated cancel → 1 refund) | ✅ test + browser |
| Changes after the offering starts are rejected | ✅ test |
| Customer B denied A's booking (GET / PATCH / cancel → 403; not in B's list) | ✅ test |
| Admin capacity below booked quantity rejected | ✅ test + browser |
| Registration with `"role":"admin"` rejected; customers get 403 on admin API | ✅ test |
| One review per customer per completed tour; enquiries saved | ✅ test + browser |
| DB CHECK constraint blocks `booked_count > capacity` even via raw SQL | ✅ psql |
| Drizzle Studio starts against the same `DATABASE_URL` | ✅ starts and prints its URL (the browser UI was not opened, see below) |
| Mobile layout (iPhone 13 viewport): no horizontal scrolling | ✅ Playwright |

**Not verified here:** running on an actual Windows machine (the PowerShell commands follow standard Docker Desktop / npm usage, and none of the npm scripts use shell-specific syntax); the Drizzle Studio browser UI; the **Instagram embed** (the page builds the correct embed address, `https://www.instagram.com/p/DW6-ClwkllI/embed/captioned/`, but instagram.com could not be reached from the test environment, and Instagram only shows posts that are public); and **destination photos**. Images are hot-linked from `images.unsplash.com`, which the test environment could not reach. If a photo fails to load, the site shows a branded navy and teal illustration instead, and admins can change any image URL.

---

## 9. Deployment: Render (API + database) and Vercel (website)

```
Browser ──> Vercel (React website, frontend/) ──REST──> Render web service (Express API, backend/) ──> Render PostgreSQL
```

The repository includes `render.yaml` (Render Blueprint) and `frontend/vercel.json`, so most settings are filled in for you.

### Step 1 – Push the code to GitHub

Render and Vercel deploy from GitHub. Make sure your latest code is pushed, and note the branch name (for example `main`).

### Step 2 – API and database on Render

1. Sign in at <https://render.com> with GitHub.
2. **New → Blueprint**, pick the `TravelBookingPlace` repository and the branch, then **Apply**. Render reads `render.yaml` and creates:
   - **travelvista-db**: a free PostgreSQL 16 database
   - **travelvista-api**: a free Node web service from `backend/`. On every start it runs `npm run db:migrate && npm run db:seed && npm start`, so tables and demo data are created automatically. `JWT_SECRET` is generated for you.
3. Render asks for **`CORS_ORIGIN`**. Enter a placeholder such as `https://example.com` for now; you will change it in Step 4.
4. Wait for the deploy to finish, then open `https://<your-api-name>.onrender.com/api/health`. It should show `{"status":"ok","database":"connected"}`. Copy this API address.

### Step 3 – Website on Vercel

1. Sign in at <https://vercel.com> with GitHub → **Add New… → Project** → import `TravelBookingPlace`.
2. **Root Directory:** `frontend` (important). Vercel detects Vite; the build settings come from `frontend/vercel.json`.
3. **Environment Variables:** add `VITE_API_URL` = your Render API address from Step 2, for example `https://travelvista-api.onrender.com` (no `/` at the end, no `/api`).
4. **Deploy**, then copy your site address, e.g. `https://travelvista.vercel.app`.

### Step 4 – Connect the two

1. In Render → **travelvista-api → Environment**, set **`CORS_ORIGIN`** to your Vercel address(es), comma separated, with no `/` at the end. Include your main address **and** a pattern for Vercel's preview addresses, which change on every deploy. For example: `https://travel-vista-website.vercel.app,https://travel-vista-website-*-jamspring01-5583.vercel.app` (`*` matches one part of the address, never a dot). Save; Render redeploys.
2. Open the Vercel site and log in with the demo accounts from section 1.
3. **Change the admin password right away** (avatar menu → My profile), because the demo passwords are published in this README.

### Things to know about the free plans

| Topic | What happens | What to do |
|---|---|---|
| Sleeping API | A free Render service sleeps after about 15 minutes without visits; the first request then takes about a minute | Open the site a minute before a demo or viva |
| Free database expiry | Render’s free PostgreSQL databases expire after a limited time (see Render’s current free-plan terms) | Upgrade the database plan, or create a new one and redeploy (the seed fills it again) |
| Uploaded photos | Admin photo uploads are saved on the API server’s disk, which is wiped on every redeploy or restart on the free plan | Use photo **URLs** in Admin → Destinations instead of uploads, or add a paid Render persistent disk mounted at `backend/uploads` |
| Changing `VITE_API_URL` | It is built into the website at build time | Redeploy the Vercel project after changing it |
| Demo data dates | Seeded departures are dated a few days to a few weeks after the first deploy | For a fresh set of future dates, create a new database (or add departures in Admin → Offerings) |

### Troubleshooting a deployment

| Symptom | Fix |
|---|---|
| Website loads, but data shows “Cannot reach the TravelVista server” | `VITE_API_URL` is missing or wrong on Vercel. Fix it and **redeploy** |
| Browser console shows a **CORS** error, or the page says *Cannot reach the TravelVista server at …* | The message shows which API address was tried. Check that address opens `/api/health` in the browser, and that `CORS_ORIGIN` on Render includes the address in your browser's address bar (use a `*` pattern for Vercel preview addresses). Also make sure `VITE_API_URL` starts with `https://` |
| First load takes about a minute | The free Render API was asleep; wait and refresh |
| Refreshing a page like `/trains` gives 404 on Vercel | Root Directory must be `frontend`, so that `vercel.json` (which routes all pages to the app) is used |
| Render deploy fails while connecting to the database | Check that `DATABASE_URL` comes from **travelvista-db** (the Blueprint sets this) |

To run migrations or the seed from your own PC against the Render database, copy the database’s **External Database URL** from Render, then in PowerShell from `backend/` run `$env:DATABASE_URL="<external url>?sslmode=require"; npm run db:migrate; npm run db:seed`. If it reports a certificate error, use `?sslmode=no-verify` instead.

## 10. Future enhancements (intentionally out of scope)

- Live airline, IRCTC and bus operator inventory APIs (real fares, running days and seat availability)
- A real payment gateway (Razorpay / Stripe) with webhooks and idempotency keys
- Email or SMS confirmations, password reset
- Maps for destinations and routes
- Social login (Google)
- Login rate limiting, refresh tokens, an audit log, and cancellation fees based on how close the trip is
- Seat / berth selection, multiple train classes per departure, round trips and connecting journeys
