# Rules for AI sessions in this repository

Claude Code reads this file when it starts. It says where things belong and how a change gets in.
The person who merges checks the same points.

## Read first

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the server and
  [frontend/ARCHITECTURE.md](frontend/ARCHITECTURE.md) for the front end. They say why things are
  as they are. Ask before you undo a decision that stands there.
- [docs/API.md](docs/API.md) has every address, [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) the settings.

## Where new code belongs

- Server: route, checks, controller, service, model. Rules and questions to the database belong
  into a service.
- Front end: page, hook in `features/`, request in `api/`. What several parts show belongs into a store.
- A new address gets a line in `docs/API.md` that says who may use it. `doors.test.js` reads this
  line and tries the address as the wrong person.
- `backend/tests/architecture.test.js` and `frontend/src/architecture.test.js` check the layers. When one
  of them fails, move the new code. The lists of old exceptions in them may only get shorter.

## Commands

| | Everything | One file |
|---|---|---|
| Server tests | `npm test` | in `backend`: `npm test -- tests/auth.test.js` |
| Front end tests | `npm run test:all --workspace frontend` | in `frontend`: `npx vitest run src/pages/user/Library.test.jsx` |
| Linter and build | `npm run lint` and `npm run build` | |

## A change

1. Write the test first and see it fail. It says what has to happen, not what the code does today.
2. Make the smallest change that helps. Ask before you add a package.
3. Break the new code once: a test has to fail. No test is deleted, skipped or made weaker.
4. Look at a change of the layout in a browser, on a phone and on a laptop.
5. One topic, one branch, one pull request with green checks. A person merges it.

## Ask before you change

- the structure of the database, the login, the payments, or anything that deletes data
- an address or a status code of the API. A new field is fine, a new name for an old one is not.

## Never

- a key, a password or a real email address in the repository
- songs, covers or videos against the rules of YouTube (`frontend/ARCHITECTURE.md`) or against the
  licence of the artist (`docs/DEMO_CONTENT.md`)
