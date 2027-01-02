# How it works, and why

This page is about the server. The front end has its own page:
[`frontend/ARCHITECTURE.md`](../frontend/ARCHITECTURE.md).

A request goes through a route and its checks (login, input, plan) to a controller,
and from there to a service with the rules. Only a service talks to the database. Five older
controllers still read some models themselves. `architecture.test.js` has the list, and the
list may only get shorter.

The folders in `backend/src` have an order: `constants`, `config`, `models`, `utils`,
`services`, `validators`, `middlewares`, `controllers`, `routes`. A file uses the folders
before its own, never one after it. Only `config/stripe.js` knows Stripe, and only
`services/storage.service.js` knows ImageKit. The same test checks all of this.

Below are the problems that needed more than one line of code: what went wrong, what the
app does now, and which test holds it in place. The paths start in `backend/src` or
`backend/tests`.

## A song only opens after the plan check

**Problem.** The songs were public files. Whoever knew an address could skip the login
and the plan. Sending the audio through the server would close that hole, but a function
on Vercel has limits for time and traffic, and every listener would keep one busy.

**Now.** The files are private at the CDN. `GET /api/music/stream/:songId` checks the
login, the plan and the daily limit, and answers with a redirect to a signed link. The
browser loads the audio from the CDN, also when somebody jumps to the middle of a song.

A link works for one to two hours. Within the same hour everybody gets the same link, so
the CDN and the browser can keep the file. When a link runs out in the middle of a song,
the player asks for a new one and goes on at the same second.

Who finds, keeps and plays which song is a question for many queries: the search, the
lists, an album, the likes, the queue, a playlist, the sound itself. `songRights.test.js`
asks all of them for five kinds of people and six kinds of songs, and the answer stands
there as one table. Change the table first when a rule changes.

Code: `services/storage.service.js`, `middlewares/mediaAccess.middleware.js`,
`frontend/src/store/playerStore.js`. Tests: `songRights.test.js`, `music.test.js`,
`security.test.js`, `Player.test.jsx`.

## The daily limit cannot be tricked

**Problem.** The Free plan has 10 songs a day. The first version counted requests, but not
the ones for a later part of a file, because a browser loads one song in many parts. With a
faked `Range` header nothing was counted at all. And ten requests at the same moment all
read the same count.

**Now.** The account stores which songs were played today. Looking for room and adding the
song is one update in MongoDB. The same song counts once, whatever the browser sends.

Code: `middlewares/usage.middleware.js`. Test: `usage.middleware.test.js`.

## A stolen login does not last

The access token works for 15 minutes. The refresh token works once: every renewal gives
the next one. The database only holds hashes.

**Problem.** Two tabs can renew the login at the same moment. The second one then uses a
token that was just used up, which looks exactly like a thief, and the user was logged out.

**Now.** One refresh token always leads to the same next token. For ten seconds the server
gives it again. Later than that, somebody has an old copy, and this login ends on all sides.
Other devices stay logged in, each has its own chain of tokens.

Code: `utils/tokenStore.js`, `frontend/src/api/client.js`. Test: `auth.test.js`.

## Stripe events can come late, twice, or in the wrong order

**Problem.** Stripe repeats an event for up to three days when an answer gets lost. The app
saved what the event said. So a late "subscription updated" after "subscription deleted"
gave a cancelled plan back for free.

**Now.** An event is only a hint that something changed. The server asks Stripe for the
present state and saves that. Every handler can run again without harm: a payment is found
by its Stripe id, a plan is overwritten with the same plan. One file knows how Stripe writes
a subscription, so a change of the format is a change in one place.

Code: `services/stripeWebhook.service.js`, `utils/stripeSubscription.js`. Test:
`webhook.test.js`.

## Many server instances are not one server

Vercel starts as many copies of the server as it needs, and stops them again. That broke
two things that work on a single server.

**Limits.** A limit for login attempts that counts in memory is a separate limit in every
copy. Login, demo and payment requests are now counted in the database, in one step. The
other limits stay in memory: they are against too much traffic, and a database call for
each request would add to it.

**The start.** Mongoose sends every index of every model at each start. With 95 commands and a free
database that takes 100 a second, many copies at the same time had to wait. The app now
saves a fingerprint of all indexes in the database, and builds them only when it changed.

| | before | now |
|---|---|---|
| Commands at one start | 96 | 2 |
| 5 copies start together, the slowest one has its data after | 2.5 s | 0.2 s |

The times are from a laptop against the live database.

Code: `utils/sharedRateLimitStore.js`, `config/indexes.js`. Tests:
`sharedRateLimit.test.js`, `indexes.test.js`.

## Another website cannot act for you

The login cookies are sent with requests from other websites too, and CORS only hides the
answer. The action itself would still run. So every request that changes something must come
from a page of this site. The browser reports that in a header that a website cannot fake.

Code: `middlewares/crossSite.middleware.js`. Test: `security.test.js`.

## A demo without a shared password

One demo account for everybody would be simple, but two visitors would change each other's
queue and playlists, and whoever changes the password locks out the rest. So **Try the demo**
makes an account for each visitor, with the highest plan, some playlists and the Artist
Studio. When somebody starts the demo, accounts older than 7 days are removed with all their
data and files.

Every feature is open, but anybody can press the button, so the server sets the limits:

- **Songs, albums and playlists** are always private.
- **Uploads** are counted: at most 12 files for each account, and 100 in 24 hours for all of
  them together. An image has to be an image.
- **The clean-up** deletes the folder of the account. A folder can be left over, for example
  when an upload ended after its account was deleted. It goes when it is older than a demo can
  be and no account knows it. The age protects the visitors of another copy of the app, which
  has a database of its own but the same store for files.
- **The admin area is a show.** A demo account never gets the role `admin`. It has its own
  routes in front of the real ones: they answer with invented people, and no button changes
  anything. A real admin route that is added later is closed for the demo without a change.
- **Paying is closed.** It would leave a customer at Stripe for every visitor. The request to
  become an artist is closed too: it goes to the real admin.

Code: `services/demo.service.js`, `middlewares/demo.middleware.js`,
`routes/demoAdmin.routes.js`. Tests: `demo.test.js`, `demoAdmin.test.js`.

## Popular songs come from YouTube

Songs that people know are under copyright, so their audio is never on the server. They
play in the official YouTube player, and the database keeps only the video id, the title
and the singer (`source: 'youtube'`).

The rules of YouTube shape the code:

- The video is visible, at least 200 x 200 px, with nothing over it. It is mounted once, so
  changing the page does not load it again.
- It pauses when the page is hidden.
- These songs cost nothing: they never count for the daily limit of a plan, cannot be
  premium and cannot be downloaded. The model forces this, so no form can change it.

The player of Saimify drives one "media element". Behind it is an `<audio>` element or the
YouTube player with the same methods and events, so play, next, repeat and counting are
written once. A video that was removed or may not be shown is skipped.

These songs come first (`Music.KNOWN_FIRST`): on Home, in the search, and in the playlists of
a new demo account. The songs that artists have uploaded have a shelf of their own,
"Background play", because only they may go on while the screen is off.
