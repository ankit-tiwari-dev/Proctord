# Theme tokens

Defined twice in `frontend/src/app/tailwind.css`: light values in `:root`, dark values in `.dark`, and mapped to Tailwind colours in `@theme inline` (`--card` becomes `bg-card`, `text-card`, `border-card`). Read the file for the current values; this list says what each one is for.

## Surfaces and lines

| Token                      | Use                                                   |
| -------------------------- | ----------------------------------------------------- |
| `background`               | the page behind the panels; also code and input wells |
| `card`                     | panels and the session list                           |
| `sidebar`                  | the sidebar, page top bars, the inspector             |
| `muted`                    | quiet fills: neutral chips, inline code               |
| `accent`                   | hover and the selected row                            |
| `border`, `sidebar-border` | every line; `border` is the default border colour     |
| `input`, `ring`            | field borders and the focus ring                      |

## Text

| Token              | Use                                                   |
| ------------------ | ----------------------------------------------------- |
| `foreground`       | main text and values                                  |
| `muted-foreground` | labels, ledes, panel titles                           |
| `faint`            | the quietest text: times, counts after a title, hints |
| `primary`          | the one main action, the current nav item, links      |

Every text token keeps 4.5:1 contrast on `background`, `card`, `sidebar` and the `verdict-*-soft` tints; `npm run check:pages` fails on less. A selected row or nav item marks itself with the exact class `bg-accent` or `bg-sidebar-accent`: in the dark theme `tailwind.css` brightens `muted-foreground` and `faint` inside it, so keep that class name for selected states.

Sizes in `rem` are 13/16 of their usual size, because the root font is 13px: `min-h-6` is 19.5px. A click target needs at least 24px, so write it in pixels (`min-h-[24px]`).

## Meaning

| Token                                                | Use                                           |
| ---------------------------------------------------- | --------------------------------------------- |
| `verdict-block`, `verdict-block-soft`                | blocked calls, and errors that mean "stopped" |
| `verdict-ask`, `verdict-ask-soft`                    | asked you, waiting on you                     |
| `verdict-guide`, `verdict-guide-soft`                | guidance                                      |
| `verdict-ok`, `verdict-ok-soft`                      | allowed, ran, good states                     |
| `diff-add`, `diff-add-fg`, `diff-del`, `diff-del-fg` | added and removed lines in a diff             |
| `chart-1` to `chart-5`                               | chart series that are not verdicts            |

A verdict colour means that verdict everywhere.

## Fonts

`font-sans` is Inter (400, 500, 600, 700); `font-mono` is JetBrains Mono (400, 500). Both are latin woff2 files in `frontend/src/app/fonts/`, loaded by the `@font-face` rules in `styles.css`; their licence is `fonts/OFL.txt`. Do not add another font.

## Sizes in use

- Text: 10.5 px (section labels, upper case), 11 to 12 px (meta), 13 px (body), 15 px (page titles), 28 to 32 px (numbers on stat panels).
- Radius: `rounded-md` for fields, rows and chips' boxes, `rounded-lg` for panels, `rounded-full` for badges.
- Spacing: `gap-3` between panels, `px-3.5 py-3` inside a panel, `p-4 md:p-5` around a page body.

Pick from these before adding a new size.
