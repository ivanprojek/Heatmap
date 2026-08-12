/**
 * Heatmap grid types and shared constants.
 *
 * A heatmap is a uniform grid over the floor-plan image bounds. Each cell
 * stores the best-serving-AP metrics plus per-cell interference. Values are
 * stored in typed arrays for compact transfer to/from the Web Worker.
 */

import type { Band, HeatmapType, Quality } from '@/lib/types'

export const INVALID = NaN

export interface HeatmapMeta {
  floorId: string
  band: Band
  type: HeatmapType
  quality: Quality
  /** 'all' or a single AP id. */
  apFilter: string
  /** Image-pixel size of one grid cell. */
  cellSize: number
  /** Grid dimensions in cells. */
  width: number
  height: number
  /** Image-pixel offset of grid origin (usually 0,0). */
  offsetX: number
  offsetY: number
  /** Hash of all inputs that affect the result (for cache invalidation). */
  settingsHash: string
  /** ms epoch of computation. */
  computedAt: number
}

/** Serialisable grid result sent from the worker (buffers are ArrayBuffers). */
export interface HeatmapGrid {
  meta: HeatmapMeta
  /** dBm, best serving AP (NaN where no coverage). */
  rssi: Float32Array
  /** dB. */
  snr: Float32Array
  /** dB. */
  pathLoss: Float32Array
  /** dB (sum of crossed-wall attenuation). */
  wallAtt: Float32Array
  /** count of crossed walls. */
  wallCount: Int16Array
  /** metres (3D distance AP->receiver). */
  distance: Float32Array
  /** Mbps PHY rate estimate. */
  dataRate: Float32Array
  /** channel number of best serving AP. */
  channel: Int16Array
  /** interference received power, dBm, from all other same-band APs. */
  interferenceDbm: Float32Array
  /** interference above noise floor, dB (>=0). */
  interferenceOverNoiseDb: Float32Array
  /** estimated usable capacity, Mbps. */
  capacity: Float32Array
  /** index into the input AP list of the best server (-1 = none). */
  bestApIndex: Int32Array
  /** estimated SNR of the best server at this cell. */
  snrOfBest: Float32Array
}

export type CoverageStatus = 'covered' | 'marginal' | 'weak' | 'dead'

export interface CoverageParams {
  minRssi: number
  minSnr: number
  rssiAcceptable: number
  snrAcceptable: number
  rssiWeak: number
  /** RSSI-only classification (vendor standards); false keeps the RSSI+SNR rule. */
  rssiOnly?: boolean
}

/** Classify a cell against design requirements. */
export function classifyCoverage(
  rssi: number,
  snr: number,
  p: CoverageParams,
): CoverageStatus {
  if (Number.isNaN(rssi) || Number.isNaN(snr)) return 'dead'
  if (rssi >= p.minRssi && (p.rssiOnly || snr >= p.minSnr)) return 'covered'
  if (rssi >= p.rssiAcceptable && (p.rssiOnly || snr >= p.snrAcceptable)) return 'marginal'
  if (rssi >= p.rssiWeak) return 'weak'
  return 'dead'
}

export const QUALITY_CELL_SIZE: Record<Quality, number> = {
  low: 32,
  medium: 16,
  high: 8,
}
