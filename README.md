# Folix (Web App — `folix-laravel`)

Folix is an industry-agnostic operations, scheduling, intake, billing, and counter-retail platform for service businesses (clinics, salons, spas, optical shops, veterinary practices, studios, and appointment-led teams).

## Product Feature Hierarchy & Core Workflow

The workspace sidebar `OPERATIONS` group leads with **Appointments → Online Booking** so daily booking intake stays front and center:

1. **Appointments** — Core daily schedule (`Day`, `Tomorrow`, `Week`, `From Today`, `All Time`), status transitions (`scheduled` → `checked_in` → `in_progress` → `completed` / `cancelled` / `no_show`), walk-in queue, live non-blocking amber overlap warning card (`GET /workspace/appointments/check-overlap`), reminders, 1-click service logging, and **past-appointment reconciliation**:
   - Computed org-timezone flags (`isPastDue`, `isPastDate`, `isOlderRecord`) using `online_booking_settings.missed_grace_minutes` (default `30` min).
   - Direct retroactive `scheduled -> completed`, `no_show`, and `cancelled` transitions (never altering `scheduled_start_at`/`scheduled_end_at`, never auto-marking `no_show`), with `retroactive` metadata recorded in `AuditLog`.
   - Separate outlined amber **`Past due`** badge (never merged with `·`), contextual **past-date filter banner** (`Show open only` + `Back to Today`), dismissible **`Needs Update`** review strip, `status=past_due` filter (plus `?past_due=1`), and **`Check In`** tucked inside `More` (`⋯`) behind a confirmation prompt on past dates (with an extra confirmation when >30 days old).
   - Waiting/active counts (`sidebarCounts.todayAppointments`) remain strictly scoped to today's scheduled date in the organization timezone so retroactive check-ins never inflate today's live queue.
2. **Online Booking** — Public mobile-first storefront (`/book/{slug}`) built for Facebook Page **"Book Now"** buttons, Instagram bios, Messenger/Viber/SMS replies, and printable desk standees:
   - Guided in-app **Go-Live Checklist** (`setupChecklist`, computed dynamically with zero schema migrations) and numbered Settings workflow (`1–6`: **Link & Go Live**, **Booking Mode**, **Hours, Breaks & Booking Window**, **Bookable Services**, **Slot Rules & Safety**, **Missed & Expired Alerts**).
   - 7-column Sun–Sat month calendar bounded by `max_advance_days` (computed in the organization's timezone, default `Asia/Manila`).
   - **Request-to-Book** (front-desk review) and **Instant Confirm** (auto-creates a linked `Appointment`) modes.
   - Strict non-overlapping default (`allow_overlapping_bookings = false`) with optional multi-slot capacity, symmetric `buffer_minutes`, lunch breaks, and holiday/blocked dates.
   - Pending request inbox with conflict detection, 1-click SMS/Messenger/Viber reply snippets, confirm/reschedule/decline actions, and intake form linking.
   - Signed `.ics` calendar downloads + Google Calendar handoff and **Book Online** QR Studio desk cards.
3. **Intake Queue** — Public RA 10173 intake and consent submissions waiting to be linked to new or existing **Clients** (or attached directly to unlinked appointments).
4. **Follow-Ups** — Overdue, Due Today, Upcoming, and Completed follow-up tracking with single and bulk reminders.
5. **Clients** — Searchable directory, Quick-View Drawer (in-place service logging and payment collection), alerts, attachments, CSV import, and printing.
6. **Service Records** — Chronological service history, auto-fill catalog templates, SC/PWD + VAT calculations, private attachments, and visit summaries.
7. **QR Studio** — Branded A6/A5/A4 standees for Intake Form, **Book Online**, Payment/QRPh, Website/Review, Guest Wi-Fi, and Custom QRs.
8. **Billing & Receipts** — Payment Ledger, optional Third-Party Payer / HMO Receivables, supplementary Payment Acknowledgment Receipts (A5, Thermal 80mm/58mm), and Financial Reports.
9. **Retail Inventory & Counter Checkout** *(optional Pro Add-Ons)* — Append-only stock ledger, barcode lookup, unified service + product cart, split tenders, void restocking, and supplementary Order Slips (`"THIS DOCUMENT IS NOT VALID FOR CLAIM OF INPUT TAX."`).

> **Confirmed `OPERATIONS` sidebar ordering** (`resources/js/components/app-sidebar.tsx`):
> `Appointments` → `Online Booking` → `Intake Queue` → `Follow-Ups` → `Clients` → `Service Records` → `QR Studio`.

---

## Online Booking Technical Reference

### Database Schema

- **New tables:**
  - `online_booking_settings` — per-organization storefront config, slug, mode (`request` | `instant`), weekly hours/breaks, blocked dates, `allow_overlapping_bookings` (boolean, default `false`), `max_concurrent_bookings`, `buffer_minutes`, `min_lead_time_minutes`, `max_advance_days`, branding, and notification overrides.
  - `online_booking_requests` — incoming booking requests/bookings with `reference_code` (`FLX-YYMM-XXXX`), service/price/duration snapshots, optional linked `appointment_id`, `idempotency_key`, `source_channel`, status (`pending` | `confirmed` | `rescheduled` | `declined` | `cancelled`), and staff notes.
- **Additive `folix-desktop` sync-safe columns:**
  - `service_catalog_items.is_bookable_online` (boolean, default `true`)
  - `service_catalog_items.booking_duration_minutes` (nullable integer)
  - `appointments.source` (nullable string, e.g., `'online_booking'`)

### Routes

- **Public (`/book/{slug}`):**
  - `GET /book/{slug}` — mobile-first storefront (`public.booking.show`)
  - `GET /book/{slug}/slots` — open slot availability without exposing PII (`public.booking.slots`)
  - `POST /book/{slug}` — submit booking request or instant booking (`public.booking.store`)
  - `GET /book/{slug}/calendar/{referenceCode}.ics` — signed RFC 5545 calendar download (`public.booking.ics`)
- **Workspace (`/workspace/online-booking`):**
  - `GET /workspace/online-booking` — requests inbox, share kit & settings UI
  - `GET /workspace/online-booking/slots` — staff reschedule slot picker (honors the request's stored `duration_minutes`)
  - `GET /workspace/online-booking/check-slug` — live slug availability check
  - `PATCH /workspace/online-booking/settings` — save storefront & capacity rules
  - `PATCH /workspace/online-booking/services` — toggle online visibility & custom durations
  - `POST /workspace/online-booking/requests/{onlineBookingRequest}/confirm` — confirm request & create linked appointment
  - `POST /workspace/online-booking/requests/{onlineBookingRequest}/reschedule` — move slot & update linked appointment
  - `POST /workspace/online-booking/requests/{onlineBookingRequest}/decline` — decline request & cancel linked scheduled appointment
- **Appointments overlap check:**
  - `GET /workspace/appointments/check-overlap` — live non-blocking conflict check against active appointments and unlinked pending online booking requests (excludes `cancelled`, `no_show`, touching back-to-back slots, linked requests, and `exclude_appointment_id`).

### Concurrency, Abuse & Overlap Guards

- **Slug safety (`BookingSlugService`):** Format validation (`3–50` lowercase alphanumeric + single hyphens), reserved-word list (`admin`, `book`, `intake`, `workspace`, `api`, etc.), and per-tenant uniqueness.
- **Transaction locking:** `DB::transaction()` + `lockForUpdate()` on the organization's `online_booking_settings` row serializes concurrent slot checks portably on both PostgreSQL (production/tests) and SQLite.
- **Overlap enforcement:**
  - `allow_overlapping_bookings` defaults to `false`, locking `effectiveMaxConcurrentBookings()` to `1` across availability, public submission (`request` & `instant`), `confirm()`, `reschedule()`, and inbox conflict badges without overwriting the saved `max_concurrent_bookings` value.
  - `buffer_minutes` is applied symmetrically before and after existing bookings (`buffer_minutes = 0` allows exact back-to-back touching slots).
  - Both `confirm()` and `reschedule()` exclude the request's own `id` and `appointment_id`.
- **Submission hardening:** Optional `idempotency_key` deduplication, server-side price/duration recomputation, and `company_website` honeypot field.
- **Rate limiters (`AppServiceProvider`):**
  - `online-booking-read`: `60/min` per `slug + IP`
  - `online-booking-submit`: `8/10min` per `slug + IP` and `3/10min` per `slug + SHA-256(canonical phone)`

### Queues, Notifications & Sent Mail

- `NewOnlineBookingNotification` — in-app database bell notification (`online_booking_received`).
- `NewOnlineBookingAlertMail` — staff/owner email alert (`ShouldQueue` + `ShouldQueueAfterCommit`).
- `OnlineBookingClientMail` — client confirmation, reschedule, received, or declined email with optional `.ics` attachment (`ShouldQueue` + `ShouldQueueAfterCommit`).
- All queued booking mailables run on the **default Redis queue** (no Supervisor configuration changes needed) and register headers via `CommunicationLogService::applyHeaders()` for **Sent Mail & Messages**.

### Search Indexing Posture

- `app.folixdesk.com` currently restricts search crawling via `public/robots.txt` (`Disallow: /`) and `resources/views/app.blade.php` (`<meta name="robots" content="noindex, nofollow" />`) so organic search traffic concentrates on `folixdesk.com`.
- If public storefront pages should ever be indexed in the future, `/book/` can be selectively allowed in `robots.txt` and per-route robots meta tags.

---

## Staff Onboarding Workflow (Online Booking)

1. Go to **Operations → Online Booking → Settings** and toggle the link to **Live**.
2. Verify your public **Slug** (`/book/your-business`) and choose **Request to Book** (recommended) or **Instant Confirm**.
3. Set weekly operating hours, lunch breaks, blocked dates/holidays, overlap rule (**Allow overlapping bookings** off by default), buffer/notice minutes, and **Max Advance Days**.
4. Pick which services appear online and optionally override their booking duration.
5. Open **Share & Embed** to copy your main link, channel-tagged links (`?src=fb|ig|sms|viber`), and ready-made SMS/Messenger/Viber reply templates.
6. Click **Create "Book Online" QR Card** to print an A6/A5/A4 desk standee in **QR Studio**.
7. Paste your Facebook link into your Facebook Page **"Book Now"** action button and your Instagram bio.

---

## Local Development & Deployment

- **CI checks:** `composer ci:check` (Pint, PHPStan Level 7, PHPUnit 12 on PostgreSQL) and `pnpm check && pnpm build` (TypeScript, ESLint, Vite).
- **Wayfinder types:** `php artisan wayfinder:generate --with-form` (generated files under `resources/js/actions` and `resources/js/routes` are gitignored).
- **Production deploy (`.github/workflows/deploy-lightsail.yml`):** Automatically builds Vite assets, pulls `main`, installs Composer dependencies (`--no-dev`), syncs `public/build`, and runs `php artisan migrate --force`, `php artisan optimize`, `php artisan queue:restart`, and `sudo systemctl reload php8.4-fpm` on push to `main`. No Supervisor change is required for Online Booking.
