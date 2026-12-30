# Saimify Backend API

A production-quality backend API for a Spotify-like music streaming app.
This service provides user authentication, streaming metadata, playlist
management, subscription payments, admin controls, notifications, and
Stripe-powered plan management.

## Table of Contents

- [Features](#features)
- [Tech Stack](#tech-stack)
- [Requirements](#requirements)
- [Environment Variables](#environment-variables)
- [Installation](#installation)
- [Development](#development)
- [Demo Content](#demo-content)
- [Production](#production)
- [Testing](#testing)
- [Scripts](#scripts)
- [API Documentation](#api-documentation)
- [Routes Summary](#routes-summary)
- [Stripe & Plan Sync](#stripe--plan-sync)
- [Google OAuth](#google-oauth)
- [Security](#security)
- [Admin & Webhook Notes](#admin--webhook-notes)
- [Useful Files](#useful-files)

## Features

- Email/password authentication with JWT access and refresh tokens
- Google OAuth login
- Role-based access control (`user`, `artist`, `admin`)
- Music upload, streaming, and play tracking
- Playlist management and queue controls
- Likes, history, notifications, and user profiles
- Stripe subscription billing and plan catalog sync
- ImageKit avatar uploads
- Rate limiting, CORS, Helmet security headers, cross-site request (CSRF) checks
- Swagger/OpenAPI documentation
- Graceful shutdown and MongoDB connection observability

## Tech Stack

- Node.js v20+
- Express.js
- MongoDB + Mongoose
- Passport.js + passport-google-oauth20
- JWT + cookies
- Stripe billing
- ImageKit uploads
- Multer file handling
- Express Validator
- Jest + Supertest + mongodb-memory-server

## Requirements

- Node.js >= 20.0.0
- npm
- MongoDB connection string
- Stripe account with webhook endpoint configured
- Google OAuth credentials
- ImageKit account for avatar storage
- A Brevo API key for email delivery (optional in development)

## Environment Variables

Create a `.env` file in the project root with the following values:

```env
NODE_ENV=development
PORT=3000

MONGO_URI=
CLIENT_URL=
ALLOWED_ORIGINS=

JWT_ACCESS_SECRET=
JWT_REFRESH_SECRET=
REFRESH_TOKEN_HMAC_SECRET=
ACCESS_TOKEN_EXPIRES=15m
REFRESH_TOKEN_EXPIRES=7d

STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
STRIPE_SUCCESS_URL=
STRIPE_CANCEL_URL=
STRIPE_AUTOMATIC_TAX=false

IMAGE_KIT_PUBLIC_KEY=
IMAGE_KIT_PRIVATE_KEY=
IMAGE_KIT_URL_ENDPOINT=

GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_CALLBACK_URL=

ADMIN_SEED_EMAIL=
ADMIN_SEED_PASSWORD=

EMAIL_FROM=
BREVO_API_KEY=
```

### Required at boot

The server will refuse to start if any of these are missing:

- `PORT`
- `MONGO_URI`
- `JWT_ACCESS_SECRET`
- `JWT_REFRESH_SECRET`
- `REFRESH_TOKEN_HMAC_SECRET`
- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `IMAGE_KIT_PUBLIC_KEY`
- `IMAGE_KIT_PRIVATE_KEY`
- `IMAGE_KIT_URL_ENDPOINT`
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `GOOGLE_CALLBACK_URL`
- `ADMIN_SEED_EMAIL`
- `ADMIN_SEED_PASSWORD`
- `CLIENT_URL`

### Optional but recommended

- `ALLOWED_ORIGINS` — comma-separated list of allowed origins for CORS
- `BREVO_API_KEY`, `EMAIL_FROM` — email delivery through the HTTPS API of Brevo

### Test environment

A safe `.env.test` file is included and is used during test execution.
It contains dummy values and does not require real Stripe, ImageKit, or
email credentials.

## Installation

```bash
npm install
```

## Development

Use the development server with nodemon:

```bash
npm run dev
```

Then open:

- `http://localhost:3000/health` — health check
- `http://localhost:3000/api-docs` — Swagger UI (development only)

### Local frontend / backend integration (cookies & dev proxy)

During development the frontend runs on Vite (default `http://localhost:5173`) and the backend on Express (default `http://localhost:3000`).

To avoid third-party cookie restrictions (browsers blocking cookies when the API is on a different origin), the frontend uses a same-origin `/api` path and Vite's `server.proxy` to forward `/api/*` requests to the backend. This ensures authentication cookies set by the backend are stored and sent by the browser for subsequent API calls.

Key points:
- Keep `VITE_API_BASE_URL` empty in `frontend/.env` during local development so the client uses the proxied `/api` path.
- In `frontend/vite.config.js` the `server.proxy` should point `/api` to your backend (e.g. `http://localhost:3000`).
- Do NOT try to workaround the problem by weakening cookie security (SameSite/HttpOnly) — the correct fix is same-origin dev requests via the proxy or serving the frontend under the same origin as the backend.

If you expose your backend through a public tunnel (ngrok) for sharing, either:
- Run the frontend through the same tunnel/domain, or
- Configure the tunnel to preserve CORS and cookie behavior and avoid third-party cookies; however this is fragile across browsers and not recommended for regular development.

## Demo Content

The songs on the live site are public domain music from the
[Free Music Archive](https://freemusicarchive.org/), released by their artists
under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The artist pages were made for
this demo, the artists themselves have nothing to do with Saimify. The covers
were drawn for this project.

| Artist | Album | Songs |
|---|---|---|
| [HoliznaCC0](https://freemusicarchive.org/music/holiznacc0/) | After Dark | [Skill Test](https://freemusicarchive.org/music/holiznacc0/after-dark/skill-test/), [Wolf](https://freemusicarchive.org/music/holiznacc0/after-dark/wolf-1/) |
| [HoliznaCC0](https://freemusicarchive.org/music/holiznacc0/) | Spring Woke Me Up | [Hope On Repeat](https://freemusicarchive.org/music/holiznacc0/spring-woke-me-up/hope-on-repeat/), [Toy Box](https://freemusicarchive.org/music/holiznacc0/spring-woke-me-up/toy-box/) |
| [HoliznaCC0](https://freemusicarchive.org/music/holiznacc0/) | Nature Spirit | [Kodama](https://freemusicarchive.org/music/holiznacc0/nature-spirit/kodama/), [Kitsune](https://freemusicarchive.org/music/holiznacc0/nature-spirit/kitsune/) |
| [HoliznaCC0](https://freemusicarchive.org/music/holiznacc0/) | Public Domain Lofi | [Bubbles](https://freemusicarchive.org/music/holiznacc0/public-domain-lofi/bubbles-lofi-bright-relaxed/), [Doodles](https://freemusicarchive.org/music/holiznacc0/public-domain-lofi/doodles-lofi-happy-mp3/), [Calm Currents](https://freemusicarchive.org/music/holiznacc0/public-domain-lofi/calm-currents-lofi-relax-calm/), [Tokyo Sunset](https://freemusicarchive.org/music/holiznacc0/public-domain-lofi/tokyo-sunset-lofi-peaceful-soft/) |
| [Komiku](https://freemusicarchive.org/music/Komiku/) | Helice Awesome Dance Adventure !! | [Rosa's Theme](https://freemusicarchive.org/music/Komiku/Helice_Awesome_Dance_Adventure_/rosas-theme/), [The Test](https://freemusicarchive.org/music/Komiku/Helice_Awesome_Dance_Adventure_/the-test/), [Cliff Road Fight](https://freemusicarchive.org/music/Komiku/Helice_Awesome_Dance_Adventure_/cliff-road-fight/), [A calm moment to remember before taking the dangerous road](https://freemusicarchive.org/music/Komiku/Helice_Awesome_Dance_Adventure_/a-calm-moment-to-remember-before-taking-the-dangerous-road/) |

`backend/demo/catalog.json` lists them. To load them into your own database,
download the songs, name the files after the `slug` in the catalog
(`bubbles.mp3`) and run this from the `backend` folder:

```bash
node src/scripts/seedDemoData.js <folder with the mp3 files>
```

Set `DEMO_ARTIST_PASSWORD` first if you want to log in as one of the artists.

## Production

### Vercel (the live site)

One Vercel project serves the front end and the API under the same address.
`vercel.json` builds the front end and sends every `/api` request to
`api/index.js`, which runs the Express app as a function.

1. Import the repository in Vercel. Leave the root directory empty.
2. Add the variables of `backend/.env.example` under Settings, Environment
   Variables, with these differences:
   - `CLIENT_URL` and `ALLOWED_ORIGINS`: the address of the site.
   - `GOOGLE_CALLBACK_URL`: `<site>/api/auth/google/callback`. The same address
     has to be an authorized redirect URI in the Google Cloud Console.
   - `STRIPE_SUCCESS_URL` and `STRIPE_CANCEL_URL`:
     `<site>/billing?checkout=success` and `<site>/billing?checkout=cancel`.
   - Add `NODEJS_HELPERS=0`. Otherwise Vercel reads the request body before
     Express does, and the Stripe signature check needs the original body.
   - Leave out `NODE_ENV` and `PORT`. Vercel sets them, and with
     `NODE_ENV=production` the build would not install the build tools.
3. In Stripe, point the webhook to `<site>/api/webhook`.
4. Deploy again after every change of a variable.

Good to know:

- Vercel accepts 4.5 MB per request, so the front end stops uploads above 4 MB
  (`VITE_MAX_UPLOAD_MB`).
- Login, demo and payment requests are counted in the database, so all instances
  of the function share one limit. The other request limits are counted in memory
  by each instance.
- `regions` in `vercel.json` should be the region of the database.

### Docker (own server)

The repository also includes an API image and a Compose file for the API plus
MongoDB.

1. Copy `backend/.env.example` to `.env` and replace every placeholder. Set
   `NODE_ENV=production`, the public front end address in `CLIENT_URL` and the
   front end origin in `ALLOWED_ORIGINS`.
2. Build the front end with `VITE_API_BASE_URL` set to the public API address
   including `/api`, and put `frontend/dist` on a static host.
3. Start the API and MongoDB:

```bash
docker compose up -d --build
```

The API container waits for MongoDB and exposes `/health` on port 3000. Use
that endpoint for the health check of your reverse proxy or platform.

Without a container:

```bash
npm start
```

## Testing

Run the full test suite:

```bash
npm test
```

Watch mode:

```bash
npm run test:watch
```

Coverage:

```bash
npm run test:coverage
```

## Scripts

- `npm run dev` — start server with nodemon
- `npm start` — start server normally
- `npm test` — run Jest tests in-band
- `npm run test:watch` — run tests in watch mode
- `npm run test:coverage` — run tests with coverage report
- `npm run lint` — run ESLint

## API Documentation

Base API path:

```bash
http://localhost:3000/api
```

Health endpoint:

```bash
http://localhost:3000/health
```

Swagger docs (development only):

```bash
http://localhost:3000/api-docs
```

## Routes Summary

### Auth

- `POST /api/auth/register` — register new user
- `POST /api/auth/login` — login with email/username + password
- `GET /api/auth/google` — start Google OAuth login
- `GET /api/auth/google/callback` — Google OAuth callback
- `POST /api/auth/forgot-password` — request password reset email
- `POST /api/auth/reset-password` — reset password with token
- `POST /api/auth/refresh-token` — refresh access token
- `POST /api/auth/logout` — logout

### Music

Public:

- `GET /api/music/all-songs` — list public songs
- `GET /api/music/all-albums` — list public albums
- `GET /api/music/albums/:albumId` — get album details
- `GET /api/music/search/songs?q=` — search songs
- `GET /api/music/search/artists?q=` — search artists
- `GET /api/music/trending` — trending songs

Authenticated:

- `POST /api/music/play/:songId` — register a play
- `GET /api/music/stream/:songId` — redirects to the audio file on the CDN
- `GET /api/music/history` — get play history

### Users

- `GET /api/users/me` — get current profile
- `GET /api/users/me/features` — get current plan feature flags
- `PATCH /api/users/me` — update profile
- `POST /api/users/me/avatar` — upload avatar image
- `PATCH /api/users/set-password` — set password for Google-only account
- `POST /api/users/artist/request` — request verified artist access

### Playlists

- `POST /api/playlists` — create playlist
- `POST /api/playlists/add-song` — add song to playlist
- `POST /api/playlists/remove-song` — remove song from playlist
- `GET /api/playlists/user` — get current user playlists
- `GET /api/playlists/:playlistId` — get playlist details
- `DELETE /api/playlists/:playlistId` — delete playlist

### Queue

- `POST /api/queue/add` — add song to queue
- `POST /api/queue/shuffle` — toggle shuffle
- `POST /api/queue/repeat` — toggle repeat
- `GET /api/queue/current` — get current queue song
- `POST /api/queue/next` — skip to next song
- `POST /api/queue/prev` — previous song
- `GET /api/queue/all` — get all queue songs
- `DELETE /api/queue/clear` — clear queue

### Likes

- `POST /api/likes/like` — like a song
- `POST /api/likes/unlike` — unlike a song
- `GET /api/likes/likes/:songId` — get like count and user like status

### Notifications

- `GET /api/notifications` — list user notifications
- `GET /api/notifications/unread-count` — unread count
- `PATCH /api/notifications/:id/read` — mark one read
- `PATCH /api/notifications/read-all` — mark all read
- `POST /api/notifications/announce` — admin broadcast announcement

### Payment

- `GET /api/payment/plans` — list available subscription plans
- `POST /api/payment/checkout` — create Stripe Checkout session
- `POST /api/payment/change-plan` — upgrade/downgrade subscription
- `GET /api/payment/subscription/status` — current subscription status
- `GET /api/payment/history` — payment history
- `POST /api/payment/billing-portal` — open Stripe Billing Portal
- `DELETE /api/payment/subscription` — cancel subscription
- `POST /api/payment/subscription/resume` — resume a cancelled subscription

### Admin

- `GET /api/admin/artists/pending` — list pending artist requests
- `PATCH /api/admin/artists/:userId/approve` — approve artist request
- `PATCH /api/admin/artists/:userId/reject` — reject artist request
- `PATCH /api/admin/users/:userId/ban` — ban user
- `PATCH /api/admin/users/:userId/unban` — unban user
- `GET /api/admin/plans/cache` — inspect plan cache status
- `POST /api/admin/plans/resync` — resync one Stripe product
- `POST /api/admin/plans/resync-all` — resync all Stripe products
- `POST /api/admin/announcements` — send global announcement

### Webhook

- `POST /api/webhook` — Stripe webhook endpoint

> Note: `/api/webhook` uses `express.raw()` and must receive Stripe's
> raw request body for signature verification.

## Stripe & Plan Sync

- Plans are stored in MongoDB and synced from Stripe via webhooks.
- The free plan is hard-coded in the app and does not require Stripe.
- A one-time bootstrap script exists to populate Stripe products into
  the plan catalog from Stripe:

```bash
node src/scripts/syncPlans.js
```

- Webhooks for Stripe product and price changes keep the plan catalog
  up to date automatically.
- If a webhook is missed, use the admin endpoints or rerun the script.
- Stripe may send an event late, twice, or in the wrong order. So an event is
  only a hint: what is saved about a subscription is asked from Stripe at that
  moment, and every handler can run again without harm
  (`src/services/stripeWebhook.service.js`).

## Google OAuth

- Google login is handled through `passport-google-oauth20`.
- The callback URL must match the `GOOGLE_CALLBACK_URL` env var.
- The app uses a short-lived `oauth_state` cookie to protect against
  CSRF during OAuth flow.

## Security

- The login cookies are `HttpOnly` and `SameSite=None`, so every request that
  can change something is also checked for the page it comes from
  (`src/middlewares/crossSite.middleware.js`).
- When Google is linked to an account whose email was never confirmed, the old
  password and all old sessions are removed. Nobody can prepare an account and
  wait for the real owner.
- Audio files are private at the CDN. After the plan check the API gives a signed
  link that works for one to two hours. The path of a file is not part of any
  list or search result.
- A plan limit counts different songs per day in the database, in one atomic
  step. Repeated or faked requests for the same song change nothing.
- Private songs and albums are only returned to their artist and to admins.
- `tests/security.test.js` replays these attacks against the real app.

## Admin & Webhook Notes

- `src/config/env.js` validates required boot-time environment variables.
- `src/config/db.js` loads the Stripe-backed plan cache before the app
  accepts traffic.
- `src/config/indexes.js` builds the database indexes once after an index was
  added or changed in a model, not at every start.
- `src/app.js` enables CORS, helmet security headers, rate limiting in
  production, and request logging.
- `server.js` handles uncaught exceptions, unhandled promise rejections,
  and graceful shutdown.

## Useful Files

- `server.js` — application entry point
- `src/app.js` — Express app setup
- `src/config/env.js` — environment validation
- `src/config/db.js` — MongoDB connection + plan cache boot
- `src/config/swagger.js` — OpenAPI / swagger setup
- `src/routes/*.js` — API route definitions
- `src/controllers/*.js` — business logic
- `src/models/*.js` — Mongoose schemas
- `src/middlewares/*.js` — auth, validation, rate limiting, access control
- `src/scripts/syncPlans.js` — one-time Stripe plan bootstrap
- `src/scripts/seedAdmin.js` — local admin seeding utility
- `.env.test` — safe test environment values

## License

ISC