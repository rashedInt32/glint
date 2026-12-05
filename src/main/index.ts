// Runs in the page's own JavaScript world, not glint's isolated one.
// Its only job: click a javascript: link when glint asks. Chrome blocks
// extensions from running javascript: URLs, but the page itself may run its own.
// A page could fire this event too, which only clicks its own link: no new power.
addEventListener(
  'glint:click',
  (event) => {
    const target = event.composedPath()[0]
    if (target instanceof HTMLAnchorElement && target.protocol === 'javascript:') target.click()
  },
  true,
)
