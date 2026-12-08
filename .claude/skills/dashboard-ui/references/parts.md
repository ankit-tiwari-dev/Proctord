# Shared parts

Reuse one of these before writing new markup.

## `components/page-parts.tsx`

| Part                              | What it is                                                                         |
| --------------------------------- | ---------------------------------------------------------------------------------- |
| `PageHead`                        | the page's top bar: title (`page-title`), a short note, controls on the right      |
| `PageBody`                        | the scrolling area under the top bar, with the page's lede                         |
| `Panel`                           | a titled card; `hint` sits right of the title                                      |
| `EmptyNote`                       | the centred "nothing here yet" sentence                                            |
| `LoadingBox`                      | a card that stands in until the first snapshot                                     |
| `PartialNote`                     | says the page is built from the newest events only                                 |
| `CommandLine`                     | a copyable command with its label (`command-line`, `command-text`, `command-copy`) |
| `snapshotLoaded`, `revealOnPhone` | whether the first snapshot arrived; scroll a detail into view on a phone           |

## Elsewhere

| Part                                | File            | What it is                                                                    |
| ----------------------------------- | --------------- | ----------------------------------------------------------------------------- |
| `VerdictBadge`                      | `verdict.tsx`   | a verdict with its colour and icon                                            |
| `Timeline`                          | `timeline.tsx`  | a list of calls (`timeline`, `timeline-row`); opens `EventDetail` or `onPick` |
| `EventDetail`                       | `overview.tsx`  | the call details drawer (`event-drawer`)                                      |
| `StepDetail`, `ChangeLines`         | `step-view.tsx` | a step's input and output by kind; diff lines with their sign                 |
| `Button`, `Card`, `Tabs`, `Sheet` … | `ui/`           | shadcn/ui components                                                          |
| `ChartContainer` and friends        | `ui/chart.tsx`  | Recharts with the theme's colours                                             |
