# Spec: glint

Status: approved 2026-11-25. v1 built; see Status near the end.

`glint` is a working name. It's a keyboard browsing extension for Chrome, built from scratch.
It ports ideas from Vimium (MIT) and Link Hints (MIT). The README credits both. No code is copied.

## Objective

Replace Vimium 2.4.2 in the owner's daily Chrome. Keep Vimium's default keys so nothing needs relearning.
Fix what makes Vimium's hints ugly and noisy. This list comes from an x.com screenshot:

- Bright yellow boxes clash with dark sites.
- Too many hints: about 150 on one x.com screen.
- Hints cover the text they label, like "AF son learned".
- One thing gets several hints: six on one line of tweet text.

User: the owner, on Chrome 158 for macOS. Mostly x.com, GitHub, docs sites and local dev servers.
Their Vimium keys are all defaults. Their only custom setting is 4 site exclusion rules.

Done in one line: the owner switches Vimium off and doesn't miss it for a week.

### Why not fork Vimium C

- Vimium C is about 2 MB of TypeScript. Our changes go into its hint core. A fork would fight upstream on every merge.
- Starting fresh keeps the content script small. That keeps idle cost at zero, which is a hard requirement.

## Scope

### v1 keys (Vimium defaults)

| Keys | Action |
|---|---|
| `j` `k` | scroll down / up, 60px step |
| `h` `l` | scroll left / right |
| `d` `u` | half page down / up |
| `gg` `G` | top / bottom |
| `H` `L` | back / forward |
| `J` `K`, `gT` `gt` | previous / next tab |
| `g0` `g$` | first / last tab |
| `x` `X` | close tab / restore closed tab |
| `t` `yt` | new tab / duplicate tab |
| `r` | reload |
| `yy` | copy page URL |
| `gi` | focus first visible input |
| `i` | insert mode: pass every key to the page until `Esc` |
| `Esc` | leave any mode, blur a focused field |
| `f` | hint: click or focus |
| `F` | hint: open in a new background tab |
| `yf` | hint: copy link URL |
| `?` | key list overlay (phase 4) |

### v2 keys (phase 5, built 2026-11-25)

| Keys | Action |
|---|---|
| a number first | repeat count, max 99. Digits still reach the page |
| `]]` `[[` | follow the page's Next / Previous link. `rel=next` first, then short link text |
| `gu` `gU` | up one URL level (query and hash drop) / site root |
| `⌥f` | hint: open several links in background tabs until `Esc` |
| `gh` | hint: hover. Script hover menus only, CSS `:hover` can't be faked |
| `m` + letter, `` ` `` + letter | local marks a to z, in memory for the page. `` ` `` `` ` `` jumps back, gg and G count as jumps |
| `^` | last used tab, across windows, from `tab.lastAccessed` |
| `<<` `>>` | move tab |
| `⌥p` `⌥m` | toggle pin / mute |
| `W` | move tab to a new window |
| `/` `n` `N` | find with CSS Custom Highlights, smartcase. n and N pass to the page until a search exists |
| `v` `V` | visual mode, cursor first. A block cursor shows and nothing is selected. `v` or `Enter` then selects by character, `V` by line. `y` copies. `Esc` steps back: selection, cursor, page. Changed 2026-12-28: `v` used to select one letter at a guessed spot, which the owner found arbitrary |
| `s` | jump: type letters of any text on the page. Matches on screen get flash.nvim-style labels. One match is current, counted in the pill as `2/5`. `Tab` `Shift+Tab` `Ctrl+n` `Ctrl+p` and the arrows step and scroll, `Enter` picks. Moves the cursor, or extends a selection. Added 2026-12-28. The owner asked for whole-page reach the same day: it first saw only the screen |
| `S` | block picker: labels each paragraph, heading, list item, table cell, code block and inline code on screen. A label selects the block. Added 2026-12-28 |
| `o` `O` | omnibar: URL or search, plus history and bookmarks once allowed |
| `b` `B` | bookmarks |
| `T` | tab search |
| `p` `P` | open the clipboard's URL, or search for its text |

Alt keys are written `<a-x>` in the keymap and read from the physical key, since Alt changes the character on a Mac.
Hints and keys work in every frame. The top frame runs each hint session and child frames draw their own labels.

### What makes it better than Vimium

1. **Looks.** Dark PRISM hint pills on dark pages and a light version on light pages, picked automatically. Small, crisp, monospace. Themed by tokens.
2. **Fewer hints.** Links to the same URL share one hint. Nested controls that are really one control get one hint. Text inside a big clickable area gets no hint of its own.
3. **Hints don't cover text.** A hint sits left of or above its target when there's room. Hints that collide get nudged apart.
4. **Short labels where they matter.** Big, prominent targets get one-letter labels.
5. **Filter by text.** Press `/` in hint mode and type part of a link's text. Shift and Ctrl pick the tab, like Vimium.
6. **Above modals.** Hints draw in the browser's top layer, so open dialogs don't hide them.
7. **Site rules from the toolbar.** One click turns glint off for the current site.
8. **Zero idle cost.** No timers, observers or animation loops unless a mode is active.

### Not in v1

Firefox and Safari. A vim editor for text boxes. Global marks. PDF viewer support.
Custom user CSS: tokens only. Any network request. Telemetry of any kind.

## Design

### Pieces

- **Content script.** Runs on `<all_urls>` in the main frame at `document_start`. Owns the key engine, modes, scrolling, hints and the overlay.
- **Service worker.** Tab and history commands. Opens links in new tabs.
- **Popup.** On/off toggle for the current site.
- **Options page.** Hint letters, theme, site rules, key list.

### Key engine

- One `keydown` listener on `window`, capture phase.
- Ignore the event when any of these hold:
  - `isTrusted` is false
  - `isComposing` is true
  - Cmd, Ctrl or Alt is held and the combo isn't mapped
  - focus is in an editable element; `Esc` still blurs it
- Keys resolve through a prefix tree: `g` waits for `gg`, `gi`, `gt` and so on.
- A matched key is swallowed with `preventDefault` and `stopImmediatePropagation`. Its `keypress` and `keyup` are swallowed too. That stops x.com's own `j` and `k` from firing.
- Site rule `off`: the listener does nothing. Site rule `pass`: the listed keys go to the page.

### Hints pipeline

collect → visible → merge → label → place → render → type → act

- **collect.** Gather candidates from several sources:
  - Native controls: `a[href]`, `button`, `input`, `select`, `textarea`, `summary`.
  - ARIA roles: button, link, tab, menuitem and its variants, option, checkbox, radio, switch, treeitem, combobox.
  - `[onclick]`, `[jsaction*=click]`, `contenteditable`, and `tabindex >= 0`. Disabled and `aria-disabled` controls are skipped.
  - Shadow roots, walked recursively. Open roots through `el.shadowRoot`. Closed roots through `chrome.dom.openOrClosedShadowRoot`, asked only of custom elements: that call costs ~12µs, and asking every element cost 25ms on MDN.
  - `cursor: pointer` regions on `div, span, li, img, svg, p, td, label`. Only where the pointer style starts, and only when no real control sits inside or around it. Measured 3 to 10ms on real sites, inside the 10ms gate.
- **visible.** The candidate is in the viewport. It passes `checkVisibility()` with opacity and visibility checks. `elementFromPoint` at up to 3 points hits it or its descendant. Elements behind an open modal fail this, since they're inert.
- **merge.** Same `href` merges only when the links sit close: on one line within 60px, or stacked within 12px. So a post's avatar, name and handle become one hint, and the same author's next post keeps its own. The biggest instance keeps the hint. `javascript:` links and bare `#` links on the page never merge. Nested candidates with IoU ≥ 0.8 get one hint, on the surer kind, outer on a tie. All pure functions, unit tested.
- **label.** Length-limited, not Huffman: start with every single letter, and while there aren't enough, the worst shortest label becomes a prefix for a full row. Labels never get longer than the count needs, and singles keep the earliest letters. Targets sorted by weight take labels in order. Weight is kind × area, with area capped so one huge card can't outrank every button. Default letters are Vimium's: `sadfjklewcmpgh`.
- **place.** Slots in order:
  1. `left`: left of the first line, over empty space.
  2. `above`: above the target, over empty space.
  3. `beside`: left anyway, over neighboring text. A link in a sentence keeps its first letter readable.
  4. `over`: above anyway, over the line above. For comma lists of links, where the previous link blocks `beside`.
  5. `inside`: the top-left corner.

  No slot may cover another target, except a card that encloses this one. "Empty" means the hit element at 3 points is an ancestor of the target, and no glyph is drawn there. The costly glyph probe runs only where the hit element owns text. A last pass nudges overlapping hints right or down, at most 3 passes.
- **render.** One `<glint-ui>` host with inline `!important` styles and a closed shadow root. Test builds use an open one. Inside the root, a `popover="manual"` layer goes into the top layer. Its `::backdrop` is hidden, and page CSS can't reach it. Styles go in through `adoptedStyleSheets`, which page CSP doesn't block, with a `<style>` fallback. Hint sizes are measured from a probe once per label length.
- **type.** Keys narrow by label, in either case. Like Vimium, the modifiers held on the last key pick the tab:
  - Shift flips between this tab and a new background tab, so `f` + Shift opens a background tab and `F` + Shift opens here.
  - Ctrl opens a new front tab.
  - While Shift or Ctrl is held, the hint borders turn teal.
  - `/` starts a text filter over text content, `aria-label`, `title`, `alt` and `placeholder`. Each change gives the matches fresh labels and outlines the first. `Enter` picks it, `Tab` or Backspace on an empty filter goes back to labels, and a unique match acts at once.
  - Backspace undoes a letter. `Esc` exits. Named keys like the arrows leave hint mode and still do their job.
  - Changed 2026-11-25: Shift-typing used to filter. The owner wanted Vimium's Shift behavior, so the filter moved to `/`.
- **exit.** Document scroll, resize, window blur or tab switch end hint mode, since positions go stale. Inner scrollers don't, so carousels can't kill it.
- **act.**
  - `f`: text fields get focus with the caret at the end. `select` gets focus and `showPicker()`. Everything else gets a full pointer and mouse event sequence at the center of its visible box.
  - `F`: for http, https and file links, the service worker opens the tab next to the current one, in the background. Other elements get a Cmd-click, or Ctrl-click off macOS.
  - `yf`: copy the `href`.
  - `javascript:` links, for `f` and `F` alike, get clicked by `main.js` in the page's own world. Chrome blocks `javascript:` URLs started from an extension's isolated world. Confirmed: the console shows a CSP violation.

### Help overlay

`?` opens a panel in the same layer, listing every active key by group. Any key closes it. Escape and `?` are used up; other keys still do their job.

### Theme

The theme uses PRISM tokens from glass `hooks/palette.ts`.

- Dark: background `#0e2a3a` at 92%, text `#dcdcdc`, typed letters `#a3a3a3`, border solid `#8c6ff0`, match outline `#8c6ff0`.
- Light: background `#ffffff` at 95%, text `#0a1f30`, typed letters `#6c6c6c`, border `#7a5ce6`.
- New-tab mode, while Shift or Ctrl is held: the pill fills `#43b581` teal with `#0a1f30` text. Typed letters are underlined. The light theme adds a `#1f7a52` border.
- Accessibility, unit tested in `theme.test.ts`, checked 2026-11-25 against WCAG 2.2:
  - label text: 11:1 on dark pages, 8.5:1 on a pill over a white image (1.4.3 and 1.4.6)
  - typed letters: at least 4.6:1 over black or white (1.4.3)
  - pill edge: the dark border is 5.2:1 on YouTube's `#0f0f0f` and 3.7:1 on white images, the light border 4.7:1 on white (1.4.11). The old 60% border was 2.6:1.
  - new-tab mode changes brightness by 5.9:1, not just hue, so it reads without color vision (1.4.1). Its text is 6.5:1.
- Auto: sample the page background under the viewport center, walking up until a background isn't transparent. Relative luminance below 0.4 picks dark.
- Shape: `ui-monospace` 11px, weight 600, 4px radius, 1px 4px padding, soft shadow. No animation.

### Settings (`chrome.storage.sync`)

```ts
type Settings = {
  hintChars: string                    // default "sadfjklewcmpgh"
  theme: 'auto' | 'dark' | 'light'     // default 'auto'
  smoothScroll: boolean                // default true
  scrollStep: number                   // px, default 60
  rules: { host: string; mode: 'off' | 'pass'; keys?: string }[]
  keymap: Record<string, CommandId>    // overrides only
}
```

- A host is an exact host or `*.domain`. Lowercase, no port, no path.
- An exact host beats a wildcard. `*.google.com` covers `google.com` and every subdomain.
- Rules only target http and https hosts. The popup says glint can't run on other pages.
- Every read is validated. A bad value falls back to its default, and a bad rule or mapping is dropped on its own.
- Rules apply live when storage changes. No reload needed.
- Until storage answers on page load, glint passes every key. So an "off" site never sees a key swallowed.

### Security

- Required permissions: `storage`, `sessions`, `activeTab`. Host access is `<all_urls>`, for the content scripts only.
- Two content scripts. `content.js` runs in the isolated world and does everything. `main.js` runs in the page's own world. It's 11 lines, and its only job is clicking a `javascript:` link when glint fires a `glint:click` event at it. A page firing that event itself only clicks its own link: no new power.
- `activeTab` lets the popup read the current tab's URL. That replaces the broader `tabs` permission, which v1 doesn't need.
- No `clipboardWrite`. T5 showed the hidden-textarea fallback copies on a plain-http page without it.
- Without `tabs`, the service worker sees no tab URLs. The e2e tests confirm that.
- Each permission lands in the manifest with the task that first uses it.
- Optional permissions, each requested the first time a key needs it, from inside the omnibar frame under the keypress: `tabs` for `T`, `history` and `bookmarks` for `o`, `bookmarks` for `b`, `clipboardRead` and `offscreen` for `p`. The options page can allow or remove each one. Test builds hold them as required so e2e can run.
- The clipboard is read by a short-lived offscreen document for the worker. Its text never reaches the page's content script.
- Content scripts run in all frames. Frame messages go through the worker, stay in the sender's tab, and take the frame id from Chrome, never the message. Children can reach only the top frame.
- The service worker takes tab ids from `sender.tab`, never from the message body.
- Dependency install scripts are off through `ignore-scripts=true` in `.npmrc`. Chrome for Testing gets installed by an explicit `npm run setup:browser`.
- Never requested: `userScripts`, `cookies`, `webRequest`, `debugger`.
- No remote code, no `eval` and no `new Function`. No network requests.
- Page strings never go through `innerHTML`. Only `textContent`.
- Untrusted key events are ignored. A page can't press keys for us, for example a fake `x` to close tabs.
- The service worker accepts only known message types with checked fields. It opens only `http`, `https` and `file` URLs. `javascript:` links are clicked in the page instead.
- The omnibar renders in an extension-origin iframe. History and bookmark titles never enter the page's DOM. It's exposed through `web_accessible_resources` with `use_dynamic_url`.
- Run the security-and-hardening skill before any task that touches storage, messages or the omnibar.

### Performance budgets

- Idle: no extension tasks in a 10s Performance trace of an idle x.com tab.
- Page load: content script startup costs at most 1ms of main-thread time.
- `f` to hints painted: at most 50ms on x.com home. Also no slower than Vimium on the same view.
- Content script: at most 50 KB minified.
- No `requestAnimationFrame` loop, except while a scroll key is held.

## Tech stack

TypeScript 7 in strict mode. Chrome MV3: the owner runs 158, and the manifest floor is 121 for `checkVisibility()`. esbuild for bundling.
Vitest with happy-dom for unit tests. Puppeteer for e2e: Chrome for Testing with `enableExtensions`.
Node 26 and npm. No runtime dependencies.

## Commands

```sh
npm install             # install scripts are off, see Security
npm run setup:browser   # one time: Chrome for Testing for e2e
npm run build       # bundle to dist/, then Load unpacked in chrome://extensions
npm run dev         # rebuild on change
npm run typecheck   # tsc --noEmit
npm test            # vitest run, unit tests
npm run test:e2e    # puppeteer, loads dist/ in Chrome for Testing
npm run size        # print minified bundle sizes
npm run zip         # dist/ packed as glint-<version>.zip
node test/live/compare.ts <vimium-dir>   # glint vs Vimium on real sites, needs network
node test/live/idle.ts                   # idle cost, with and without glint
```

## Project structure

```
glint/
  SPEC.md             this contract
  README.md           first-person readme and credits
  manifest.json       MV3 manifest, copied into dist/
  build.ts            esbuild script, run with node
  src/content/        key engine, modes, scroll, overlay, help
  src/main/           page-world script: clicks javascript: links
  src/content/hints/  collect, visible, merge, labels, place, act
  src/background/     service worker: commands, message checks
  src/shared/         settings, rules, command ids, theme tokens
  src/ui/             popup, options; omnibar in phase 5
  test/unit/          vitest, pure logic
  test/e2e/           puppeteer specs and harness
  test/fixtures/      local pages: x-like timeline, nested controls, modal, shadow DOM, inner scroller, hostile CSS
  test/live/          real-site comparison with Vimium, idle cost
  tasks/              plan, todo, live-checks
  dist/               build output, git-ignored
```

## Code style

```ts
// Two candidates that are really one control get one hint.
export const sameControl = (a: Candidate, b: Candidate): boolean =>
  (a.href !== undefined && a.href === b.href) || iou(a.box, b.box) >= 0.8

export const iou = (a: Box, b: Box): number => {
  const w = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
  const h = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))
  const overlap = w * h
  return overlap / (area(a) + area(b) - overlap || 1)
}
```

- Logic lives in pure functions. DOM reads happen in collect and visible. DOM writes happen only in render and act.
- Read the DOM in one batch, then write in one batch. No layout thrashing.
- Named exports only. No classes unless state needs one.
- Comments say why, not what.

## Testing strategy

- **Unit, Vitest with happy-dom.** Covers key parsing, the prefix tree, editable detection, rule matching, settings validation, labels, merge rules, placement and collision math, and message checks. Pure logic gets its test first.
- **E2E, Puppeteer with Chrome for Testing.** Runs against fixture pages served locally from `test/fixtures`. Every hint-quality claim in Success criteria has a fixture assertion. Test builds open the shadow root so tests can read hints.
- **Live checks, manual.** Done in the owner's Chrome with Load unpacked and Vimium off. Sites: x.com, linkedin.com, github.com, youtube.com, google.com results, MDN, news.ycombinator.com, and one page with a modal. Record hint count, latency and a screenshot per site in `tasks/live-checks.md`.
- **Perf.** Take Performance traces for idle and for `f` latency on x.com. Record the numbers in `tasks/live-checks.md`.

## Boundaries

- **Always:** typecheck and unit tests before each commit. E2E before each checkpoint. `textContent` for page strings. Check `isTrusted`. Update this spec first when a decision changes.
- **Ask first:** any new dependency, any new permission, changing a default key, publishing to the Chrome Web Store, making the repo public.
- **Never:** remote code, `eval`, network requests or telemetry. The `userScripts` API. Copying code from Vimium, Vimium C or Link Hints: port ideas only and credit them in the README. Committing secrets.

## Success criteria

1. Every v1 key works on fixtures in e2e, and on every site in the live-check list.
2. On x.com home, with the same viewport, compared to Vimium 2.4.2:
   - total hints are at most 60% of Vimium's count
   - each tweet body gets at most 1 hint
   - one author's avatar, name and handle share 1 hint
   - no hint covers the first character of its own text link when there's room left of it or above it
   - every tweet action still gets a hint: reply, repost, like, views, bookmark and share. So does every nav item and every Follow button.
3. Hint text contrast is at least 4.5:1 in both themes. Auto picks dark on x.com's dark mode and light on a white page.
4. Every performance budget is met, measured and written down.
5. A page can't trigger any command with synthetic key events. Checked in e2e.
6. The toolbar toggle turns glint off for the current site and back on, without a reload.
7. The manifest's permissions match the Security section exactly.

## Status (2026-11-25)

- v1, T1 to T15, is built. Phase 5, T16 to T19, is built the same day, plus counts, marks, visual mode, `]]` `[[`, `gu` `gU` and the extra tab keys.
- 137 unit tests and 120 browser tests pass. One frame test, a cross-origin label click, failed 2 times in about 25 runs and passed every run after. It's watched, not fixed.
- Production content.js is 53.5 KB, 19.9 KB gzipped. With 20 iframes: 0.3ms of script per frame at load, 0ms idle, and only the focused frame reads settings.
- Quick taps of `j` used to land short, because Chrome restarts a smooth scroll from where it is. Steps now add onto the running target.
- Measured against Vimium 2.4.2 in headless Chrome for Testing, 1440×900, top frame only, median of 3 runs:

| Site | glint hints | Vimium hints | glint ms | Vimium ms |
|---|---|---|---|---|
| github.com repo | 85 | 113 | 26 | 28 |
| en.wikipedia.org article | 111 | 123 | 31 | 28 |
| developer.mozilla.org page | 56 | 58 | 41 | 49 |
| youtube.com home | 22 | 43 | 17 | 19 |

- Idle: 0ms of script over 10 quiet seconds with glint loaded, same as with no extension.
- Not yet checked: Success criterion 2, x.com against Vimium, needs the owner's logged-in Chrome. So do the LinkedIn and modal live checks.

## Decisions (2026-11-25)

- Spec approved by the owner.
- Name: `glint`.
- Smooth scrolling on by default.
- Public repo. The first push still waits for the owner's go-ahead.
- Labels are length-limited instead of Huffman, for a bounded worst case. See Hints pipeline, label.
- `javascript:` links go through a page-world script. Chrome blocks them from the isolated world.
- Closed shadow roots are searched only on custom elements, for speed.

## Open questions

1. The owner built all of phase 5. Live checks for it are open: the permission dialogs, and keys on real sites.
2. Load unpacked only, or publish to the Chrome Web Store later?
