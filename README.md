# glint

Keyboard browsing for Chrome, with hints that don't get in the way.

Early: v0.1.

I used Vimium for years. The keys are great. The hints aren't: on x.com one
screen gets about 150 bright yellow boxes, they sit on top of the words I'm
trying to read, and one line of text can get six of them. glint keeps
Vimium's keys and redoes the hints.

```
Vimium                               glint
[AF]son learned. W[DF]ll close       [S] Lesson learned. We will close
the s[EF]rce of T3 Code[FF]night         the source of T3 Code tonight
```

## What's different

- **Quiet looks.** Small dark pills in my PRISM colors on dark pages, a light
  version on light pages. It picks one by looking at the page.
- **Hints sit beside the text.** Left of a link if there's room, above it if
  not. A link inside a sentence covers the word before it, not its own first
  letter.
- **Fewer hints.** A post's avatar, name and handle go to the same profile, so
  they get one hint. Invisible and covered controls get none.
- **Short labels where they count.** Bigger targets get one-letter labels.
- **Filter by text.** Press `/` in hint mode and type part of a link's text.
  One match clicks right away.
- **The rest of Vimium.** Find, visual mode, marks, the omnibar, tab search,
  counts and the tab keys. Find paints matches without touching the page.
- **Above pop-ups.** Hints draw in the browser's top layer, over open dialogs.
- **Per-site off switch.** Click the toolbar button on any site.
- **No idle cost.** No timers or observers. Nothing runs until I press a key.

## Keys

The defaults are Vimium's. They work anywhere on a page except inside a text
field, where every key types as usual. `Esc` leaves the field, and then glint's
keys work again.

- `⌥` is Option on a Mac and Alt on Windows and Linux.
- Put a number before a key to repeat it: `5j` scrolls five steps, `3x` closes
  three tabs, `2gt` moves two tabs right. The number still reaches the page, so
  YouTube's number keys keep seeking.
- `?` shows every key on the page itself, and the settings page lists them too.

### Scroll

| Key | What it does |
|---|---|
| `j` | Scroll down one step, 60px by default. Hold it to glide down smoothly. |
| `k` | Scroll up one step. Hold to keep going. |
| `h` | Scroll left one step. |
| `l` | Scroll right one step. |
| `d` | Scroll down half a screen. |
| `u` | Scroll up half a screen. |
| `gg` | Jump to the top of the page. |
| `G` | Jump to the bottom of the page. |
| `m` then a letter | Save the current scroll spot under that letter, `a` to `z`. |
| `` ` `` then a letter | Jump back to the spot saved under that letter. |
| `` ` `` `` ` `` | Jump back to where I was before the last jump, `gg` and `G` included. |

Scrolling moves whatever is under the middle of the screen, like a chat pane or
a sidebar, and falls back to the page. Marks last until the page reloads.

### Hints

Hints put a short label on every link, button and field I can see. Typing a
label acts on it.

| Key | What it does |
|---|---|
| `f` | Click a link or button, or focus a field. |
| `F` | Open a link in a new tab in the background. |
| `⌥f` | Open several links in background tabs. Hints come back after each pick, until `Esc`. |
| `gh` | Hover over something, for menus that open on mouse hover. |
| `yf` | Copy a link's URL. |

While hints are showing:

| Key | What it does |
|---|---|
| letters | Type a label to pick it. Upper or lower case both work. |
| `Shift` + label | Open in a new background tab instead. From `F`, open in this tab instead. Hints turn teal while `Shift` is held. |
| `Ctrl` + label | Open in a new tab in front. |
| `/` | Filter by text: type part of a link's words. One match left acts at once. |
| `Tab` | Leave the filter and go back to typing labels on what's left. |
| `Enter` | Pick the outlined match. |
| `Backspace` | Undo the last letter typed. |
| `Esc` | Close the hints. |

Hints cover every visible iframe too. Scrolling, resizing or switching tabs
closes them, since the labels would be in the wrong places.

### Find

| Key | What it does |
|---|---|
| `/` | Open the find bar and search the page as I type. |
| `n` | Go to the next match. |
| `N` | Go to the previous match. |

In the find bar:

| Key | What it does |
|---|---|
| text | Search as I type. Lowercase matches any case. An uppercase letter makes it exact. |
| `↓` `↑` | Step through matches without closing the bar. |
| `Enter` | Close the bar and keep the search. If the match is inside a link, the link gets focus, so `Enter` again follows it. |
| `Backspace` | Delete a letter. On an empty bar it closes the bar. |
| `Esc` | Cancel: clear the matches and scroll back to where I started. |

Matches stay painted until I press `Esc` or click the page. `n` and `N` belong
to the page until there's a search, so a site's own `n` and `N` keep working.

### Select text

| Key | What it does |
|---|---|
| `v` | Start selecting with the keyboard. It starts at the find match, my current selection, or the first text on screen. |
| `V` | The same, by whole lines. |

While selecting:

| Key | What it does |
|---|---|
| `h` `l`, `←` `→` | Extend one letter left or right. |
| `j` `k`, `↓` `↑` | Extend one line down or up. |
| `w` | Extend to the start of the next word. |
| `e` | Extend to the end of the word. |
| `b` | Extend back one word. |
| `0` | Extend to the start of the line. |
| `$` | Extend to the end of the line. |
| `gg` | Extend to the top of the page. |
| `G` | Extend to the bottom of the page. |
| `o` | Swap which end of the selection moves. |
| `y` | Copy the selection and stop. |
| `v` `V` | Switch between letters and lines. Pressing the current one stops. |
| `Esc` | Stop and clear the selection. |

Numbers repeat here too: `3w` extends three words. `⌘C` and `Ctrl+C` still
copy as usual.

### Open

| Key | What it does |
|---|---|
| `o` | Open a URL or search the web in this tab. History and bookmarks show up once I allow them. |
| `O` | The same, in a new tab. |
| `b` | Open a bookmark in this tab. |
| `B` | Open a bookmark in a new tab. |
| `T` | Search my open tabs by title or URL, and switch to one. |
| `p` | Open the URL on my clipboard in this tab. If it isn't a URL, search for it. |
| `P` | The same, in a new tab. |

In the open bar:

| Key | What it does |
|---|---|
| text | Narrow the list. Scattered letters match, so `gtb` finds "GitHub trending blog". |
| `↓` `↑`, `Tab` `Shift+Tab`, `Ctrl+n` `Ctrl+p` | Move through the list. |
| `Enter` | Open the highlighted row. From `T` it switches to that tab. |
| `Shift+Enter` | Open in the other place: a new tab from `o` and `b`, this tab from `O` and `B`. |
| `Esc` | Close the bar. |

The first time `T`, `b`, `p` or history in `o` needs a permission, the bar shows
an Allow row. `Enter` on it asks Chrome once. Searches go to Google unless I set
another search URL in settings.

### Tabs

| Key | What it does |
|---|---|
| `J` or `gT` | Go to the tab on the left. |
| `K` or `gt` | Go to the tab on the right. |
| `g0` | Go to the first tab. |
| `g$` | Go to the last tab. |
| `^` | Go back to the tab I used last, even in another window. |
| `<<` | Move this tab one place left. |
| `>>` | Move this tab one place right. |
| `⌥p` | Pin or unpin this tab. |
| `⌥m` | Mute or unmute this tab. |
| `W` | Move this tab into a new window. |
| `t` | Open a new tab next to this one. |
| `yt` | Duplicate this tab. |
| `x` | Close this tab. `3x` closes it and the two to its right, 25 at most. |
| `X` | Reopen the last closed tab. `3X` reopens three. |

### Page

| Key | What it does |
|---|---|
| `H` | Go back. |
| `L` | Go forward. |
| `]]` | Go to the next page of results, by following the page's Next link. |
| `[[` | Go to the previous page of results. |
| `gu` | Go up one level in the URL: `github.com/me/repo/issues` goes to `github.com/me/repo`. |
| `gU` | Go to the site's home page. |
| `r` | Reload the page. |
| `yy` | Copy the page's URL. |
| `gi` | Put the cursor in the first text field on screen. |

### Modes and help

| Key | What it does |
|---|---|
| `i` | Pass every key to the page until `Esc`, for sites with their own shortcuts. |
| `Esc` | Leave whatever glint is doing, or leave a text field. |
| `?` | Show every key. Any key closes it. |

### Sites that use the same keys

Some sites have their own shortcuts. On YouTube, `m` mutes, `<` and `>` change
speed, and `/` jumps to search. glint takes those keys, like Vimium does. To give
them back on one site, open glint's settings and add a Pass rule, for example
`youtube.com` with keys `m<>/`. The toolbar button turns glint off for a site
completely.

## Install

It isn't on the Chrome Web Store. To build it, with Node 22.18 or newer:

```sh
git clone https://github.com/rashedInt32/glint.git
cd glint
npm install
npm run build
```

Then open `chrome://extensions`, turn on Developer mode, click Load unpacked
and pick the `dist` folder. Turn Vimium off first, or both will answer every key.

## Privacy

glint makes no network requests and has no analytics. At install it asks for:

- `storage`, for settings
- `sessions`, so `X` can reopen a closed tab
- `activeTab`, so the toolbar button can see which site I'm on

A few keys need more, and ask the first time I use them:

- `T` asks for `tabs`, to show tab titles
- `o` asks for `history` and `bookmarks`, only when I choose to see them
- `b` asks for `bookmarks`
- `p` asks for `clipboardRead` and `offscreen`, to read the clipboard

Settings has a Permissions section to allow or remove each one. Tab titles,
history, bookmarks and clipboard text stay inside glint's own frame. The page
never gets them.

A one-line script in each page's own world exists only to click `javascript:`
links, which Chrome won't let an extension run directly.

## Develop

```sh
npm run dev               # rebuild on change
npm run typecheck
npm test                  # unit tests
npm run setup:browser     # once: Chrome for Testing
npm run test:e2e          # browser tests against local fixture pages
npm run zip               # dist zipped for upload
```

`test/live/compare.ts` runs glint and Vimium side by side on real sites and
saves hint counts, timings and screenshots. `test/live/idle.ts` checks that an
idle tab costs nothing. `SPEC.md` is the contract.

## Known limits

- Closed shadow roots are searched only on custom elements, which is where they
  live in practice.
- Very dense link lists, like a comma list of links in a Wikipedia article, can
  still put a hint over a link's first letter.
- Find doesn't search inside shadow roots or iframes.
- Hover can't trigger menus built only with CSS `:hover`.
- Marks last until the page reloads.
- After glint updates, already-open tabs need a reload to use the new version.

## Credits

The keys and the idea come from [Vimium](https://github.com/philc/vimium) (MIT).
Text filtering and the focus on hint placement come from
[Link Hints](https://github.com/lydell/LinkHints) (MIT). No code is copied from
either. The colors are PRISM from my [glass](https://github.com/rashedInt32/glass).

## License

MIT
