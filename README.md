# Next Step Pro Climbing

**Booking, coaching and back office for a climbing school, running in production at [nextsteppro.pl](https://nextsteppro.pl).**

[![CI Backend](https://github.com/NextStepProDev/next-step-pro-climbing-project/actions/workflows/ci-backend.yml/badge.svg)](https://github.com/NextStepProDev/next-step-pro-climbing-project/actions/workflows/ci-backend.yml)
[![CI Frontend](https://github.com/NextStepProDev/next-step-pro-climbing-project/actions/workflows/ci-frontend.yml/badge.svg)](https://github.com/NextStepProDev/next-step-pro-climbing-project/actions/workflows/ci-frontend.yml)
![Java 25](https://img.shields.io/badge/Java-25-orange) ![Spring Boot 4](https://img.shields.io/badge/Spring%20Boot-4-6DB33F) ![React 19](https://img.shields.io/badge/React-19-61DAFB) ![PostgreSQL 18](https://img.shields.io/badge/PostgreSQL-18-336791)

Clients book trainings and courses from a public calendar. Athletes coached one-on-one get a training plan they share with their coach, with goals, weight trend, statistics and a private chat. The coach runs everything else from one admin panel: dates, invitations, waitlists, payments, content in three languages.

![Athlete zone: goals, trophy chest and the shared training plan](docs-assets/screenshots/athlete-zone.webp)

<sub>All screenshots show fictional demo data on a local instance.</sub>

## A quick look

| | |
|---|---|
| ![Booking calendar, week view](docs-assets/screenshots/booking-week.webp) | ![Coach view of an athlete: goals and plan](docs-assets/screenshots/coach-goals.webp) |
| **Booking calendar.** Week view with open, full and unavailable dates and a multi-day course. Availability is computed per viewer. | **Coach view of an athlete.** Same component as the athlete's own view, with goal management on top. |
| ![Training statistics with a 12-month heatmap](docs-assets/screenshots/athlete-stats.webp) | ![Weight trend chart](docs-assets/screenshots/athlete-weight.webp) |
| **Training statistics.** Live-derived, never cached: streaks, attendance, RPE distribution, activity heatmap. | **Weight trend.** Raw readings in the database, a 7-day trend computed in the app. A weight goal closes itself only from a confirmed trend. |
| ![Settlements panel](docs-assets/screenshots/settlements.webp) | <img src="docs-assets/screenshots/mobile-athlete.webp" alt="Training plan on a phone" width="300"> |
| **Settlements.** What each person owes and what they paid are separate facts; payments are allocated oldest-debt-first. | **On a phone.** The month grid becomes a dot grid: shape tells the entry kind, colour its status. |

## Architecture

```mermaid
flowchart LR
    user([Browser]) --> cf[Cloudflare<br/>proxy, DNS]
    cf -->|443, Cloudflare IPs only| npm[Nginx Proxy Manager<br/>Let's Encrypt]
    npm --> fe[nginx + React SPA<br/>pre-rendered public routes]
    fe -->|/api| be[Spring Boot API<br/>Java 25]
    be --> db[(PostgreSQL 18<br/>Flyway)]
    be --> files[(Uploads volume)]
    be --> smtp[SMTP]
    gh[GitHub Actions] -->|tests, Trivy scan| ghcr[GHCR images]
    ghcr -->|manual deploy + smoke tests| npm
    db -. nightly pg_dump .-> backup[(Encrypted offsite<br/>rclone crypt)]
```

One VM (Oracle Cloud free tier, ARM, 6 GB) runs everything in Docker Compose. Backend and frontend are separate images built by CI from tested artifacts and deployed by a manual workflow that fails if the smoke tests or the SEO routing checks fail.

## Decisions worth a look

Each of these closes a class of bug, not a single one.

- **Money is addressed by (date, person), never by reservation.** A three-day course is three reservation rows, one per day. Pricing a reservation would charge the course three times. The same addressing serves chat threads and invitation seats, so "one bill per person" comes from the structure instead of from deduplication someone has to remember.
- **Time is always `Europe/Warsaw`, explicitly.** The server runs in UTC and stores local dates and times. A bare `now()` is off by two hours in summer, so an architecture test fails the build on it. The frontend follows the same rule, and its whole test suite runs a second time in `America/New_York` to catch code that reads the device clock.
- **Health data stays behind consent, enforced by the backend.** Weight, RPE and feedback are special-category data under GDPR Art. 9. Every athlete endpoint goes through one gate that checks the flag and the consent; revoking athlete status revokes the consent. The coach still sees the plan but not health data until the athlete consents again.
- **Private data cannot leak through a shared payload.** Calendar responses are served to anonymous visitors and cached. Money and private admin notes therefore live in their own packages, and tests fail the build if any other package references their types. One test also plants a recognisable amount and checks that it never appears in serialised calendar responses.
- **Shared plans use optimistic locking that actually works.** `@Version` alone only catches writes microseconds apart. The version travels in the DTO and back in the request, so a coach saving a form opened before the athlete's change gets a 409 instead of silently overwriting it.
- **Tokens in `localStorage`, on purpose.** The usual objection is that an injected script could read them. A script injected through user content cannot run here in the first place: the CSP allows `script-src 'self'` only, so inline scripts, `on*` handlers and `eval` are refused by the browser, and user text is escaped on the server and again when rendered. Should a refresh token leak anyway, rotation with reuse detection revokes every session of that person the moment the thief and the owner both use it.
- **One small server, on purpose.** Cache, rate limits and semaphores live in memory. That rules out horizontal scaling, which this load does not need; k6 load tests in `next-step-pro-climbing-hub/loadtest/` check the headroom, and the server costs nothing.

## Features

**Booking.** Month, week and day calendars. Concurrency-safe reservations with pessimistic locking. Waitlists for slots and events with offers that hold the freed seat. Named invitation seats with per-viewer availability. Time proposals and reschedule requests. Unavailability and cancellation as two separate tools.

**Athlete zone.** A training plan shared by coach and athlete, with trainings and all-day tasks (calorie limits, sleep), RPE on completion, goals over three horizons, weight trend, statistics, a template library, materials up to six files per entry, a calendar clipboard that can paste into another athlete's plan, and a private chat with photo and PDF attachments (EXIF stripped).

**Climbing logbook.** Ascents in sport, trad and bouldering with grade pyramids, statistics, export and an opt-out public list.

**Back office.** Settlements, monthly subscriptions and bulk payouts. Private notes per date. Unread badges. A ⌘K command palette. An activity log. A GDPR data export per user. A chat with clients and guests.

**Content.** A block editor for news and courses, translation groups in PL, EN and ES, a gallery, videos, image focal points, drafts saved locally so an accidental close does not lose an article.

**Security.** JWT with refresh-token reuse detection, Google OAuth, a strong-password policy including a Have I Been Pwned check, per-endpoint rate limits, account lockout, private files served only through ownership checks, and image re-encoding that strips metadata.

## Quality

| | |
|---|---|
| Backend tests | 1,700+ (JUnit 5, integration tests against real PostgreSQL via Testcontainers) |
| Frontend tests | 1,100+ (Vitest + Testing Library), Playwright end-to-end in CI |
| Architecture gates | 40+ tests that read the source tree and fail the build on a whole class of mistake |
| CI | full test suites, typecheck, lint, `npm audit`, Trivy image scan, GitHub Actions pinned to commit SHAs |
| Dependencies | Dependabot, weekly |

A few of the architecture gates: an admin endpoint without `@PreAuthorize`, `@Transactional` on a method Spring cannot proxy, a translation key missing in one language, a raw `fetch` outside the API client, a cache invalidation aimed at a key nobody queries, a mail template that inserts user input without escaping, `toLowerCase()` without a locale. Each one exists because the mistake had already survived at least one review.

## How it's built

A solo project developed with Claude Code as a pair programmer. I set the requirements, make the design decisions, review every change and own the production system: its deploys, backups and incidents. Many of the gates above exist so that neither I nor the assistant can repeat a mistake that has already happened once.

## Tech stack

**Backend:** Java 25, Spring Boot 4, Spring Security 7 (JWT, OAuth2), Spring Data JPA, PostgreSQL 18, Flyway, Caffeine, Spring Mail, springdoc-openapi, JSpecify.
**Frontend:** React 19, TypeScript 6, Vite 8, Tailwind CSS 4, TanStack Query 5, React Router 7, i18next (PL, EN, ES).
**Infrastructure:** Docker Compose, GitHub Actions, GHCR, Cloudflare, Nginx Proxy Manager, Trivy, k6.

## Run it locally

Requirements: Java 25, Node.js 26 (see `.nvmrc`), Docker.

```bash
# 1. PostgreSQL and Mailhog
cd next-step-pro-climbing-hub && docker compose -f docker-compose.dev.yml up -d

# 2. Backend on :8080 (dev profile; Swagger UI at /swagger-ui.html)
cd next-step-pro-climbing-backend && ./gradlew bootRun

# 3. Frontend on :5173
cd next-step-pro-climbing-frontend && npm install && npm run dev
```

Mailhog catches outgoing mail at `http://localhost:8025`. Environment variables are listed in `next-step-pro-climbing-hub/.env.example`.

## Repository layout

```
next-step-pro-climbing-backend/    Spring Boot API, packaged by domain
next-step-pro-climbing-frontend/   React SPA
next-step-pro-climbing-hub/        Docker Compose (dev/prod), provisioning, backups, load tests
.github/workflows/                 CI, image builds, deploy
VERSION                            application version, bumped with every release
```

## Operations

- **Deploy:** merging to `main` builds and scans the images. Production is updated by a manual workflow, one run at a time, followed by smoke and SEO checks that run on the server itself (nginx is asked on `127.0.0.1` under the site's host name, so Cloudflare's Bot Fight Mode cannot turn a healthy release red).
- **Backups:** nightly `pg_dump` plus an uploads archive, encrypted before leaving the server, kept 7 days locally and 40 days offsite, with a healthcheck ping on every run. The restore procedure and the quarterly restore drill are in [`next-step-pro-climbing-hub/RESTORE.md`](next-step-pro-climbing-hub/RESTORE.md).

## License

[MIT](LICENSE)
