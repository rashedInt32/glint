# <img src="assets/icon-128.png" width="36" height="36" alt="" align="top"> glint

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
- **Selecting starts where I say.** `v` shows a cursor first and selects
  nothing until I start it. `s` jumps the cursor to any text on the page, like
  flash.nvim with the reach of `⌘F`. `S` labels each paragraph and code block,
  and a label selects it.
- **The rest of Vimium.** Find, marks, the omnibar, tab search, counts and the
  tab keys. Find paints matches without touching the page.
- **Above pop-ups.** Hints draw in the browser's top layer, over open dialogs.
- **Per-site off switch.** Click the toolbar button on any site.
- **No idle cost.** No timers or observers. Nothing runs until I press a key.

## Keys

The defaults are Vimium's, plus `s` and `S` for selecting. They work anywhere on
a page except inside a text field, where every key types as usual. `Esc` leaves the field, and then glint's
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

Selecting takes two steps, like Vim. First a cursor, then a selection from it.

| Key | What it does |
|---|---|
| `v` | Show a cursor on the page. Nothing is selected yet. |
| `V` | The same, ready to select whole lines. |
| `s` | Jump: put the cursor on any text on the page. |
| `S` | Label every block of text on screen. Pressing a label selects that block. |

The pill at the bottom of the screen names the mode I'm in:

- **Cursor.** A block cursor moves over the text. Nothing is selected.
- **Visual.** A selection grows from where the cursor was, letter by letter.
- **Visual line.** The same, in whole lines.
- **Jump.** I'm typing text to go to. The pill shows what I typed and a count.
- **Block.** Every block on screen has a label, waiting for me to pick one.

The cursor first shows at the find match, else a caret I placed with the mouse,
else where I last left it on this page, else the first line of the page's main
text. That is only a first guess. The cursor reaches every visible letter,
menus and pinned bars included. If I already selected text with the mouse, `v`
skips the cursor and carries on from that selection.

`s` is flash.nvim crossed with the browser's own find. I type a few letters of
the text I want and it searches the whole page. Every match lights up. One is
the current match, in yellow, and the pill counts it: `2/5`. If no match is on
screen, the page scrolls to the first one below.

In a jump:

| Key | What it does |
|---|---|
| a label | Go to that match. Matches on screen each get a label after them. |
| `Tab`, `Ctrl+n`, `↓` | Make the next match current and scroll to it. |
| `Shift+Tab`, `Ctrl+p`, `↑` | The same, for the previous match. |
| `Enter` | Go to the current match. |
| Backspace | Remove a letter. With nothing typed, back out. |
| `Esc` | Back out, and scroll back to where I started. |

A label never uses a letter that could be the next one I type. An uppercase
letter makes the search match case. On Windows and Linux, Chrome keeps
`Ctrl+N` for a new window, so use `Tab` there.

`S` labels paragraphs, headings, list items, table cells, whole code blocks and
inline code. `S`, a label, then `y` copies a code block in three keys.

At the cursor:

| Key | What it does |
|---|---|
| `h` `l`, `←` `→` | Move one letter left or right. |
| `j` `k`, `↓` `↑` | Move one line down or up. |
| `w` `e` `b` | Move by word. |
| `0` `$` | Start or end of the line. |
| `gg` `G` | First or last text of the page. |
| `d` `u` | Half a screen down or up. |
| `s` | Jump to text anywhere on the page. |
| `/` `n` `N` | Find, and move the cursor to each match. |
| `v` or `Enter` | Start selecting from the cursor. After `V`, `Enter` selects lines. |
| `V` | Start selecting whole lines. |
| `S` | Select a block by its label. |
| `Esc` | Clear a search if there is one. Otherwise leave. |

While selecting, the same moves extend the selection, and:

| Key | What it does |
|---|---|
| `s` | Extend to a match anywhere on the page. |
| `S` | Replace the selection with a block. |
| `o` | Swap which end of the selection moves. |
| `y` | Copy the selection and leave. |
| `v` `V` | Switch between letters and lines. Pressing the current one goes back to the cursor. |
| `Esc` | Drop the selection and go back to the cursor. |

A block marks the cursor. Once a selection starts, a thin bar marks the end
that moves. Numbers repeat here too: `3w` moves three words. `⌘C` and `Ctrl+C`
still copy as usual. A click leaves.

The motion is small. The cursor slides to its new place, labels fade in, and
the pill's words cross-fade when the mode changes. All of it is off when the
system asks for reduced motion.

Two limits: the cursor can't enter text inside a shadow root, or inside a text
field, which has its own caret. In an iframe, focus the frame first.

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
- The visual mode cursor, `s` and `S` don't reach text inside shadow roots or
  text fields. In an iframe they work once the frame has focus.
- `S` only labels blocks that are on screen. Scroll first, or jump near with `s`.
- `s` stops at 1,000 matches, as find does. The count then ends in `+`.
- Hover can't trigger menus built only with CSS `:hover`.
- Marks last until the page reloads.
- After glint updates, already-open tabs need a reload to use the new version.

## Credits

The keys and the idea come from [Vimium](https://github.com/philc/vimium) (MIT).
Text filtering and the focus on hint placement come from
[Link Hints](https://github.com/lydell/LinkHints) (MIT). The `s` jump and its
labels come from [flash.nvim](https://github.com/folke/flash.nvim). No code is
copied from any of them. The colors are PRISM from my [glass](https://github.com/rashedInt32/glass).

## License

MIT
