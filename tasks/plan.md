# Implementation Plan: glint

Status: DRAFT. It follows SPEC.md and waits for approval with it.

## Overview

A from-scratch MV3 Chrome extension. It covers Vimium's default keys and adds better-looking, sparser hints that avoid covering text.
The riskiest parts come first: loading the extension in tests, then the key engine.
Hints come after the key core works, because they're the main reason to build this.

## Architecture decisions

- **Build from scratch, not a Vimium C fork.** Vimium C is about 2 MB of TypeScript, and our changes hit its hint core.
- **Content script in the main frame only for v1.** Iframe hints wait for phase 5.
- **Hints in a closed shadow root inside a `popover="manual"` host.** That gives style isolation and puts hints above modals.
- **Hint logic as pure functions over plain data.** Candidate kind, box and href. That way merge, label and place are unit-testable without a browser.
- **Omnibar in an extension-origin iframe**, not the page DOM. History never leaks into pages.
- **No runtime dependencies.** esbuild, Vitest, happy-dom and Puppeteer are dev-only.

## Dependency graph

```
T1 scaffold ── T2 e2e harness
      │
      └── T3 key engine ──┬── T4 scroll
                          ├── T5 tab/history commands
                          └── T6 settings + site rules
                                   │
      T7 collect + visible ────────┤
            ├── T8 merge    ┐
            ├── T9 labels   ├── T11 overlay + theme ── T12 typing + actions
            └── T10 place   ┘
                                   │
                    T13 options, T14 help, T15 README
                                   │
              T16–T19 later, pending Open question 1
```

## Phases

1. **Foundation:** T1, T2. Checkpoint A.
2. **Keys and commands:** T3, then T4, T5 and T6. Checkpoint B.
3. **Hints:** T7, then T8, T9 and T10, then T11 and T12. Checkpoint C: x.com comparison with Vimium.
4. **Polish:** T13, T14, T15. Checkpoint D: v1 done.
5. **Later:** T16 to T19, scoped by Open question 1.

## Parallel work

- After T3: T4, T5 and T6 touch separate files and can run as parallel agents.
- After T7 defines the `Candidate` type: T8, T9 and T10 are pure modules and can run in parallel.
- Builds and perf measurements stay off parallel runs, so the numbers stay clean.

## Risks and mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| E2E can't load the extension | High | T2 runs first. Fallback is Load unpacked in the owner's Chrome plus the chrome-devtools MCP. |
| x.com's own j/k fire alongside ours | Med | Swallow matched keys in the capture phase. Per-site `pass` rules cover the rest. |
| Synthetic clicks fail on some React apps | Med | Full pointer and mouse sequence. Live-check list covers React-heavy sites. |
| `cursor: pointer` scan too slow on big pages | Med | T7 measures it on the timeline fixture and gates it by a time budget. |
| Fewer hints hide a control the owner needs | High | Coverage criterion in Success criteria 2. Merge rules stay conservative. |
| Top-layer host clashes with page popovers or fullscreen | Low | Modal fixture in T11. Fallback is a max z-index fixed host. |
| Vimium and glint both active during testing | Low | Disable Vimium in the test profile and during live checks. |

## Open questions

See SPEC.md, Open questions. Question 1 decides phase 5.
