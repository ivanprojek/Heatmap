/**
 * Colour scales for heatmap rendering and UI swatches.
 * All scales return [r, g, b] tuples (0..255) for direct use in ImageData.
 */

import type { HeatmapType } from '@/lib/types'

export type Rgb = [number, number, number]
export type Stop = { at: number; color: Rgb }

export function scaleRgb(t: number, stops: Stop[]): Rgb {
  if (stops.length === 0) return [0, 0, 0]
  if (t <= stops[0].at) return stops[0].color
  const last = stops[stops.length - 1]
  if (t >= last.at) return last.color
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i]
    const b = stops[i + 1]
    if (t >= a.at && t <= b.at) {
      const k = b.at === a.at ? 0 : (t - a.at) / (b.at - a.at)
      return [
        Math.round(a.color[0] + (b.color[0] - a.color[0]) * k),
        Math.round(a.color[1] + (b.color[1] - a.color[1]) * k),
        Math.round(a.color[2] + (b.color[2] - a.color[2]) * k),
      ]
    }
  }
  return last.color
}

export const RSSI_SCALE: Stop[] = [
  { at: -100, color: [20, 20, 90] },
  { at: -95, color: [30, 60, 140] },
  { at: -90, color: [50, 110, 180] },
  { at: -85, color: [80, 160, 200] },
  { at: -80, color: [140, 200, 210] },
  { at: -75, color: [180, 220, 180] },
  { at: -70, color: [210, 230, 140] },
  { at: -65, color: [245, 220, 110] },
  { at: -60, color: [250, 190, 80] },
  { at: -55, color: [250, 140, 50] },
  { at: -50, color: [240, 90, 30] },
  { at: -45, color: [220, 40, 20] },
  { at: -35, color: [150, 10, 10] },
]

export const SNR_SCALE: Stop[] = [
  { at: 0, color: [40, 30, 90] },
  { at: 10, color: [60, 90, 160] },
  { at: 15, color: [100, 160, 190] },
  { at: 20, color: [170, 210, 170] },
  { at: 25, color: [230, 220, 130] },
  { at: 30, color: [250, 180, 70] },
  { at: 35, color: [250, 120, 40] },
  { at: 40, color: [210, 40, 20] },
]

export const COVERAGE_STOPS: Stop[] = [
  { at: 0, color: [220, 40, 40] },
  { at: 0.34, color: [255, 170, 40] },
  { at: 0.67, color: [255, 235, 90] },
  { at: 1, color: [60, 180, 90] },
]

export type CoverageColor = 'covered' | 'marginal' | 'weak' | 'dead'

export const COVERAGE_COLOR: Record<CoverageColor, Rgb> = {
  covered: [60, 180, 90],
  marginal: [255, 235, 90],
  weak: [255, 170, 40],
  dead: [220, 40, 40],
}

export const INTERFERENCE_SCALE: Stop[] = [
  { at: 0, color: [40, 140, 80] },
  { at: 6, color: [160, 210, 90] },
  { at: 12, color: [250, 220, 90] },
  { at: 18, color: [250, 160, 60] },
  { at: 24, color: [240, 90, 40] },
  { at: 30, color: [200, 20, 20] },
]

export const CAPACITY_SCALE: Stop[] = [
  { at: 0, color: [60, 40, 90] },
  { at: 50, color: [80, 110, 170] },
  { at: 200, color: [140, 190, 200] },
  { at: 500, color: [230, 220, 120] },
  { at: 800, color: [250, 160, 60] },
  { at: 1000, color: [210, 60, 30] },
]

export const DATARATE_SCALE: Stop[] = [
  { at: 0, color: [50, 40, 80] },
  { at: 100, color: [80, 120, 180] },
  { at: 300, color: [140, 190, 200] },
  { at: 600, color: [230, 220, 120] },
  { at: 900, color: [250, 160, 60] },
  { at: 1200, color: [210, 60, 30] },
]

const CHANNEL_PALETTE: Rgb[] = [
  [60, 120, 220],
  [230, 100, 60],
  [70, 180, 110],
  [200, 130, 220],
  [250, 200, 60],
  [60, 180, 200],
  [220, 90, 160],
  [150, 170, 80],
  [130, 100, 220],
  [250, 150, 90],
]

export function channelColor(channel: number): Rgb {
  return CHANNEL_PALETTE[Math.abs(channel) % CHANNEL_PALETTE.length]
}

export function scaleForHeatmapType(type: HeatmapType): Stop[] {
  switch (type) {
    case 'rssi':
      return RSSI_SCALE
    case 'snr':
      return SNR_SCALE
    case 'coverage':
      return COVERAGE_STOPS
    case 'interference':
      return INTERFERENCE_SCALE
    case 'capacity':
      return CAPACITY_SCALE
    case 'datarate':
      return DATARATE_SCALE
    case 'channel':
      return RSSI_SCALE
  }
}
