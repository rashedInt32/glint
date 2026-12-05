// Phase timing for test builds. Every call sits behind `if (__TEST__)`, so
// production bundles drop it. Results land in <html data-glint-phases>.
let last = 0
let phases: Record<string, number> = {}

export function begin(): void {
  phases = {}
  last = performance.now()
}

export function mark(name: string): void {
  const now = performance.now()
  phases[name] = Math.round(((phases[name] ?? 0) + now - last) * 10) / 10
  last = now
}

export function publish(): void {
  document.documentElement.dataset.glintPhases = JSON.stringify(phases)
}
