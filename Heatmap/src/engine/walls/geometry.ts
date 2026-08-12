/**
 * 2D geometry helpers for the floor-plan space (no dependencies).
 * All coordinates are in floor-plan image pixels unless noted.
 */

import type { Point } from '@/lib/types'

export function dist(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y)
}

export function distSq(a: Point, b: Point): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  return dx * dx + dy * dy
}

/** Distance from point p to segment ab (clamped to the segment). */
export function distToSegment(p: Point, a: Point, b: Point): number {
  const l2 = distSq(a, b)
  if (l2 === 0) return dist(p, a)
  let t = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l2
  t = Math.max(0, Math.min(1, t))
  return Math.hypot(p.x - (a.x + t * (b.x - a.x)), p.y - (a.y + t * (b.y - a.y)))
}

/**
 * Ray / segment intersection test. Returns the intersection point if the
 * segment ab crosses segment cd, else null. Segments are treated as closed
 * so endpoints touching count as crossing (used for wall counting).
 */
export function segmentIntersection(
  a: Point,
  b: Point,
  c: Point,
  d: Point,
): Point | null {
  const r_x = b.x - a.x
  const r_y = b.y - a.y
  const s_x = d.x - c.x
  const s_y = d.y - c.y

  const denom = r_x * s_y - r_y * s_x
  if (denom === 0) return null // parallel or collinear

  const qpx = c.x - a.x
  const qpy = c.y - a.y
  const t = (qpx * s_y - qpy * s_x) / denom
  const u = (qpx * r_y - qpy * r_x) / denom

  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
    return { x: a.x + t * r_x, y: a.y + t * r_y }
  }
  return null
}

/**
 * Four corners of a wall drawn with real thickness (capsule = rectangle with
 * square ends). `halfPx` is half the wall thickness in image pixels.
 */
export function wallRect(c: Point, d: Point, halfPx: number): Point[] {
  const dx = d.x - c.x
  const dy = d.y - c.y
  const len = Math.hypot(dx, dy) || 1
  const ux = (dx / len) * halfPx
  const uy = (dy / len) * halfPx
  const px = -uy
  const py = ux
  return [
    { x: c.x + px, y: c.y + py },
    { x: d.x + px, y: d.y + py },
    { x: d.x - px, y: d.y - py },
    { x: c.x - px, y: c.y - py },
  ]
}

/** Whether segment ab crosses the convex polygon `rect`. */
export function segmentHitsRect(a: Point, b: Point, rect: Point[]): boolean {
  for (let i = 0; i < rect.length; i++) {
    if (segmentIntersection(a, b, rect[i], rect[(i + 1) % rect.length])) {
      return true
    }
  }
  return false
}

/**
 * Ray / wall test honouring the wall's real thickness: the AP→point ray is
 * tested against the wall rectangle instead of a zero-width line, so the
 * shadow matches what is drawn and thin walls are not missed between grid
 * cells. Falls back to the thin line test for zero-thickness walls.
 */
export function segmentHitsThickWall(
  a: Point,
  b: Point,
  c: Point,
  d: Point,
  halfPx: number,
): boolean {
  if (halfPx <= 0.01) return segmentIntersection(a, b, c, d) !== null
  return segmentHitsRect(a, b, wallRect(c, d, halfPx))
}

/** Point-in-polygon test (ray casting). */
export function pointInPolygon(p: Point, polygon: Point[]): boolean {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x
    const yi = polygon[i].y
    const xj = polygon[j].x
    const yj = polygon[j].y
    const intersect =
      yi > p.y !== yj > p.y &&
      p.x < ((xj - xi) * (p.y - yi)) / (yj - yi) + xi
    if (intersect) inside = !inside
  }
  return inside
}

/** Polygon area in px² (shoelace). */
export function polygonArea(vertices: Point[]): number {
  let area = 0
  const n = vertices.length
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    area += vertices[i].x * vertices[j].y
    area -= vertices[j].x * vertices[i].y
  }
  return Math.abs(area) / 2
}

/** Polygon centroid. */
export function polygonCentroid(vertices: Point[]): Point {
  let cx = 0
  let cy = 0
  const n = vertices.length
  for (const v of vertices) {
    cx += v.x
    cy += v.y
  }
  return { x: cx / n, y: cy / n }
}

export interface Line2 {
  a: Point
  b: Point
}

/** Segment bounding-box overlap pre-filter (fast reject). */
export function bboxOverlap(a: Line2, b: Line2): boolean {
  return (
    Math.min(a.a.x, a.b.x) <= Math.max(b.a.x, b.b.x) &&
    Math.min(b.a.x, b.b.x) <= Math.max(a.a.x, a.b.x) &&
    Math.min(a.a.y, a.b.y) <= Math.max(b.a.y, b.b.y) &&
    Math.min(b.a.y, b.b.y) <= Math.max(a.a.y, a.b.y)
  )
}

/** Distance from a point to a polygon boundary (0 when inside). */
export function distanceToPolygon(p: Point, polygon: Point[]): number {
  if (pointInPolygon(p, polygon)) return 0
  let best = Infinity
  for (let i = 0; i < polygon.length; i++) {
    const j = (i + 1) % polygon.length
    best = Math.min(best, distToSegment(p, polygon[i], polygon[j]))
  }
  return best
}
