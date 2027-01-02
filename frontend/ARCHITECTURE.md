# How the front end is organized

React 19 with Vite, React Router, Zustand for shared state, Axios for requests, and plain CSS.
There is no component library. This page shows where things are and which rules hold them
together. The server has its own page: [docs/ARCHITECTURE.md](../docs/ARCHITECTURE.md).

## Where things are

| In `src/` | What it is for |
|---|---|
| `App.jsx` | The frame around the pages, and their addresses. The admin area has its own list in `pages/admin/index.jsx` |
| `pages/` | One component for each page, sorted by who sees it: `auth`, `user`, `artist`, `admin` |
| `features/<domain>/` | Hooks that load and change the data of a page |
| `store/` | State that more than one page needs: login, player, likes, the lists of Home, notifications, plan, theme |
| `api/` | The requests, one file for each part of the server. Only `client.js` knows Axios |
| `domain/` | Pure functions about a song (its id, its artist, its cover), the kinds of songs with their colours, how long the name of a playlist may be, and which pictures the server takes |
| `components/layout/` | `Navbar`, the first line of a page, and `MainNav`, the navigation |
| `components/player/` | The player |
| `components/song/` | A song in a list: row, card, heart, menu, choice of a playlist. Also the head of an album or a playlist |
| `components/ui/` | Small parts without requests: `Sheet`, `Icon`, `Artwork` (a cover), `BigCover` (a sharp one for big places), `YouTubeSign` (it stands at every picture from YouTube), `Avatar`, `Light` |
| `components/common/` | Guards for routes, messages, fields, the waiting sign, `PageBoundary` |
| `hooks/`, `utils/` | Behaviour of a page, the light, movements, small functions |
| `styles/` | The CSS, together with `index.css` |
| `config/` | The settings |

`@/` means `src/`. A folder with an `index.js` is used through it:
`import { Sheet } from '@/components/ui'`. Files in the same folder import each other directly,
otherwise the imports go round in a circle.

The folders have an order: `config`, `domain`, `api`, `utils`, `store`, `hooks`, `features`,
`components`, `pages`. A file imports from the folders before its own, never from one after it.
`src/architecture.test.js` checks this, and that only `store/` and `features/` send requests.

## Data flow

```text
page  ->  hook in features/  ->  api/<part>.api.js  ->  api/client.js  ->  server
   \->  components  ->  store/  ->  api/...
```

- A page draws and reacts to the user. Loading, errors and loading again belong to its hook.
- Pages and components do not import from `@/api`. There are two exceptions:
  `getApiErrorMessage`, the text of an error, and `wakeServer.js`, which wakes the sleeping
  server before somebody logs in.
- Reading stands in `use...Data.js`. A change stands beside it when it also changes these data,
  otherwise in `use...Actions.js`.
- State goes into a store only when several parts show it, or when it has to survive a change
  of the page. `likesStore` is an example: it asks once for all hearts of the app.
- Files in `api/` only send requests. After a like, a change of a playlist or a played song they
  send an event on `window` (`library:refresh`, `history:refresh`). A page with such a list
  listens and loads it again.
- `client.js` waits until the server is awake, renews the login once for all tabs, and stops
  uploads that are too big for the hosting.

## The frame and the pages

- Up to 1024 px (phone, tablet) the navigation is at the bottom. From 1025 px (laptop) it is on
  the left, and the player gets a column on the right while a song plays.
- On a phone the navigation has five places and leaves while somebody scrolls down, so the songs
  have the whole screen (`hooks/useNavAway.js` says when, `styles/frame.css` moves it). Artist
  Studio and Admin stand in it on a laptop only. On a phone the profile page leads there.
- `Home` is part of the first download, because the app opens there. Every other page is a file
  of its own (`lazy` in `App.jsx`). The most used ones are fetched 1.5 seconds after the login,
  so a tap on them does not wait. The old page stays until the file of the new one is there.
- `PageBoundary` catches the error of a page, and a file that did not arrive. Only this page is
  lost, the navigation and the music go on.
- `utils/navigation.js` has the public addresses, the entries of the navigation, and the names
  that `Navbar` shows as `<h1>`. A page with a name there needs no `<h1>` of its own.
- The admin area has its own frame, without the player.

## The player

`Player` is mounted once, beside the pages. So the music goes on while pages change.

- `store/playerStore.js` decides: the queue, next, shuffle, repeat, when a play counts, and the
  new link when the old one runs out in the middle of a song.
- `store/mediaElement.js` makes one element out of two: an `<audio>` element for our own songs,
  and `store/youtubeMedia.js`, the YouTube player with the same methods and events. So play,
  next and repeat are written once.
- `Stage` shows the song that plays: at the top of a phone, in the right column of a laptop.
  What has no room there stands in `PlayerExtras`: a phone shows it in a sheet, the page
  `/player` shows it too.
- `ResumeBar` is for a song that only waits, for example the last one of yesterday.
- `data-stage` on `<html>` says what is there: `video`, `song`, `bar` or nothing. The styles use
  it to make room.

## Songs from YouTube

Many songs play in the official YouTube player. Its rules shape the layout
([player](https://developers.google.com/youtube/terms/required-minimum-functionality),
[sign](https://developers.google.com/youtube/terms/branding-guidelines)). Please keep them:

- The video is always visible, at least 200 x 200 px, and nothing lies over it. So it is at the
  top of a phone, and menus, sheets and messages come from below and end under it.
- Its frame is never moved to another place in the page and never built again, because then the
  video starts again. Only the CSS of its box changes.
- It pauses when the page is hidden.
- Covers are shown whole, in 16:9, with nothing on them. A cover that starts a song is at least
  120 x 70 px.
- Titles are not changed. A long one may end in dots, the whole one stands in `title`.
- Every one of these songs has the sign of YouTube beside it (`SongName`). The stage has the
  links to the video, the terms and the privacy page (`public/privacy.html`).

## The light

The app is a black room. The light in it comes from the cover of the song.

1. `utils/coverLight.js` reads up to three colours from the cover. When it cannot read them, the
   genre decides.
2. `utils/roomLight.js` shows them in two layers that fade into each other (`Light`), and writes
   the strongest one on `<html>`: `--song-h` is the hue, `--song-c` how strong it is. This is not
   React state, because on Home it changes with every frame while a finger pulls.
3. `--glow` in `styles/tokens.css` is the accent colour, made from these two. Its lightness is
   fixed, so no cover can make a text unreadable.

`Player` does this for the song that plays. A page with a cover of its own uses
`hooks/useCoverLight.js`, it works while no song is on the stage.

## Styles

`main.jsx` loads them in this order:

1. `index.css`, which starts with `styles/tokens.css` (all colours, letters and spaces). Then
   come elements, buttons and fields, and the pages without a file of their own.
2. `base`, `frame`, `sheet`, `song` and `player`: what all pages share.
3. `pages`, `collection`, `library` and `account`: the pages themselves.

- Colours and letters only come from the variables in `tokens.css`. Otherwise one of the two
  themes breaks. The theme is `data-theme` on `<html>`, `store/themeStore.js` sets it.
- `--free-top`, `--free-right`, `--nav-h` and `--bar-h` say how much room the video, the player
  and the navigation take. Everything with a fixed place has to use them.
- Write for the phone first. The step to the laptop is 1025 px, some parts have one for a tablet
  at 600 px. The player can stand beside the page and take half of it. So a part that puts things
  into columns asks for its own width with `@container`, like the library and the billing page.
- Hover only inside of `@media (hover: hover) and (pointer: fine)`. On a phone it would stay
  after a tap.
- `styles/styles.test.js` checks the rules that a machine can check.

## Sheets and messages

- Everything that opens over a page is a `Sheet`: menus, small forms, questions. On a phone it
  comes from below, on a laptop it is a small window or a menu at its button. It is the
  `<dialog>` of the browser, so the focus, Escape and the Back button of Android work. Do not
  build another overlay, it could lie over the video.
- `showToast({ message, tone })` and `dispatchErrorToast(error, fallback)` from `utils/toast.js`
  show a short message above the navigation, for something that just happened. While a sheet is
  open the message stands in the sheet, because nothing behind it can be pressed. When a page has
  a problem, the words stay in the page: `.error-banner` with a button to try again, or `.empty`.

## Keyboard and screen reader

- The Tab key follows the document: first line, navigation, page, player. The first stop are two
  keys that nobody else sees, to the page and to the player (`layout/SkipKeys.jsx`).
- A button often goes away because it was pressed: a song leaves the queue, a menu shows its next
  step. `utils/keepFocus.js` watches the whole app and gives the focus to what stands there now.
  So no list and no menu needs code for it.
- `<div role="status">` has to be in the page before its text comes, else nobody hears it.

## Movements

Only `transform`, `opacity` and `clip-path` change, with the curves from `tokens.css`. A button
or a page takes 120 to 300 ms, the cover that flies into the player nearly half a second. A new
page comes in from just below. The way back has no movement and keeps its place
(`hooks/usePageEnter.js`). What needs a measure of the page stands in `utils/motion.js`.

Some people ask their system for less motion. The end of `index.css` does that for the styles,
`isCalm()` for the code.

## On the home screen

`public/manifest.webmanifest`, `public/icons/` and the tags in `index.html` let a phone keep
Saimify like an app, without the bars of the browser. There is no service worker, so nothing
works offline.

## Tests

A test stands beside its file. `npm run test:all` runs both kinds:

- `*.test.js`: pure functions and the rules of the styles, with the test runner of Node.
- `*.test.jsx`: components and stores, with Vitest, Testing Library and jsdom. Most of them use
  the real stores and API files, and only replace the answer of the server
  (`apiClient.defaults.adapter`).

jsdom draws nothing: no places, no video, no colours of a picture. So look at a change of the
layout in a browser too: on a phone and on a laptop, in both themes, and while a video plays.

## Settings

`.env.example` lists them, and the code reads them from `config/runtime.js`. The address of a
server, the times of the login and the limits do not stand in a page or a store.

## Adding a page

1. The request: a function in `api/<part>.api.js`, and its name in `api/index.js`.
2. The data: a hook in `features/<domain>/`, with loading, the error and a way to try again.
3. The page: `pages/<role>/`, made from `components/song` and `components/ui`.
4. The address: `lazy()` and a `<Route>` in `App.jsx`, inside of `ProtectedRoute`. Add `RoleGuard`
   when not everybody may see it. The name for the first line goes into `utils/navigation.js`.
5. The styles: a file in `styles/`, loaded in `main.jsx`.
6. A test beside the page. Then `npm run lint`, `npm run test:all` and `npm run build`.
