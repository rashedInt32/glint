# Tasks: glint

Status: T1 to T19 done 2026-11-25, plus the phase 5 extras below. Live checks that need the owner's logged-in Chrome are open: Checkpoints B, C and D.
Sizes: S is 1 to 2 files, M is 3 to 5 files. No task goes over 5 source files.

## Phase 1: Foundation

### T1: Scaffold that loads in Chrome
- [x] Acceptance:
  - `npm run build` writes `dist/` with the manifest, content script, service worker and popup stub.
  - Load unpacked in Chrome 158 shows no errors on chrome://extensions.
  - A dev build logs one line from the content script on any page.
- Verify: `npm run build && npm run typecheck`. Manual Load unpacked.
- Files: `package.json`, `tsconfig.json`, `build.ts`, `manifest.json`, `src/content/index.ts`, `src/background/index.ts`
- Depends on: nothing. Size: M
- Note: loading is proven in Chrome for Testing by T2. Loading in the owner's Chrome 158 happens at Checkpoint B. The dev log line was replaced by the e2e test marker.

### T2: E2E harness
- [x] Acceptance:
  - Puppeteer launches Chrome for Testing with `enableExtensions: ['dist']`.
  - It finds the service worker and serves `test/fixtures` on a local port.
  - It asserts the content script's test marker on a fixture page.
- Verify: `npm run test:e2e` is green twice in a row.
- Files: `test/e2e/harness.ts`, `test/e2e/smoke.test.ts`, `test/fixtures/basic.html`, `vitest.e2e.config.ts`
- Depends on: T1. Size: M

### Checkpoint A
- [x] Build, typecheck and e2e smoke are green. If T2 failed, switch to the fallback in plan.md before going on.

## Phase 2: Keys and commands

### T3: Key engine
- [x] Acceptance:
  - The prefix tree resolves `g` to `gg`, `gi`, `gt`, `gT`, `g0` and `g$`.
  - Editable fields are ignored, except that `Esc` blurs them. The same goes for IME composition and unmapped modifier combos.
  - Untrusted events are ignored.
  - Matched keys never reach a page listener. A fixture counts page `keydown`, `keypress` and `keyup` events.
  - `i` passes every key to the page until `Esc`.
- Verify: `npm test -- keys editable`, then `npm run test:e2e -- keys`.
- Files: `src/content/keys.ts`, `src/content/editable.ts`, `src/content/index.ts`, `test/unit/keys.test.ts`, `test/e2e/keys.test.ts`
- Depends on: T2. Size: M
- Note: went over 5 files. `engine.ts` holds the swallow rules apart from `index.ts`, with `engine.test.ts` and `editable.test.ts` alongside.

### T4: Scrolling
- [x] Acceptance:
  - `j` `k` `h` `l` `d` `u` `gg` `G` scroll the inner scroller under the viewport center when there is one, else the document.
  - A held key scrolls smoothly. The rAF loop stops on `keyup`.
  - `smoothScroll: false` makes steps instant.
- Verify: `npm run test:e2e -- scroll` on `test/fixtures/scrollers.html`.
- Files: `src/content/scroll.ts`, `test/fixtures/scrollers.html`, `test/e2e/scroll.test.ts`
- Depends on: T3. Size: S
- Note: the `smoothScroll: false` check runs in `rules.test.ts`, once settings existed.

### T5: Tab and history commands
- [x] Before starting: run the security-and-hardening skill, since this task touches messages.
- [x] Acceptance:
  - `J` `K` `gt` `gT` `g0` `g$` `x` `X` `t` `yt` `H` `L` `r` all work.
  - `yy` copies the URL, with an `execCommand` fallback on non-secure pages.
  - `gi` focuses the first visible input.
  - The service worker rejects unknown or malformed messages.
- Verify: `npm test -- messages`, then `npm run test:e2e -- tabs`.
- Note: no `clipboardWrite` needed. The copy fallback works on a plain-http page in e2e.
- Files: `src/shared/commands.ts`, `src/background/commands.ts`, `src/background/messages.ts`, `test/unit/messages.test.ts`, `test/e2e/tabs.test.ts`
- Depends on: T3. Size: M

### T6: Settings and site rules
- [x] Before starting: run the security-and-hardening skill, since this task touches storage.
- [x] Acceptance:
  - Invalid stored values fall back to defaults.
  - `off` and `pass` rules apply live when storage changes.
  - The popup toggles the current host on and off.
- Verify: `npm test -- settings rules`, then `npm run test:e2e -- rules`.
- Files: `src/shared/settings.ts`, `src/shared/rules.ts`, `src/ui/popup.html`, `src/ui/popup.ts`, `test/unit/settings.test.ts`
- Depends on: T3. Size: M

### Checkpoint B
- [x] Unit and e2e tests are green: 52 unit, 31 e2e, e2e green twice in a row.
- [ ] The owner tries the keys on 3 live sites with Vimium off.
- [x] Review before hints: the owner waived it and asked for everything built.

## Phase 3: Hints

### T7: Collect and visibility
- [x] Acceptance:
  - Every control in `controls.html` gets found, including ones inside open shadow roots.
  - Hidden, offscreen and covered controls are skipped.
  - The `cursor: pointer` scan is measured on `timeline.html`. It ships only if it stays at 10ms or less.
  - Exports the `Candidate` type used by T8 to T10.
- Verify: `npm run test:e2e -- collect`. Record the timing in `tasks/live-checks.md`.
- Files: `src/content/hints/collect.ts`, `src/content/hints/visible.ts`, `test/fixtures/controls.html`, `test/fixtures/timeline.html`, `test/e2e/collect.test.ts`
- Depends on: T3. Size: M
- Note: the pointer scan measured 3 to 10ms on GitHub, Wikipedia, MDN and YouTube, so it ships. Closed shadow roots are searched only on custom elements; asking every element took 25ms on MDN.

### T8: Merge rules
- [x] Acceptance:
  - Same `href` gets one hint.
  - Nested candidates with IoU ≥ 0.8 get one hint.
  - On `timeline.html`, each tweet body gets at most 1 hint and each author gets 1.
- Verify: `npm test -- merge`.
- Note: the first rule, merging by URL alone, dropped the second post's author. Merge now needs the links on one line within 60px, or stacked within 12px.
- Files: `src/content/hints/merge.ts`, `test/unit/merge.test.ts`
- Depends on: T7. Size: S

### T9: Labels
- [x] Acceptance:
  - Labels are prefix-free, one per target.
  - A heavier target never gets a longer label than a lighter one.
  - With 14 letters and 14 or fewer targets, every label is one letter.
- Verify: `npm test -- labels`.
- Note: length-limited labels instead of Huffman, for a bounded worst case.
- Files: `src/content/hints/labels.ts`, `test/unit/labels.test.ts`
- Depends on: T7, for the type only. Size: S

### T10: Placement
- [x] Acceptance:
  - A hint sits left of or above its target when there's room.
  - No two hints overlap after nudging.
  - Hints stay inside the viewport.
- Verify: `npm test -- place`.
- Note: added `beside` and `over` fallback slots after the live checks, so links in sentences and comma lists keep their own text readable.
- Files: `src/content/hints/place.ts`, `test/unit/place.test.ts`
- Depends on: T7, for the type only. Size: S

### T11: Overlay and theme
- [x] Acceptance:
  - Hints draw above an open `<dialog>`.
  - A fixture with hostile global CSS doesn't change them.
  - Auto theme picks dark and light correctly.
  - Hint text contrast is at least 4.5:1 in both themes.
- Verify: `npm test -- theme`, then `npm run test:e2e -- overlay`. Screenshots go to the owner.
- Files: `src/content/overlay.ts`, `src/shared/theme.ts`, `test/fixtures/modal.html`, `test/unit/theme.test.ts`, `test/e2e/overlay.test.ts`
- Depends on: T8, T9, T10. Size: M

### T12: Typing and actions
- [x] Acceptance:
  - `f`, `F` and `yf` work.
  - Typing narrows by label. Shift-typing filters by text. Backspace and `Esc` work.
  - Inputs get focus. A `select` opens its picker.
  - `F` opens a background tab next to the current one.
  - `javascript:` links get clicked in the page, never sent to the service worker.
- Verify: `npm run test:e2e -- hints`.
- Note: Chrome blocks `javascript:` URLs from the isolated world, confirmed by a CSP error. `src/main` clicks them from the page's own world.
- Files: `src/content/hints/mode.ts`, `src/content/hints/act.ts`, `src/background/commands.ts`, `test/e2e/hints.test.ts`
- Depends on: T11, T5. Size: M

### Checkpoint C: x.com against Vimium
- [x] Headless comparison with Vimium on GitHub, Wikipedia, MDN and YouTube. Results are in `tasks/live-checks.md`. Hacker News, Reddit and Stack Overflow block headless browsers.
- [ ] Live checks in the owner's Chrome: x.com, linkedin.com, and a page with a modal.
- [ ] x.com numbers for Success criterion 2. Criterion 4 is met on the four headless sites.
- [x] Before and after screenshots saved in `tasks/live-checks/`, local only.

## Phase 4: Polish

### T13: Options page
- [x] Acceptance:
  - The owner can change hint letters and theme, with a live preview.
  - The owner can edit site rules and see the key list.
  - Saves are validated.
- Verify: `npm run test:e2e -- options`. Manual look.
- Files: `src/ui/options.html`, `src/ui/options.ts`, `src/ui/options.css`, `test/e2e/options.test.ts`
- Depends on: T6, T11. Size: M

### T14: Help overlay
- [x] Acceptance: `?` shows every active key in the PRISM theme. `Esc` closes it.
- Verify: `npm run test:e2e -- help`.
- Files: `src/content/help.ts`, `test/e2e/help.test.ts`
- Depends on: T11. Size: S

### T15: README and packaging
- [x] Acceptance:
  - The README is first person. `grep -i owner README.md` finds nothing.
  - The README credits Vimium and Link Hints.
  - `npm run zip` makes an uploadable zip.
- Verify: `npm run zip`, then load the zip contents unpacked.
- Files: `README.md`, `build.ts`
- Depends on: T12. Size: S

### Checkpoint D: v1 done
- [ ] All 7 success criteria in SPEC.md are met and recorded. Open: criterion 2, x.com counts.
- [ ] The owner disables Vimium for a week.

## Phase 5: done 2026-11-25

- [x] **T16 Tab search `T`.** Extension-origin iframe. Fuzzy match on title and URL, Enter switches tab and window.
- [x] **T17 Omnibar `o` `O` `b` `B`.** Optional `history` and `bookmarks`, asked on first use from inside the frame.
- [x] **T18 Find `/` `n` `N`.** CSS Custom Highlights, smartcase, `n` and `N` cycle, `Esc` clears.
- [x] **T19 Hints in iframes.** `all_frames`, labels coordinated across frames by the service worker, lazy child frames.
- [x] **T20 Counts and Alt keys.** `5j`, `3x`, `2gt`. `<a-x>` tokens read from the physical key.
- [x] **T21 `]]` `[[` `gu` `gU`.**
- [x] **T22 Marks `m` and `` ` ``.**
- [x] **T23 Multi-open `⌥f` and hover `gh`.**
- [x] **T24 Tab keys `^` `<<` `>>` `⌥p` `⌥m` `W`.**
- [x] **T25 Visual mode `v` `V`.**
- [x] **T26 Clipboard `p` `P`.** Offscreen document, optional `clipboardRead` and `offscreen`.

### Checkpoint E: owner checks in real Chrome
- [ ] First use of `T`, `o` (Show history and bookmarks), `b` and `p`: the Allow row, then Chrome's dialog, then it works. Denying shows "Not allowed".
- [ ] Settings, Permissions: Allow and Remove change Chrome's state.
- [ ] The omnibar on a dark and a light site, YouTube and GitHub included.
- [ ] Hints inside a real embedded frame, such as a YouTube embed or a comments widget.
