/**
 * Heatmap grid computation (pure, worker-safe).
 *
 * For every grid cell the engine:
 *   1. computes the 3D distance from each candidate AP to the cell centre,
 *   2. counts which walls the AP→cell ray physically crosses and sums their
 *      per-band attenuation,
 *   3. evaluates the link budget (FSPL + wall + clutter loss),
 *   4. picks the best serving AP and derives SNR / PHY rate / coverage,
 *   5. aggregates co-/adjacent-channel interference from the other APs.
 *
 * Everything here is deterministic and side-effect free so it can run inside
 * a Web Worker or on the main thread with identical results.
 */

import type { Band, ChannelWidth, HeatmapType } from '@/lib/types'
import { channelCenterMhz, channelOverlapFactor, noiseFloorDbm } from '../rf/bands'
import { pathLossDb } from '../rf/pathloss'
import { estimatePhyRateMbps } from '../rf/receiver'
import { segmentHitsRect, wallRect } from '../walls/geometry'
import type { HeatmapGrid, HeatmapMeta } from './types'

export interface WallSegInput {
  a: { x: number; y: number }
  b: { x: number; y: number }
  attDb: number
  /** Half the wall thickness in image pixels (real-world thickness). */
  halfPx?: number
}

export interface ApRadioInput {
  band: Band
  channel: number
  width: ChannelWidth
  txPowerDb: number
  gainDbi: number
  maxStreams: number
}

export interface ApGridInput {
  id: string
  name: string
  floorId: string
  floorIndex: number
  /** metres per pixel of the AP's own floor. */
  floorMpp: number
  x: number
  y: number
  heightM: number
  radio: ApRadioInput
}

export interface FloorGridInput {
  id: string
  floorIndex: number
  metersPerPixel: number
  imageWidth: number
  imageHeight: number
}

export interface DesignGridInput {
  minRssi: number
  minSnr: number
  rssiAcceptable: number
  snrAcceptable: number
  rssiWeak: number
  targetClientDensity: number
}

export interface ComputeOptions {
  model: 'fspl' | 'itu'
  clutterLossDb: number
  clientRxGainDbi: number
  /** Throughput efficiency applied to PHY rates for the capacity view. */
  throughputEfficiency: number
  /** Receiver height above floor, m. */
  clientHeightM: number
  /** Vertical spacing between floors, m. */
  floorHeightM: number
  /** Extra loss added per floor crossed (vertical), dB. */
  floorLossDb: number
}

export interface ComputeRequest {
  id: string
  meta: HeatmapMeta
  floor: FloorGridInput
  /** APs relevant for this floor + band (already filtered/enabled). */
  aps: ApGridInput[]
  walls: WallSegInput[]
  requirements: DesignGridInput
  options: ComputeOptions
}

export interface ComputeProgress {
  id: string
  /** 0..1 */
  progress: number
  rowsDone: number
  rowsTotal: number
}

export interface ComputeResult {
  id: string
  grid: HeatmapGrid
}

const NO_AP = -1

/**
 * Compute the full grid. Calls `onProgress` after every `progressEvery` rows
 * so the caller can drive a progress indicator (progressive rendering).
 */
export function computeGrid(
  req: ComputeRequest,
  onProgress?: (p: ComputeProgress) => void,
): HeatmapGrid {
  const { meta, floor, aps, walls, requirements, options } = req
  const { width, height, band } = meta
  const cell = meta.cellSize
  const ox = meta.offsetX
  const oy = meta.offsetY

  const n = width * height
  const rssi = new Float32Array(n)
  const snr = new Float32Array(n)
  const pathLoss = new Float32Array(n)
  const wallAtt = new Float32Array(n)
  const wallCount = new Int16Array(n)
  const distance = new Float32Array(n)
  const dataRate = new Float32Array(n)
  const channel = new Int16Array(n)
  const interferenceDbm = new Float32Array(n)
  const interferenceOverNoiseDb = new Float32Array(n)
  const capacity = new Float32Array(n)
  const bestApIndex = new Int32Array(n)
  const snrOfBest = new Float32Array(n)

  rssi.fill(NaN)
  snr.fill(NaN)
  pathLoss.fill(NaN)
  wallAtt.fill(NaN)
  wallCount.fill(-1)
  distance.fill(NaN)
  dataRate.fill(NaN)
  channel.fill(0)
  interferenceDbm.fill(NaN)
  interferenceOverNoiseDb.fill(NaN)
  capacity.fill(NaN)
  bestApIndex.fill(NO_AP)
  snrOfBest.fill(NaN)

  if (aps.length === 0) {
    onProgress?.({ id: req.id ?? '', progress: 1, rowsDone: height, rowsTotal: height })
    return { meta, rssi, snr, pathLoss, wallAtt, wallCount, distance, dataRate, channel, interferenceDbm, interferenceOverNoiseDb, capacity, bestApIndex, snrOfBest }
  }

  const noiseFloor = noiseFloorDbm(band, aps[0].radio.width)
  const clientFloorIndex = floor.floorIndex

  // Precompute wall blocking geometry: rectangle of real wall thickness plus
  // its expanded bounding box (cheap spatial index).
  const wallGeom = walls.map((w) => {
    const half = Math.max(0, w.halfPx ?? 0)
    const rect = wallRect(w.a, w.b, half)
    return {
      rect,
      box: {
        minX: Math.min(rect[0].x, rect[1].x, rect[2].x, rect[3].x),
        maxX: Math.max(rect[0].x, rect[1].x, rect[2].x, rect[3].x),
        minY: Math.min(rect[0].y, rect[1].y, rect[2].y, rect[3].y),
        maxY: Math.max(rect[0].y, rect[1].y, rect[2].y, rect[3].y),
      },
      attDb: w.attDb,
    }
  })

  let idx = 0
  for (let row = 0; row < height; row++) {
    const cy = oy + (row + 0.5) * cell
    for (let col = 0; col < width; col++, idx++) {
      const cx = ox + (col + 0.5) * cell

      let bestIdx = NO_AP
      let bestRssi = -Infinity

      // Per-cell accumulation of interference (linear power).
      const interLinear: number[] = new Array(aps.length).fill(0)
      const interChan: number[] = new Array(aps.length).fill(0)

      for (let k = 0; k < aps.length; k++) {
        const ap = aps[k]
        const hdPx = Math.hypot(ap.x - cx, ap.y - cy)
        const hdM = hdPx * ap.floorMpp
        const verticalM =
          Math.abs(ap.floorIndex - clientFloorIndex) * options.floorHeightM +
          Math.abs(ap.heightM - options.clientHeightM)
        const d3 = Math.hypot(hdM, verticalM)

        let wallLoss = 0
        let crosses = 0
        if (ap.floorIndex === clientFloorIndex) {
          const segMinX = Math.min(ap.x, cx)
          const segMaxX = Math.max(ap.x, cx)
          const segMinY = Math.min(ap.y, cy)
          const segMaxY = Math.max(ap.y, cy)
          const a = { x: ap.x, y: ap.y }
          const b = { x: cx, y: cy }
          for (let w = 0; w < walls.length; w++) {
            const g = wallGeom[w]
            if (g.box.maxX < segMinX || g.box.minX > segMaxX) continue
            if (g.box.maxY < segMinY || g.box.minY > segMaxY) continue
            if (segmentHitsRect(a, b, g.rect)) {
              crosses++
              wallLoss += g.attDb
            }
          }
        } else {
          // AP on another floor: vertical loss applies once per floor crossed.
          wallLoss += Math.abs(ap.floorIndex - clientFloorIndex) * options.floorLossDb
        }

        const freq = channelCenterMhz(band, ap.radio.channel)
        const pl = pathLossDb({
          model: options.model,
          dMeters: d3,
          fMhz: freq,
          wallLossDb: wallLoss,
          clutterLossDb: options.clutterLossDb,
        })
        const rssiK =
          ap.radio.txPowerDb + ap.radio.gainDbi + options.clientRxGainDbi - pl
        const snrK = rssiK - noiseFloor

        interChan[k] = ap.radio.channel
        interLinear[k] = Math.pow(10, rssiK / 10)

        if (rssiK > bestRssi) {
          bestRssi = rssiK
          bestIdx = k
          rssi[idx] = rssiK
          snr[idx] = snrK
          pathLoss[idx] = pl
          wallAtt[idx] = wallLoss
          wallCount[idx] = crosses
          distance[idx] = d3
          dataRate[idx] = estimatePhyRateMbps(snrK, {
            band,
            channelWidth: ap.radio.width,
            maxSpatialStreams: ap.radio.maxStreams,
          })
          channel[idx] = ap.radio.channel
          snrOfBest[idx] = snrK
          bestApIndex[idx] = k
        }
      }

      if (bestIdx === NO_AP) continue

      // Aggregate interference from all other same-band APs weighted by
      // channel overlap with the best server.
      let totalInterLin = 0
      for (let k = 0; k < aps.length; k++) {
        if (k === bestIdx) continue
        const overlap = channelOverlapFactor(
          band,
          channel[idx],
          aps[bestIdx].radio.width,
          interChan[k],
          aps[k].radio.width,
        )
        if (overlap > 0) totalInterLin += interLinear[k] * overlap
      }
      let interOv = 0
      let interDbm = NaN
      if (totalInterLin > 0) {
        const noiseLin = Math.pow(10, noiseFloor / 10)
        interOv = Math.max(0, 10 * Math.log10((noiseLin + totalInterLin) / noiseLin))
        interDbm = 10 * Math.log10(totalInterLin)
      }
      interferenceOverNoiseDb[idx] = interOv
      interferenceDbm[idx] = interDbm

      // Capacity: per-client share of the best AP's effective throughput.
      const clients = Math.max(1, Math.round(requirements.targetClientDensity))
      const effRate = dataRate[idx] * options.throughputEfficiency
      capacity[idx] = effRate / clients
    }

    if (onProgress && (row + 1) % 16 === 0) {
      onProgress({
        id: req.id,
        progress: (row + 1) / height,
        rowsDone: row + 1,
        rowsTotal: height,
      })
    }
  }

  if (onProgress) {
    onProgress({ id: req.id, progress: 1, rowsDone: height, rowsTotal: height })
  }

  return {
    meta,
    rssi,
    snr,
    pathLoss,
    wallAtt,
    wallCount,
    distance,
    dataRate,
    channel,
    interferenceDbm,
    interferenceOverNoiseDb,
    capacity,
    bestApIndex,
    snrOfBest,
  }
}

/** Type guard: whether the requested heatmap uses a particular output field. */
export function heatmapUsesField(type: HeatmapType): keyof Omit<HeatmapGrid, 'meta'> | null {
  switch (type) {
    case 'rssi':
      return 'rssi'
    case 'snr':
      return 'snr'
    case 'coverage':
      return 'rssi'
    case 'channel':
      return 'channel'
    case 'interference':
      return 'interferenceOverNoiseDb'
    case 'capacity':
      return 'capacity'
    case 'datarate':
      return 'dataRate'
  }
}
