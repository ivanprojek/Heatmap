/**
 * Heatmap computation bridge.
 *
 * Turns a Project slice into a ComputeRequest and runs it in a Web Worker,
 * falling back to the main thread when Workers are unavailable. Also builds
 * a stable settings hash used by the heatmap cache for invalidation.
 */

import { clampEirp } from '@/engine/ap/profiles'
import { wallAttDb } from '@/engine/walls/materials'
import type { Ap, Band, Floor, HeatmapType, Project, Quality } from '@/lib/types'
import { QUALITY_CELL_SIZE, type HeatmapMeta } from './types'
import {
  computeGrid,
  type ApGridInput,
  type ComputeRequest,
  type ComputeProgress,
} from './compute'

export interface HeatmapRequestOptions {
  floorId: string
  band: Band
  type: HeatmapType
  quality: Quality
  apFilter: string
  includeOtherFloors?: boolean
  customCellSize?: number
}

const MAX_CELLS = 220_000

let customCellSize: number | null = null

export function overrideCellSize(v: number | null): void {
  customCellSize = v
}

export function cellSizeFor(quality: Quality, imageWidth: number, imageHeight: number): number {
  let cell = customCellSize ?? QUALITY_CELL_SIZE[quality]
  const w = Math.ceil(imageWidth / cell)
  const h = Math.ceil(imageHeight / cell)
  if (w * h > MAX_CELLS) {
    cell = Math.max(cell, Math.ceil(Math.sqrt((imageWidth * imageHeight) / MAX_CELLS)))
  }
  return cell
}

function hashSettings(obj: unknown): string {
  let h = 0x811c9dc5
  const str = JSON.stringify(obj)
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = (h * 0x01000193) >>> 0
  }
  return 'h' + h.toString(16)
}

export function buildComputeRequest(
  project: Project,
  opts: HeatmapRequestOptions,
): { req: ComputeRequest; meta: HeatmapMeta } | null {
  const floor = project.floors.find((f) => f.id === opts.floorId)
  if (!floor) return null

  const cellSize = cellSizeFor(opts.quality, floor.imageWidth, floor.imageHeight)
  const width = Math.max(1, Math.ceil(floor.imageWidth / cellSize))
  const height = Math.max(1, Math.ceil(floor.imageHeight / cellSize))

  // APs on this floor (and, optionally, on other floors as reference).
  const aps: ApGridInput[] = []
  for (const ap of project.aps) {
    if (!ap.enabled) continue
    const radio = ap.radios.find((r) => r.band === opts.band && r.enabled)
    if (!radio) continue
    if (opts.apFilter !== 'all' && ap.id !== opts.apFilter) continue
    if (ap.floorId !== opts.floorId && !opts.includeOtherFloors) continue
    const fIdx = project.floors.findIndex((f) => f.id === ap.floorId)
    const apFloor = project.floors.find((f) => f.id === ap.floorId)
    if (!apFloor) continue
    // Enforce the regulatory EIRP ceiling on the tx power actually used.
    const eirp = radio.txPowerDb + radio.antennaGainDbi
    const txPower = eirp > radio.maxEirpDb ? clampEirp(radio.txPowerDb, radio.antennaGainDbi, radio.maxEirpDb) : radio.txPowerDb
    aps.push({
      id: ap.id,
      name: ap.name,
      floorId: ap.floorId,
      floorIndex: fIdx,
      floorMpp: apFloor.metersPerPixel,
      x: ap.x,
      y: ap.y,
      heightM: ap.heightM,
      radio: {
        band: opts.band,
        channel: radio.channel,
        width: radio.channelWidth,
        txPowerDb: txPower,
        gainDbi: radio.antennaGainDbi,
        maxStreams: radio.spatialStreams,
      },
    })
  }

  if (aps.length === 0) return null

  const walls: {
    a: { x: number; y: number }
    b: { x: number; y: number }
    attDb: number
    halfPx?: number
  }[] = []
  for (const wall of project.walls) {
    if (wall.floorId !== opts.floorId) continue
    walls.push({
      a: { x: wall.start.x, y: wall.start.y },
      b: { x: wall.end.x, y: wall.end.y },
      attDb: wallAttDb(wall, opts.band),
      halfPx: Math.max(0.5, wall.thicknessCm / 100 / floor.metersPerPixel / 2),
    })
  }

  const meta: HeatmapMeta = {
    floorId: opts.floorId,
    band: opts.band,
    type: opts.type,
    quality: opts.quality,
    apFilter: opts.apFilter,
    cellSize,
    width,
    height,
    offsetX: 0,
    offsetY: 0,
    settingsHash: '',
    computedAt: 0,
  }

  const req: ComputeRequest = {
    id: '',
    meta,
    floor: {
      id: floor.id,
      floorIndex: project.floors.findIndex((f) => f.id === floor.id),
      metersPerPixel: floor.metersPerPixel,
      imageWidth: floor.imageWidth,
      imageHeight: floor.imageHeight,
    },
    aps,
    walls,
    requirements: {
      minRssi: project.requirements.minRssi,
      minSnr: project.requirements.minSnr,
      rssiAcceptable: project.requirements.rssiAcceptable,
      snrAcceptable: project.requirements.snrAcceptable,
      rssiWeak: project.requirements.rssiWeak,
      targetClientDensity: project.requirements.targetClientDensity,
    },
    options: {
      model: project.settings.model,
      clutterLossDb: project.settings.clutterLossDb,
      clientRxGainDbi: project.settings.clientRxGainDbi,
      throughputEfficiency: project.settings.throughputEfficiency,
      clientHeightM: 1.2,
      floorHeightM: 3.2,
      floorLossDb: 15,
    },
  }

  meta.settingsHash = hashSettings(req)
  req.id = meta.settingsHash
  meta.computedAt = Date.now()

  return { req, meta }
}

/** Utility used by analysis modules to compute per-AP per-band inputs. */
export function apInputForRadio(ap: Ap, floor: Floor, floorIndex: number, band: Band): ApGridInput | null {
  const radio = ap.radios.find((r) => r.band === band && r.enabled)
  if (!radio) return null
  return {
    id: ap.id,
    name: ap.name,
    floorId: ap.floorId,
    floorIndex,
    floorMpp: floor.metersPerPixel,
    x: ap.x,
    y: ap.y,
    heightM: ap.heightM,
    radio: {
      band,
      channel: radio.channel,
      width: radio.channelWidth,
      txPowerDb: radio.txPowerDb,
      gainDbi: radio.antennaGainDbi,
      maxStreams: radio.spatialStreams,
    },
  }
}

// ---------------------------------------------------------------------------
// Worker management
// ---------------------------------------------------------------------------

type PendingJob = {
  resolve: (grid: import('./types').HeatmapGrid) => void
  reject: (err: Error) => void
}

let worker: Worker | null = null
const pending = new Map<string, PendingJob>()

function getWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null
  if (worker) return worker
  try {
    worker = new Worker(new URL('../../workers/heatmap.worker.ts', import.meta.url), {
      type: 'module',
    })
    worker.onmessage = (ev: MessageEvent) => {
      const data = ev.data
      if (!data || !data.id) return
      const job = pending.get(data.id)
      if (!job) return
      if (data.type === 'done') {
        pending.delete(data.id)
        const grid = decodeGridBuffers(data.grid)
        job.resolve(grid)
      } else if (data.type === 'error') {
        pending.delete(data.id)
        job.reject(new Error(data.message))
      }
    }
    worker.onerror = (err) => {
      for (const [, job] of pending) {
        job.reject(new Error(`Heatmap worker error: ${err.message}`))
      }
      pending.clear()
    }
    return worker
  } catch {
    return null
  }
}

function decodeGridBuffers(grid: Record<string, unknown>): import('./types').HeatmapGrid {
  const arrays: Record<string, Float32Array | Int16Array | Int32Array> = {
    rssi: new Float32Array(grid.rssi as ArrayBuffer),
    snr: new Float32Array(grid.snr as ArrayBuffer),
    pathLoss: new Float32Array(grid.pathLoss as ArrayBuffer),
    wallAtt: new Float32Array(grid.wallAtt as ArrayBuffer),
    wallCount: new Int16Array(grid.wallCount as ArrayBuffer),
    distance: new Float32Array(grid.distance as ArrayBuffer),
    dataRate: new Float32Array(grid.dataRate as ArrayBuffer),
    channel: new Int16Array(grid.channel as ArrayBuffer),
    interferenceDbm: new Float32Array(grid.interferenceDbm as ArrayBuffer),
    interferenceOverNoiseDb: new Float32Array(grid.interferenceOverNoiseDb as ArrayBuffer),
    capacity: new Float32Array(grid.capacity as ArrayBuffer),
    bestApIndex: new Int32Array(grid.bestApIndex as ArrayBuffer),
    snrOfBest: new Float32Array(grid.snrOfBest as ArrayBuffer),
  }
  return {
    meta: grid.meta as import('./types').HeatmapMeta,
    ...arrays,
  } as import('./types').HeatmapGrid
}

/**
 * Compute a heatmap. Resolves with the grid; optionally reports progress.
 * Falls back to main-thread computation when no Worker is available.
 */
export function computeHeatmap(
  req: ComputeRequest,
  onProgress?: (p: ComputeProgress) => void,
): Promise<import('./types').HeatmapGrid> {
  const id = req.id || Math.random().toString(36).slice(2)
  req.id = id

  const w = getWorker()
  if (w) {
    return new Promise<import('./types').HeatmapGrid>((resolve, reject) => {
      pending.set(id, { resolve, reject })
      w.onmessage = (ev: MessageEvent) => {
        const data = ev.data
        if (!data || data.id !== id) return
        if (data.type === 'progress') {
          onProgress?.({
            id,
            progress: data.progress,
            rowsDone: data.rowsDone,
            rowsTotal: data.rowsTotal,
          })
        } else if (data.type === 'done') {
          pending.delete(id)
          resolve(decodeGridBuffers(data.grid))
        } else if (data.type === 'error') {
          pending.delete(id)
          reject(new Error(data.message))
        }
      }
      w.onerror = (err) => {
        pending.delete(id)
        reject(new Error(`Heatmap worker error: ${err.message}`))
      }
      w.postMessage({ type: 'compute', id, req })
    })
  }

  // Fallback: compute on the main thread (progressive via onProgress).
  return new Promise((resolve, reject) => {
    try {
      setTimeout(() => {
        const grid = computeGrid(req, onProgress)
        resolve(grid)
      }, 0)
    } catch (err) {
      reject(err instanceof Error ? err : new Error(String(err)))
    }
  })
}
