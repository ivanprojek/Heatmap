/**
 * Contour-line extraction (marching squares) for heatmap thresholds.
 *
 * Produces polylines (in floor-plan pixel space) along the boundaries where
 * the scalar field equals a given level, e.g. the -60 dBm and -65 dBm
 * isolines. Used by the "Contour: ON" heatmap option.
 */

export interface ContourPoint {
  x: number
  y: number
}

export interface ContourResult {
  level: number
  polylines: ContourPoint[][]
}

function dist2(a: ContourPoint, b: ContourPoint): number {
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2
}

function interpolate(
  a: number,
  b: number,
  level: number,
  p1: ContourPoint,
  p2: ContourPoint,
): ContourPoint {
  if (Math.abs(b - a) < 1e-9) return { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 }
  const t = (level - a) / (b - a)
  return { x: p1.x + t * (p2.x - p1.x), y: p1.y + t * (p2.y - p1.y) }
}

/**
 * Extract contour polylines for one level from a grid.
 * `values[i + j*width]` sits at image position (ox + i*cell, oy + j*cell).
 */
export function extractContour(
  values: Float32Array,
  width: number,
  height: number,
  cell: number,
  ox: number,
  oy: number,
  level: number,
): ContourResult {
  const segments: { a: ContourPoint; b: ContourPoint }[] = []

  for (let j = 0; j < height - 1; j++) {
    for (let i = 0; i < width - 1; i++) {
      const v00 = values[i + j * width]
      const v10 = values[i + 1 + j * width]
      const v11 = values[i + 1 + (j + 1) * width]
      const v01 = values[i + (j + 1) * width]
      if ([v00, v10, v11, v01].some((v) => Number.isNaN(v))) continue

      const caseIdx =
        (v00 >= level ? 8 : 0) |
        (v10 >= level ? 4 : 0) |
        (v11 >= level ? 2 : 0) |
        (v01 >= level ? 1 : 0)
      if (caseIdx === 0 || caseIdx === 15) continue

      const tl = { x: ox + i * cell, y: oy + j * cell }
      const tr = { x: ox + (i + 1) * cell, y: oy + j * cell }
      const br = { x: ox + (i + 1) * cell, y: oy + (j + 1) * cell }
      const bl = { x: ox + i * cell, y: oy + (j + 1) * cell }

      const top = interpolate(v00, v10, level, tl, tr)
      const bottom = interpolate(v01, v11, level, bl, br)
      const left = interpolate(v00, v01, level, tl, bl)
      const right = interpolate(v10, v11, level, tr, br)

      let segA: { a: ContourPoint; b: ContourPoint } | null = null
      let segB: { a: ContourPoint; b: ContourPoint } | null = null

      switch (caseIdx) {
        case 1:
        case 14:
          segA = { a: left, b: bottom }
          break
        case 2:
        case 13:
          segA = { a: bottom, b: right }
          break
        case 3:
        case 12:
          segA = { a: left, b: right }
          break
        case 4:
        case 11:
          segA = { a: top, b: right }
          break
        case 5:
          segA = { a: left, b: top }
          segB = { a: bottom, b: right }
          break
        case 6:
        case 9:
          segA = { a: top, b: bottom }
          break
        case 7:
        case 8:
          segA = { a: left, b: top }
          break
        case 10:
          segA = { a: top, b: right }
          segB = { a: left, b: bottom }
          break
      }

      if (segA) segments.push(segA)
      if (segB) segments.push(segB)
    }
  }

  // Chain the segments into polylines.
  const used = new Array(segments.length).fill(false)
  const polylines: ContourPoint[][] = []
  for (let s = 0; s < segments.length; s++) {
    if (used[s]) continue
    used[s] = true
    const poly: ContourPoint[] = [segments[s].a, segments[s].b]
    let extended = true
    while (extended) {
      extended = false
      const head = poly[0]
      const tail = poly[poly.length - 1]
      for (let t = 0; t < segments.length; t++) {
        if (used[t]) continue
        const seg = segments[t]
        const tol = 1e-6
        if (dist2(head, seg.a) < tol) {
          poly.unshift(seg.b)
          used[t] = true
          extended = true
        } else if (dist2(head, seg.b) < tol) {
          poly.unshift(seg.a)
          used[t] = true
          extended = true
        } else if (dist2(tail, seg.a) < tol) {
          poly.push(seg.b)
          used[t] = true
          extended = true
        } else if (dist2(tail, seg.b) < tol) {
          poly.push(seg.a)
          used[t] = true
          extended = true
        }
        if (extended) break
      }
    }
    if (poly.length >= 2) polylines.push(poly)
  }

  return { level, polylines }
}

/** Convenience wrapper: extract contours for several levels at once. */
export function extractContours(
  values: Float32Array,
  width: number,
  height: number,
  cell: number,
  ox: number,
  oy: number,
  levels: number[],
): ContourResult[] {
  const out: ContourResult[] = []
  for (const lv of levels) {
    const r = extractContour(values, width, height, cell, ox, oy, lv)
    if (r.polylines.length > 0) out.push(r)
  }
  return out
}
