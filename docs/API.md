# API

Everything below is JSON. On the live site the addresses start with
`https://saimify-music-platform.vercel.app`, on your computer with `http://localhost:3000`.
`backend/tests/apiDocs.test.js` compares this list with the app, so it is complete.
`backend/tests/doors.test.js` tries every address as somebody who may not use it.

**Who** says who may call an address:

- *everybody*: no login needed
- *user*: every account that is logged in
- *artist*: an account that an admin confirmed as an artist
- *owner*: the artist who uploaded it, or an admin
- *admin*: an admin

A login sets two cookies. Clients that are not a browser can send the access token
as `Authorization: Bearer <token>`. With `NODE_ENV=development` the login answer
contains the tokens, and `/api-docs` shows the same API in Swagger.

| Answer | Meaning |
|---|---|
| 401 | Not logged in, or the access token has expired |
| 403 | Logged in, but not allowed, or the plan does not include it |
| 429 | Too many requests, see `backend/src/config/limits.js` |

## Login and account

| Address | Who | What it does |
|---|---|---|
| `POST /api/auth/register` | everybody | Creates an account and sends the email to confirm it |
| `POST /api/auth/login` | everybody | Logs in with an email or a username, and a password |
| `POST /api/auth/demo` | everybody | Makes a demo account for 7 days and logs in |
| `GET /api/auth/google` | everybody | Starts the Google login |
| `GET /api/auth/google/callback` | everybody | Google sends the browser back to this address |
| `POST /api/auth/oauth/exchange` | everybody | Turns the one-time code of the Google login into the login cookies |
| `POST /api/auth/verify-email` | everybody | Confirms an email address with the token from the email |
| `GET /api/auth/verify-email` | everybody | The same, with the token in the address |
| `POST /api/auth/resend-verification` | everybody | Sends the email to confirm an address again |
| `POST /api/auth/forgot-password` | everybody | Sends an email with a link for a new password |
| `POST /api/auth/reset-password` | everybody | Sets a new password with the token from the email, and ends all logins |
| `POST /api/auth/refresh-token` | everybody | Gives new tokens for a valid refresh token |
| `POST /api/auth/logout` | everybody | Ends the login on this device |
| `GET /api/users/me` | user | Your profile. For a demo account also `demoEndsAt`, the time when it ends |
| `PATCH /api/users/me` | user | Changes your profile |
| `GET /api/users/me/features` | user | What your plan includes |
| `POST /api/users/me/avatar` | user | Uploads your picture |
| `PATCH /api/users/set-password` | user | Sets a password for an account that was made with Google |
| `POST /api/users/artist/request` | user | Asks to be confirmed as an artist |

A demo account is a *user* and an *artist* with the highest plan. Its songs, albums and
playlists are always private, and it can upload 12 files. When its room is full, or the room
of all demo accounts together (100 files in 24 hours), the answer is 429. The *admin*
addresses show it invented people and change nothing. Paying, setting a password and asking
to be an artist answer 403.

## Songs and albums

| Address | Who | What it does |
|---|---|---|
| `GET /api/music/all-songs` | everybody | Public songs, page by page. `?source=youtube` gives only the songs that play through YouTube, `?source=upload` only the others |
| `GET /api/music/all-albums` | everybody | Public albums |
| `GET /api/music/albums/:albumId` | everybody | One album. A private one only opens for its owner |
| `GET /api/music/search/songs?q=` | everybody | Searches songs by title and singer |
| `GET /api/music/search/artists?q=` | everybody | Searches artists |
| `GET /api/music/trending` | everybody | The songs with the most plays |
| `GET /api/music/artist/:artistId/songs` | user | The songs of an artist |
| `GET /api/music/can-stream/:songId` | user | Asks if your plan lets you play a song, without playing it |
| `GET /api/music/stream/:songId` | user | Checks the plan, then sends the browser to a signed link at the CDN |
| `GET /api/music/download/:songId` | user | A signed link for a download, for plans with downloads |
| `POST /api/music/play/:songId` | user | Counts a play and adds the song to your history |
| `GET /api/music/history` | user | The songs you played |
| `GET /api/music/my-songs` | artist | Your own songs, also private ones |
| `GET /api/music/my-albums` | artist | Your own albums |
| `POST /api/music/upload` | artist | Uploads a song, with a cover if you like |
| `POST /api/music/album` | artist | Creates an album |
| `PATCH /api/music/:songId` | owner | Changes a song |
| `DELETE /api/music/:songId` | owner | Deletes a song |
| `PATCH /api/music/albums/:albumId` | owner | Changes an album |
| `DELETE /api/music/albums/:albumId` | owner | Deletes an album |

## Playlists

| Address | Who | What it does |
|---|---|---|
| `GET /api/playlists/user` | user | Your playlists |
| `GET /api/playlists/:playlistId` | user | One playlist: your own, or a public one |
| `POST /api/playlists` | user | Creates a playlist |
| `PUT /api/playlists/:playlistId` | user | Changes your playlist |
| `DELETE /api/playlists/:playlistId` | user | Deletes your playlist |
| `POST /api/playlists/add-song` | user | Adds a song |
| `POST /api/playlists/remove-song` | user | Removes a song |

## Queue

| Address | Who | What it does |
|---|---|---|
| `GET /api/queue/all` | user | All songs in your queue |
| `GET /api/queue/current` | user | The song that is playing |
| `POST /api/queue/set` | user | Replaces the queue, for example with an album |
| `POST /api/queue/add` | user | Adds a song |
| `POST /api/queue/next` | user | Goes to the next song |
| `POST /api/queue/prev` | user | Goes back one song |
| `POST /api/queue/shuffle` | user | Turns shuffle on or off |
| `POST /api/queue/repeat` | user | Turns repeat on or off |
| `DELETE /api/queue/clear` | user | Empties the queue |

## Likes and notifications

| Address | Who | What it does |
|---|---|---|
| `POST /api/likes/like` | user | Likes a song |
| `POST /api/likes/unlike` | user | Takes the like back |
| `GET /api/likes/user` | user | The songs you like |
| `GET /api/likes/likes/:songId` | user | How many likes a song has, and if one is yours |
| `GET /api/notifications` | user | Your notifications |
| `GET /api/notifications/unread-count` | user | How many you have not read |
| `PATCH /api/notifications/:id/read` | user | Marks one as read |
| `PATCH /api/notifications/read-all` | user | Marks all as read |
| `POST /api/notifications/announce` | admin | Sends a message to everybody |

## Plans and payment

| Address | Who | What it does |
|---|---|---|
| `GET /api/payment/plans` | everybody | The plans and their prices |
| `POST /api/payment/checkout` | user | Opens the Stripe checkout for a plan |
| `POST /api/payment/change-plan` | user | Changes to another plan, Stripe charges or credits the difference |
| `GET /api/payment/subscription/status` | user | Your plan and when it ends |
| `DELETE /api/payment/subscription` | user | Cancels now, or at the end of the paid time |
| `POST /api/payment/subscription/resume` | user | Takes back a cancellation at the end of the paid time |
| `GET /api/payment/history` | user | Your payments |
| `POST /api/payment/billing-portal` | user | Opens the Stripe page for cards and invoices |
| `POST /api/webhook` | Stripe | Stripe reports what happened. The signature is checked with the raw body |

## Admin

| Address | Who | What it does |
|---|---|---|
| `GET /api/admin/users` | admin | Searches accounts |
| `PATCH /api/admin/users/:userId/ban` | admin | Bans an account |
| `PATCH /api/admin/users/:userId/unban` | admin | Takes the ban back |
| `PATCH /api/admin/users/:userId/subscription/cancel` | admin | Cancels the plan of an account |
| `GET /api/admin/artists/pending` | admin | Accounts that want to be artists |
| `PATCH /api/admin/artists/:userId/approve` | admin | Confirms an artist |
| `PATCH /api/admin/artists/:userId/reject` | admin | Says no to an artist |
| `GET /api/admin/songs` | admin | All songs |
| `GET /api/admin/albums` | admin | All albums |
| `GET /api/admin/playlists` | admin | All playlists |
| `DELETE /api/admin/playlists/:playlistId` | admin | Deletes a playlist |
| `GET /api/admin/payments` | admin | The payments of everybody |
| `GET /api/admin/audit-log` | admin | What admins did, and when |
| `GET /api/admin/plans/cache` | admin | The plans this server instance has in memory |
| `POST /api/admin/plans/resync` | admin | Reads one product from Stripe again |
| `POST /api/admin/plans/resync-all` | admin | Reads all products from Stripe again |
| `POST /api/admin/subscriptions/reconcile` | admin | Compares all plans with Stripe and repairs them. `?dryRun=true` only looks |
| `POST /api/admin/announcements` | admin | Sends a message to everybody |

## Is the server up?

| Address | Who | What it does |
|---|---|---|
| `GET /health` | everybody | For the health check of a server or container |
| `GET /api/health` | everybody | The same, for the front end and for Vercel. `commit` is the commit that runs |
