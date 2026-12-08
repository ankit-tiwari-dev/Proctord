---
name: dashboard-ui
description: Use when adding or changing anything visible in the Proctord dashboard (frontend/src/components, frontend/src/app/tailwind.css or styles.css), such as a page, panel, list, button, chart, colour or layout. The dashboard's design system - Tailwind CSS and shadcn/ui, theme tokens, verdict colours, the shared page parts, phone rules and CSP limits.
---

# The dashboard's design system

Every page is built with Tailwind CSS 4 and shadcn/ui (`docs/DECISIONS.md` → D-19).

## Where things live

| What                                              | Where                                                                   |
| ------------------------------------------------- | ----------------------------------------------------------------------- |
| Theme tokens (light and dark), the reset          | `frontend/src/app/tailwind.css`                                         |
| Fonts and page globals (13 px root, focus ring)   | `frontend/src/app/styles.css`                                           |
| shadcn/ui components                              | `frontend/src/components/ui/`                                           |
| Shell: sidebar, nav groups, project picker, theme | `frontend/src/components/dashboard.tsx` (`NAV`)                         |
| Shared page parts                                 | `frontend/src/components/page-parts.tsx`                                |
| Verdict badge                                     | `VerdictBadge` in `frontend/src/components/verdict.tsx`                 |
| A list of calls                                   | `Timeline` in `frontend/src/components/timeline.tsx`                    |
| A step's input and output                         | `StepDetail` in `frontend/src/components/step-view.tsx`, `lib/steps.ts` |
| File diffs                                        | `lib/changes.ts`, drawn by `ChangeLines`                                |
| Page list and the address hash                    | `PAGES` and `pageFromHash` in `frontend/src/lib/events.ts`              |
| Logic a page shows (counts, grouping, labels)     | `frontend/src/lib/*.ts`, tested in `frontend/tests`                     |

The parts and what each is for: `references/parts.md`. The tokens: `references/tokens.md`.

## Rules

- Colours come from the theme tokens through Tailwind classes (`bg-card`, `text-muted-foreground`, `border`). Never a raw hex or a Tailwind palette colour for meaning. A hex that only works in one theme needs a `dark:` pair.
- Verdict colours (`verdict-block`, `verdict-ask`, `verdict-guide`, `verdict-ok`, each with a `-soft` background) mean blocked, asked you, guidance and allowed. Use them only for those, and through `VerdictBadge` where it is a verdict.
- Add a shadcn component with `npx shadcn@latest add <name>` in `frontend/`, check its imports use `@/lib/utils`, and pin any new dependency to an exact version. Change the theme tokens, not a file in `components/ui/`, to restyle one.
- Dark is the default. The sidebar switch saves `light` or `dark` under `proctord-theme` in local storage (`lib/theme.ts`) and toggles `dark` on `<html>`. Check every change in both themes.
- Keep every `data-testid`: the Playwright page objects find elements only by them.
- Body text is 13 px Inter (the root size, so Tailwind's rem sizes are relative to it). Paths, commands, rule ids and tool input go in `font-mono`.

## Page frame

Every page is a column that fills `main`:

1. `<PageHead title meta>`: the `min-h-12` top bar with `data-testid="page-title"`, a short count or note, and its controls on the right.
2. `<PageBody lede>`: the scrolling area, with one sentence on what the page shows.
3. `<PartialNote snapshot />` when the page is built from events, since the backend sends only the newest ones.
4. Content in `<Panel title hint>` cards.

Overview (a 12-column panel grid) and Sessions (session list, diff with steps below, inspector on the right) build their own body but keep the same top bar.

| Need                           | Pattern                                                       | Example page   |
| ------------------------------ | ------------------------------------------------------------- | -------------- |
| Label and value pairs          | a two-column `dl` grid inside a `Panel`                       | Project        |
| List on the left, detail right | a two-column grid; the picked item has `aria-current="true"`  | Rules          |
| Grouped list of items          | one `Panel` per group, its count in `hint`                    | Waiting on you |
| A command to copy              | `<CommandLine label command onCopy />`                        | Project, Rules |
| Nothing to show                | `<EmptyNote>` that says what will appear and when             | Rules          |
| A list of calls                | `<Timeline />`; rows open the call's details or call `onPick` | Rules, search  |

A new page also needs an id in `PAGES`, an entry in `NAV` with its group, and a test for any logic it adds.

## Phones and tablets

- The sidebar becomes a top bar below `md` (768 px). Panel grids go to one column below `lg`.
- At 390 px wide nothing scrolls sideways: grid columns use `minmax(0, 1fr)`, long paths and commands use `break-all`.
- In a list-and-detail page, call `revealOnPhone(detail.current)` after a pick so the detail scrolls into view under the list.
- Check every change at 390 px and at desktop width.

## Accessibility

- Focus: the global `:focus-visible` outline (2 px `--ring`). Never remove it.
- Use real elements: `button type="button"` for actions, `a` for navigation, `dl` for facts, `time dateTime` for times.
- A button with visible text has no `aria-label`; a screen-reader hint goes last, in `sr-only`. Icons are `aria-hidden="true"`. `frontend/tests/accessibility.test.ts` checks both `<button>` and `<Button>`.
- A verdict is always written out, so colour is never the only signal.
- Status that changes on its own (the toast) uses `role="status"`.

## Limits the CSP sets

The backend sends a Content Security Policy with every page (`contentSecurityPolicy` in `backend/src/services/static-files.ts`):

- Scripts: only the dashboard's own files and its build's inline scripts, by hash. No script from another host, no `eval`, no inline event handler strings.
- Styles: own files and inline styles. Fonts: own files only; Inter and JetBrains Mono are bundled from `frontend/src/app/fonts/`. Do not add another font, icon font or CDN.
- Images: own files and `data:` URLs. Icons are `lucide-react` SVG components.
- Network: only this backend and its WebSocket.

Never add a host to the CSP for a UI change. Never build HTML from data; `frontend/tests/security.test.ts` fails on the React escape hatch for raw HTML anywhere in `frontend/src`, comments included.

## Before saying done

1. `make build` passes, then the backend on a throwaway project shows the change.
2. Checked in both themes, at 390 px and desktop width, keyboard focus visible.
3. `make ci > ci.log 2>&1; echo "make ci rc=$?"` is `rc=0`.
