/**
 * AP placement heuristic.
 *
 * Suggests candidate AP positions for a floor that has no (or too few) APs,
 * based on the room layout and the design requirements:
 *
 *   1. If the floor has rooms, seed candidates at room centroids, then push
 *      them slightly towards the room centre of mass so they stay inside.
 *   2. If there are no rooms, use a grid of evenly spaced candidates.
 *   3. Merge candidates that are closer than `minSpacingM` (recommended
 *      inter-AP spacing from the design requirements).
 *
 * The output is a list of suggested positions with the recommended radio
 * defaults; the user reviews and confirms them before APs are created. This
 * is intentionally simple and transparent — no black-box optimisation.
 */

import type { Band, Project } from '@/lib/types'
import { polygonArea, polygonCentroid, pointInPolygon } from '@/engine/walls/geometry'
import { uid } from '@/lib/ids'
import { getProfile } from '@/engine/ap/profiles'

export interface PlacementSuggestion {
  id: string
  x: number
  y: number
  /** Area this AP is expected to serve, in m². */
  servingAreaM2: number
  /** Suggested mounting height, m. */
  heightM: number
  band: Band
  /** Suggested channel for this band (single digit for 2.4, channel no for 5). */
  channel: number
  /** Reason / source used to derive the candidate. */
  reason: 'room-centroid' | 'grid'
}

export interface PlacementOptions {
  /** Bands to plan radios for. */
  bands: Band[]
  /** Minimum spacing between candidate APs, in metres. */
  minSpacingM: number
  /** Suggested mounting height for the AP, in metres. */
  heightM: number
  /** If true, also suggest APs for the empty-space grid. */
  includeOpenAreas: boolean
}

const DEFAULT_OPTIONS: PlacementOptions = {
  bands: ['2.4', '5'],
  minSpacingM: 12,
  heightM: 3,
  includeOpenAreas: true,
}

/** Suggest candidate AP positions for a floor. */
export function suggestApPlacement(
  project: Project,
  floorId: string,
  options?: Partial<PlacementOptions>,
): PlacementSuggestion[] {
  const opts = { ...DEFAULT_OPTIONS, ...options }
  const floor = project.floors.find((f) => f.id === floorId)
  if (!floor) return []

  const rooms = project.rooms.filter((r) => r.floorId === floorId)
  const suggestions: { x: number; y: number; servingAreaM2: number; reason: 'room-centroid' | 'grid' }[] = []

  if (rooms.length > 0) {
    for (const room of rooms) {
      if (room.vertices.length < 3) continue
      const c = polygonCentroid(room.vertices)
      const areaM2 = polygonArea(room.vertices) * floor.metersPerPixel ** 2
      // If the centroid lands outside (concave room), nudge toward the
      // nearest vertex of the polygon.
      let x = c.x
      let y = c.y
      if (!pointInPolygon({ x, y }, room.vertices)) {
        let bestD = Infinity
        for (const v of room.vertices) {
          const d = Math.hypot(v.x - c.x, v.y - c.y)
          if (d < bestD) {
            bestD = d
            x = v.x
            y = v.y
          }
        }
      }
      suggestions.push({ x, y, servingAreaM2: areaM2, reason: 'room-centroid' })
    }
  } else if (opts.includeOpenAreas) {
    // No rooms: uniform grid across the floor image.
    const spacingPx = opts.minSpacingM / floor.metersPerPixel
    const cols = Math.max(1, Math.ceil(floor.imageWidth / spacingPx))
    const rows = Math.max(1, Math.ceil(floor.imageHeight / spacingPx))
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const x = (i + 0.5) * spacingPx
        const y = (j + 0.5) * spacingPx
        suggestions.push({
          x,
          y,
          servingAreaM2: spacingPx * spacingPx * floor.metersPerPixel ** 2,
          reason: 'grid',
        })
      }
    }
  }

  // Merge grid suggestions that are closer than minSpacingM. Room-centroid
  // suggestions are intentional (one AP per room) and are kept as-is.
  const merged: typeof suggestions = []
  const minSpacingPx = opts.minSpacingM / floor.metersPerPixel
  for (const s of suggestions) {
    if (s.reason === 'room-centroid') {
      merged.push(s)
      continue
    }
    const dup = merged.find(
      (m) => m.reason !== 'room-centroid' && Math.hypot(m.x - s.x, m.y - s.y) < minSpacingPx,
    )
    if (!dup) merged.push(s)
  }

  const profile = getProfile('aruba-ap-25')
  const out: PlacementSuggestion[] = merged.map((s) => {
    const band = opts.bands.length > 0 ? opts.bands[0] : '2.4'
    const cap = profile.radioCaps[band]!
    return {
      id: uid('sugg'),
      x: s.x,
      y: s.y,
      servingAreaM2: s.servingAreaM2,
      heightM: opts.heightM,
      band,
      channel: cap?.defaultChannel ?? 1,
      reason: s.reason,
    }
  })

  return out
}

/** Human-readable description of why a suggestion was made. */
export function placementReasonText(reason: PlacementSuggestion['reason'], name: string): string {
  return reason === 'room-centroid'
    ? `Centroid of ${name}`
    : 'Grid spacing for open area'
}
