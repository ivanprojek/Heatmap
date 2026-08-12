let counter = 0

/** Collision-resistant, dependency-free id generator. */
export function uid(prefix = 'id'): string {
  counter = (counter + 1) % 0xffff
  const rand = Math.random().toString(36).slice(2, 10)
  const ts = Date.now().toString(36)
  return `${prefix}_${ts}${rand}${counter.toString(36)}`
}
