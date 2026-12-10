# Contributing to Proctord

Thanks for helping. Proctord is the dashboard for [proctord](https://github.com/ankit-tiwari-dev/proctord-cli), the supervisor for AI coding agents: it reads a project's audit log and shows each session, every tool call, what was blocked and what is waiting on you, live. It runs on your own machine and only reads.

## Where to start

- Issues labelled [`good first issue`](https://github.com/ankit-tiwari-dev/Proctord/labels/good%20first%20issue) are small and come with pointers to the files involved.
- [`help wanted`](https://github.com/ankit-tiwari-dev/Proctord/labels/help%20wanted) issues are bigger. Comment before you start, so two people do not build the same thing.
- For a new page or a visible redesign, open an issue first with a sketch or a screenshot.
- Found a way for another website to read the dashboard, or a secret shown unredacted? Do not open an issue. See [SECURITY.md](SECURITY.md).

## Set up

You need Node 22.18 or newer (Node 24 recommended, see `.nvmrc`), git and `make`.

```bash
git clone https://github.com/ankit-tiwari-dev/Proctord.git
cd Proctord
npm ci
make ci                                   # lint, typecheck, build, hygiene, test: what CI runs
```

Browser tests (Playwright):

```bash
npx playwright install chromium           # once
make build && make e2e
```

To see your change, point the backend at a throwaway project that proctord supervises, never at a real one you care about:

```bash
make build
node backend/server.ts --project /path/to/throwaway-project
# open http://127.0.0.1:45820
```

The README has the two-terminal setup for hot reload while you work on the frontend.

## Where things are

| Path                          | What it holds                                                                 |
| ----------------------------- | ----------------------------------------------------------------------------- |
| `backend/src/routes/`         | The URL table                                                                 |
| `backend/src/controllers/`    | One handler per route                                                         |
| `backend/src/services/`       | Static files, the content security policy, the live event stream              |
| `backend/src/models/`         | Reading the audit log (`.proctord/audit.db`)                                  |
| `frontend/src/components/`    | The dashboard pages                                                           |
| `frontend/src/lib/`           | The logic a page shows (counts, grouping, labels), tested in `frontend/tests` |
| `frontend/src/app/styles.css` | Every colour, font and class                                                  |
| `e2e/`                        | Playwright tests, page objects and their seeded audit log                     |
| `docs/DECISIONS.md`           | Why things are built the way they are (`D-<n>`)                               |

## Rules the code keeps

`make ci` enforces most of these; the ones it cannot check are on you and your reviewer.

- **The backend imports no npm package** (D-15). It uses Node's own modules only.
- **Backend layers point one way:** routes → controllers → services → models → utils and config. A lower layer never imports a higher one (`npm run check:arch`).
- **The API is read-only and local.** It answers only `GET`, refuses other sites, other hosts and cross-site WebSocket upgrades, and opens the audit log read-only.
- **No HTML built from data.** No `dangerouslySetInnerHTML`; `frontend/tests/security.test.ts` fails on it.
- **No new host in the content security policy.** No CDN, font service or remote script; fonts and icons are bundled.
- **Files copied from proctord-cli** (the secret redactor and its test vectors) are changed there first, then copied here with `node scripts/cli-copies.ts --sync`.
- **Erasable TypeScript only:** no `enum`, `namespace` or constructor parameter properties.

## Tests

- Every bug fix comes with a test named `regression: ...` that fails without the fix.
- Tests and browser checks use throwaway projects in a temporary folder. Never start the backend on a real project in a test, and never write to a real project's `.proctord/audit.db`.
- Build test audit logs only from `backend/test/fixtures/cli-schema.sql`, through `applyCliSchema()` or `createAuditDb()`.
- Do not skip, delete or weaken a test or assertion to get to green. `scripts/floor-guard.ts` fails the build on it.

## Pull requests

1. Fork, then branch from `main`. Never push to `main`.
2. Keep a pull request to one change.
3. Run `make ci` and read its exit code; only `0` is green.
4. For a visible change, add a screenshot at desktop width and at 390 px, and check the keyboard focus still shows.
5. Fill in the pull request template, and update the docs that describe what you changed.

CI runs the same gates on Linux, macOS and Windows, the browser tests, a Docker build and smoke test, CodeQL, and secret and vulnerability scans. The maintainer reviews every pull request and merges it with a merge commit.

If you use an AI coding agent, point it at `CLAUDE.md`: it holds the same rules in the form agents follow.

## Code of conduct

Be kind and assume good intent. See [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).

By contributing, you agree that your contribution is licensed under the [MIT License](LICENSE).
