# Saimify

[![CI](https://github.com/Saim-mayo/saimify-music-platform/actions/workflows/ci.yml/badge.svg)](https://github.com/Saim-mayo/saimify-music-platform/actions/workflows/ci.yml)

A music streaming app: play songs, build playlists, upload music as an artist, and
subscribe to a plan. React in the browser, Express and MongoDB on the server.

**Live: [saimify-music-platform.vercel.app](https://saimify-music-platform.vercel.app)**

Press **Try the demo** on the first page to look around. There is no sign-up: you get
your own account with every feature open, and it is deleted after 7 days. You can upload
music in the Artist Studio, and look around the admin area, which shows invented people.
Payments run in the test mode of Stripe, so no real money moves.

<p>
  <img src="docs/images/home.webp" width="75%" alt="Home page on a laptop with the known songs">
  <img src="docs/images/player-phone.webp" width="20%" alt="A song playing on a phone">
</p>

## What it does

- **Listeners** search and play songs, like them, keep a queue, build playlists and see
  what they played. Uploaded songs go on while the phone is locked, with keys on the lock
  screen. Four plans decide how many songs a day and which downloads they get.
  Known songs, most of them from Pakistan and India, play in the official YouTube player,
  free for everybody.
- **Artists** upload songs and albums, and decide who can see, play or download them.
- **Admins** confirm artists, ban accounts, look after songs, albums, playlists and
  subscriptions, and send messages to everybody. A log keeps what they did.

## How it works

```mermaid
flowchart LR
    browser["Browser<br>React"]
    api["API<br>Express on Vercel"]
    db[("MongoDB<br>Atlas")]
    cdn["ImageKit CDN<br>private audio files"]
    stripe["Stripe<br>test mode"]
    other["Google login<br>Brevo email"]

    browser -->|"/api"| api
    api -->|"signed link"| browser
    browser -->|"plays the audio"| cdn
    api --> db
    api -->|"checkout"| stripe
    stripe -->|"events"| api
    api --> other
```

Some problems on the way, and what the app does about them.
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) has the details.

| Problem | Solution |
|---|---|
| A song may only open after the plan check, but the audio should not go through the server | The files are private at the CDN. After the check the API gives a signed link that works for one to two hours |
| Stripe sends events late, twice, or in the wrong order | An event is only a hint. The server asks Stripe for the present state, and every handler can run again without harm |
| Two tabs renew the login at the same moment, which looks like a stolen token | For ten seconds one token leads to the same next one. After that, using it again ends the login |
| Ten requests at the same moment get past a daily limit | The check and the count are one step in the database |
| Every new copy of the server sent 95 index commands to a database that takes 100 a second | The indexes are only built after a change. A start needs 2 commands |

## Quality

- More than 500 server tests with Jest and Supertest. They run against a real MongoDB in
  memory, so transactions and unique indexes behave like on the live site.
- [`security.test.js`](backend/tests/security.test.js) attacks the app: it opens private
  albums, reads the address of a paid song, sends requests from another website, and
  prepares an account for somebody else's Google login.
- [`doors.test.js`](backend/tests/doors.test.js) reads from the [list of addresses](docs/API.md)
  who may use each one, and tries all of them as the wrong person.
- [`architecture.test.js`](backend/tests/architecture.test.js) holds the structure together: which
  folder may use which one, no circles, one file for Stripe and one for the file store. The
  [front end](frontend/src/architecture.test.js) has the same.
- Component tests for the front end with Vitest and Testing Library, among them a song
  that has to go on when its link runs out.
- Every pull request runs the linter, all tests and the build on GitHub Actions.

## Run it on your computer

You need Node 22 or newer and Docker for the database.

```bash
npm install
cp backend/.env.example .env
docker compose up -d mongo
npm run dev            # the API on http://localhost:3000
npm run dev:frontend   # the site on http://localhost:5173, in a second terminal
```

With the example settings you can create an account and look around. New accounts confirm
their email first: without an email service the link is printed on the console of the
API. Songs, payments and the Google login need your own keys, see
[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

```bash
npm test                                   # server
npm run test:all --workspace frontend      # front end
npm run lint                               # both
```

## More to read

- [docs/API.md](docs/API.md): every address of the API and who may call it
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how the server works, and why
- [frontend/ARCHITECTURE.md](frontend/ARCHITECTURE.md): how the front end is organized
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md): settings, Vercel and Docker
- [docs/DEMO_CONTENT.md](docs/DEMO_CONTENT.md): where the music comes from
- [CLAUDE.md](CLAUDE.md): the rules for AI sessions that change this code

The known songs belong to their owners and play in the YouTube player only. The uploaded
songs are free music under Creative Commons licences. Artist, source and licence of each one
stand on [this page of the app](https://saimify-music-platform.vercel.app/credits.html). None of
the artists has anything to do with Saimify.

## License

ISC
