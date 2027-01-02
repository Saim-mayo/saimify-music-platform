# Settings and hosting

## Settings

`backend/.env.example` holds every setting with an explanation. Copy it to `.env`
in the main folder and fill in your own values.

The server does not start when one of these is missing:

| Setting | What it is for |
|---|---|
| `MONGO_URI` | The database. Payments use transactions, so they need a replica set. A MongoDB Atlas cluster is one |
| `CLIENT_URL` | The address of the front end, for links in emails |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `REFRESH_TOKEN_HMAC_SECRET`, `OAUTH_EXCHANGE_SECRET` | Keys for the login, long random texts that are all different |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Payments |
| `IMAGE_KIT_PUBLIC_KEY`, `IMAGE_KIT_PRIVATE_KEY`, `IMAGE_KIT_URL_ENDPOINT` | Songs and pictures |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL` | Google login |
| `ADMIN_SEED_EMAIL`, `ADMIN_SEED_PASSWORD` | The first admin, made with `node src/scripts/seedAdmin.js` |

Not needed for the start, but useful:

- `ALLOWED_ORIGINS`: other addresses that may call the API, with commas between them.
- `BREVO_API_KEY` and `EMAIL_FROM`: emails. Without them the server prints the
  links on the console in development.

### Plans

The plans live in Stripe. This command, in the `backend` folder, reads them once.
After that Stripe reports every change through the webhook:

```bash
node src/scripts/syncPlans.js
```

## Vercel (the live site)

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

### Is it live?

The green tick of Vercel only says that the front end could be built. So
`.github/workflows/live.yml` asks the real site: after every merge until the new
commit runs, and every hour. It wants the page, its script and one song. The
answer stands on GitHub under Actions, "Live site". Red means that a visitor sees
it too, so look into the logs at Vercel first. By hand, for any address:

```bash
node backend/src/scripts/checkLive.js https://saimify-music-platform.vercel.app
```

- The commit comes from `VERCEL_GIT_COMMIT_SHA`, a system variable of Vercel. In
  an older project these may have to be switched on under Settings, Environment
  Variables.
- GitHub stops the hourly run after 60 days without a commit.

## Docker (own server)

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
