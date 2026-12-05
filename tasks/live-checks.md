# Live checks

## Headless, 2026-11-25

Chrome for Testing, 1440×900. glint test build against Vimium 2.4.2, copied
from the owner's Chrome. Each tool ran alone in its own browser. Hint counts
are for the top frame only. Times run from keypress to hints in the DOM,
median of 3 presses.

Recipe: `npm run build:test && node test/live/compare.ts <vimium-dir>`.
Screenshots land in `tasks/live-checks/`, which is local only.

| Site | glint hints | Vimium hints | glint/Vimium | glint ms | Vimium ms |
|---|---|---|---|---|---|
| github.com/philc/vimium | 85 | 113 | 75% | 26 | 28 |
| en.wikipedia.org/wiki/Vim_(text_editor) | 111 | 123 | 90% | 31 | 28 |
| developer.mozilla.org, the `<a>` page | 56 | 58 | 97% | 41 | 49 |
| youtube.com home, signed out | 22 | 43 | 51% | 17 | 19 |

Blocked for headless: Hacker News, Reddit and Stack Overflow. They served
rate-limit or challenge pages to both tools.

What the screenshots show:
- GitHub: Vimium covers nav labels, file names and commit messages. glint puts
  hints beside or above them, and every label stays readable.
- YouTube: every glint hint sits in the margin left of its icon.
- Wikipedia: links in sentences keep their text. In comma lists of links, like
  "Atari ST, AmigaOS, MS-DOS", some hints still land on a first letter, where
  links sit both beside and above.
- Signed out, GitHub's Notifications, Fork and Star all link to the same login
  URL, so glint merges them into one hint. Signed in, they're separate buttons.

Hint mode phases on these sites, in ms: shadow roots 2 to 6, query 2 to 4,
pointer scan 3 to 10, visibility 2 to 7, placement 1 to 12, everything else
under 2.

## Idle cost

`node test/live/idle.ts`, a page with no scripts, 10 quiet seconds:

- no extension: 0ms of script, 0.95ms of tasks
- glint loaded: 0ms of script, 0.9ms of tasks

## Still to check, in the owner's Chrome

- x.com home, with the same view in Vimium. Covers Success criterion 2: hint
  count, one hint per post body, author links, first letters, and coverage of
  every post action.
- linkedin.com feed, the page from the owner's screenshot.
- A page with a real modal dialog.
