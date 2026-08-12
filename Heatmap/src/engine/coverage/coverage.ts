/**
 * Coverage analysis over a computed heatmap grid.
 *
 * Consumes a HeatmapGrid (from the worker) plus the project's rooms and
 * produces:
 *   - per-room coverage summaries (RSSI/SNR percentiles, status mix),
 *   - dead zones (contiguous regions below the coverage threshold),
 *   - per-AP statistics (footprint, median RSSI, client share estimate),
 *   - overall floor coverage score.
 *
 * Room polygons live in floor-plan pixel space; the grid uses cell space, so
 * all sampling converts through the grid's cellSize/offset. Sampling
 * intentionally walks cell centres (the same locations the engine evaluated)
 * for consistency with the heatmap rendering.
 */

import type { Band, Floor, Project, Room } from '@/lib/types'
import type {
  HeatmapGrid,
  HeatmapMeta,
} from '@/engine/heatmap/types'
import { classifyCoverage } from '@/engine/heatmap/types'
import { pointInPolygon } from '@/engine/walls/geometry'

export interface RoomCoverageSummary {
  roomId: string
  name: string
  areaM2: number
  sampledCells: number
  coveredCells: number
  marginalCells: number
  weakCells: number
  deadCells: number
  /** Fraction of sampled cells that are covered or marginal (0..1). */
  coverageRatio: number
  /** Worst and best RSSI/SNR across the room (dBm / dB). */
  minRssi: number
  maxRssi: number
  minSnr: number
  maxSnr: number
  medianRssi: number
  medianSnr: number
  /** Estimated capacity: min/median Mbps across sampled cells. */
  minCapacityMbps: number
  medianCapacityMbps: number
}

export interface DeadZone {
  /** Room that contains the centroid of the dead zone, if any. */
  roomId?: string
  roomName?: string
  areaM2: number
  cellCount: number
  minRssi: number
  /** Centroid in floor-plan pixel space. */
  centroid: { x: number; y: number }
}

export interface ApCoverageStat {
  apId: string
  apName: string
  /** Number of grid cells where this AP is the best server. */
  footprintCells: number
  /** Share of all sampled cells (0..1). */
  footprintRatio: number
  /** Median RSSI (dBm) across its footprint. */
  medianRssi: number
  /** Cells where this AP is best server and status is covered/marginal. */
  goodCells: number
  /** Estimated served client share (0..1), proportional to footprint. */
  clientShare: number
}

export interface CoverageReport {
  band: Band
  /** All non-NaN cells regardless of room membership. */
  totalSampledCells: number
  coveredCells: number
  marginalCells: number
  weakCells: number
  deadCells: number
  /** Overall coverage ratio across all sampled cells (0..1). */
  overallRatio: number
  /** Min/median/max RSSI across all sampled cells (dBm). */
  minRssi: number
  medianRssi: number
  maxRssi: number
  minSnr: number
  medianSnr: number
  maxSnr: number
  rooms: RoomCoverageSummary[]
  deadZones: DeadZone[]
  aps: ApCoverageStat[]
}

/** Sample the grid at a pixel position; returns the cell index or -1. */
export function cellIndexAt(meta: HeatmapMeta, x: number, y: number): number {
  const col = Math.floor((x - meta.offsetX) / meta.cellSize)
  const row = Math.floor((y - meta.offsetY) / meta.cellSize)
  if (col < 0 || col >= meta.width || row < 0 || row >= meta.height) return -1
  return row * meta.width + col
}

function medianSorted(vals: number[]): number {
  if (vals.length === 0) return NaN
  const sorted = [...vals].sort((a, b) => a - b)
  const mid = sorted.length >> 1
  if (sorted.length % 2 === 1) return sorted[mid]
  return (sorted[mid - 1] + sorted[mid]) / 2
}

/** Walk all valid (non-NaN RSSI) cell centres of the grid. */
export function* eachValidCell(grid: HeatmapGrid): Generator<{
  idx: number
  x: number
  y: number
  rssi: number
  snr: number
}> {
  const { meta } = grid
  const { width, height, offsetX, offsetY, cellSize } = meta
  let idx = 0
  for (let row = 0; row < height; row++) {
    const y = offsetY + (row + 0.5) * cellSize
    for (let col = 0; col < width; col++, idx++) {
      const rssi = grid.rssi[idx]
      if (Number.isNaN(rssi)) continue
      yield {
        idx,
        x: offsetX + (col + 0.5) * cellSize,
        y,
        rssi,
        snr: grid.snr[idx],
      }
    }
  }
}

/** Full coverage report for one floor/band using an already-computed grid. */
export function analyzeCoverage(
  project: Project,
  grid: HeatmapGrid,
  band: Band,
): CoverageReport {
  const { meta } = grid
  const floor = project.floors.find((f) => f.id === meta.floorId)
  const requirements = project.requirements

  const rssiAll: number[] = []
  const snrAll: number[] = []
  const capAll: number[] = []
  let covered = 0
  let marginal = 0
  let weak = 0
  let dead = 0

  const rooms = floor ? project.rooms.filter((r) => r.floorId === floor.id) : []
  const roomSamples = new Map<string, number[]>()
  for (const room of rooms) {
    roomSamples.set(room.id, [])
  }

  // Per-AP accumulation keyed by the input AP order used by bestApIndex.
  const apByIndex = new Map<number, { id: string; name: string }>()
  buildApIndexMap(project, meta.floorId, band, apByIndex)
  const apFootprint = new Map<number, number[]>() // index -> rssi samples

  for (const cell of eachValidCell(grid)) {
    const status = classifyCoverage(cell.rssi, cell.snr, requirements)
    rssiAll.push(cell.rssi)
    snrAll.push(cell.snr)
    const cap = grid.capacity[cell.idx]
    if (Number.isFinite(cap)) capAll.push(cap)
    switch (status) {
      case 'covered':
        covered++
        break
      case 'marginal':
        marginal++
        break
      case 'weak':
        weak++
        break
      default:
        dead++
    }

    const apIdx = grid.bestApIndex[cell.idx]
    if (apIdx >= 0) {
      const arr = apFootprint.get(apIdx) ?? []
      arr.push(cell.rssi)
      apFootprint.set(apIdx, arr)
    }

    for (const room of rooms) {
      if (pointInPolygon({ x: cell.x, y: cell.y }, room.vertices)) {
        roomSamples.get(room.id)?.push(cell.idx)
      }
    }
  }

  const sampledTotal = rssiAll.length

  // Room summaries.
  const roomSummaries: RoomCoverageSummary[] = rooms.map((room) => {
    const idxs = roomSamples.get(room.id) ?? []
    const rssis = idxs.map((i) => grid.rssi[i]).filter((v) => Number.isFinite(v))
    const snrs = idxs.map((i) => grid.snr[i]).filter((v) => Number.isFinite(v))
    const caps = idxs.map((i) => grid.capacity[i]).filter((v) => Number.isFinite(v))
    let rc = 0
    let rm = 0
    let rw = 0
    let rd = 0
    for (const i of idxs) {
      const s = classifyCoverage(grid.rssi[i], grid.snr[i], requirements)
      if (s === 'covered') rc++
      else if (s === 'marginal') rm++
      else if (s === 'weak') rw++
      else rd++
    }
    const total = Math.max(1, idxs.length)
    return {
      roomId: room.id,
      name: room.name,
      areaM2: roomAreaM2(room, floor),
      sampledCells: idxs.length,
      coveredCells: rc,
      marginalCells: rm,
      weakCells: rw,
      deadCells: rd,
      coverageRatio: (rc + rm) / total,
      minRssi: rssis.length ? Math.min(...rssis) : NaN,
      maxRssi: rssis.length ? Math.max(...rssis) : NaN,
      minSnr: snrs.length ? Math.min(...snrs) : NaN,
      maxSnr: snrs.length ? Math.max(...snrs) : NaN,
      medianRssi: medianSorted(rssis),
      medianSnr: medianSorted(snrs),
      minCapacityMbps: caps.length ? Math.min(...caps) : NaN,
      medianCapacityMbps: medianSorted(caps),
    }
  })

  const deadZones = clusterDeadZones(grid, requirements, rooms)

  // Per-AP stats.
  const aps: ApCoverageStat[] = []
  for (const [idx, rssis] of apFootprint) {
    const info = apByIndex.get(idx)
    if (!info) continue
    aps.push({
      apId: info.id,
      apName: info.name,
      footprintCells: rssis.length,
      footprintRatio: sampledTotal === 0 ? 0 : rssis.length / sampledTotal,
      medianRssi: medianSorted(rssis),
      goodCells: countGoodCells(grid, idx, requirements),
      clientShare:
        sampledTotal === 0 ? 0 : rssis.length / Math.max(1, sampledTotal),
    })
  }
  aps.sort((a, b) => b.footprintCells - a.footprintCells)

  return {
    band,
    totalSampledCells: sampledTotal,
    coveredCells: covered,
    marginalCells: marginal,
    weakCells: weak,
    deadCells: dead,
    overallRatio: sampledTotal === 0 ? 0 : (covered + marginal) / sampledTotal,
    minRssi: rssiAll.length ? Math.min(...rssiAll) : NaN,
    medianRssi: medianSorted(rssiAll),
    maxRssi: rssiAll.length ? Math.max(...rssiAll) : NaN,
    minSnr: snrAll.length ? Math.min(...snrAll) : NaN,
    medianSnr: medianSorted(snrAll),
    maxSnr: snrAll.length ? Math.max(...snrAll) : NaN,
    rooms: roomSummaries,
    deadZones,
    aps,
  }
}

/** Rebuild the AP index -> {id,name} map in the same order buildComputeRequest uses. */
function buildApIndexMap(
  project: Project,
  floorId: string,
  band: Band,
  out: Map<number, { id: string; name: string }>,
): void {
  let k = 0
  for (const ap of project.aps) {
    if (!ap.enabled) continue
    if (ap.floorId !== floorId) continue
    const radio = ap.radios.find((r) => r.band === band && r.enabled)
    if (!radio) continue
    out.set(k, { id: ap.id, name: ap.name })
    k++
  }
}

function countGoodCells(
  grid: HeatmapGrid,
  apIdx: number,
  requirements: Project['requirements'],
): number {
  let n = 0
  for (let i = 0; i < grid.bestApIndex.length; i++) {
    if (grid.bestApIndex[i] !== apIdx) continue
    const s = classifyCoverage(grid.rssi[i], grid.snr[i], requirements)
    if (s === 'covered' || s === 'marginal') n++
  }
  return n
}

function roomAreaM2(room: Room, floor: Floor | undefined): number {
  if (!floor) return 0
  let area = 0
  const n = room.vertices.length
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    area += room.vertices[i].x * room.vertices[j].y
    area -= room.vertices[j].x * room.vertices[i].y
  }
  const px2 = Math.abs(area) / 2
  return px2 * floor.metersPerPixel ** 2
}

function clusterDeadZones(
  grid: HeatmapGrid,
  requirements: Project['requirements'],
  rooms: Room[],
): DeadZone[] {
  const { meta } = grid
  const { width, height, cellSize } = meta
  const isDead = new Uint8Array(width * height)
  for (let i = 0; i < isDead.length; i++) {
    const rssi = grid.rssi[i]
    if (Number.isNaN(rssi)) continue
    const status = classifyCoverage(rssi, grid.snr[i], requirements)
    if (status === 'dead') isDead[i] = 1
  }

  const zones: DeadZone[] = []
  const visited = new Uint8Array(width * height)
  for (let i = 0; i < isDead.length; i++) {
    if (!isDead[i] || visited[i]) continue
    const stack = [i]
    visited[i] = 1
    let cellCount = 0
    let sumX = 0
    let sumY = 0
    let minRssi = 0
    while (stack.length) {
      const cur = stack.pop() as number
      const col = cur % width
      const row = Math.floor(cur / width)
      cellCount++
      const rssi = grid.rssi[cur]
      if (Number.isFinite(rssi)) minRssi = Math.min(minRssi, rssi)
      sumX += meta.offsetX + (col + 0.5) * cellSize
      sumY += meta.offsetY + (row + 0.5) * cellSize
      const neighbors = [
        col > 0 ? cur - 1 : -1,
        col < width - 1 ? cur + 1 : -1,
        row > 0 ? cur - width : -1,
        row < height - 1 ? cur + width : -1,
      ]
      for (const n of neighbors) {
        if (n >= 0 && isDead[n] && !visited[n]) {
          visited[n] = 1
          stack.push(n)
        }
      }
    }
    if (cellCount < 4) continue // ignore single-cell noise
    const cx = sumX / cellCount
    const cy = sumY / cellCount
    const room = rooms.find((r) => pointInPolygon({ x: cx, y: cy }, r.vertices))
    zones.push({
      roomId: room?.id,
      roomName: room?.name,
      areaM2: cellCount * cellSize * cellSize,
      cellCount,
      minRssi,
      centroid: { x: cx, y: cy },
    })
  }

  zones.sort((a, b) => b.cellCount - a.cellCount)
  return zones
}
