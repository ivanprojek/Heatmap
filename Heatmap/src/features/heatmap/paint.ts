/**
 * paintGridInto — fills an ImageData buffer with the heatmap colours.
 *
 * The caller is responsible for sizing the buffer to `grid.meta.width ×
 * grid.meta.height` and for compositing it (opacity / scaling) onto the canvas.
 */

import type { Project } from '@/lib/types'
import type { HeatmapGrid } from '@/engine/heatmap/types'
import { classifyCoverage } from '@/engine/heatmap/types'
import {
  CAPACITY_SCALE,
  COVERAGE_COLOR,
  DATARATE_SCALE,
  INTERFERENCE_SCALE,
  RSSI_SCALE,
  SNR_SCALE,
  channelColor,
  scaleRgb,
} from '@/lib/colors'

export interface PaintOptions {
  /** AP ids whose cells should be left transparent (e.g. APs hidden from the map). */
  hiddenApIds?: string[]
}

export function paintGridInto(
  img: ImageData,
  grid: HeatmapGrid,
  project: Project,
  options?: PaintOptions,
): void {
  const { meta } = grid
  const n = meta.width * meta.height
  const data = img.data
  const hidden = new Set(options?.hiddenApIds ?? [])

  for (let i = 0; i < n; i++) {
    const o = i * 4
    data[o + 3] = 0

    const apIdx = grid.bestApIndex[i]
    if (apIdx >= 0 && hidden.has(String(apIdx))) continue

    let r = 0
    let g = 0
    let b = 0

    switch (meta.type) {
      case 'rssi': {
        const v = grid.rssi[i]
        if (!Number.isFinite(v)) continue
        ;[r, g, b] = scaleRgb(v, RSSI_SCALE)
        break
      }
      case 'snr': {
        const v = grid.snr[i]
        if (!Number.isFinite(v)) continue
        ;[r, g, b] = scaleRgb(v, SNR_SCALE)
        break
      }
      case 'coverage': {
        const status = classifyCoverage(grid.rssi[i], grid.snr[i], project.requirements)
        ;[r, g, b] = COVERAGE_COLOR[status]
        break
      }
      case 'channel': {
        const c = grid.channel[i]
        if (!Number.isFinite(c) || c <= 0) continue
        ;[r, g, b] = channelColor(c)
        break
      }
      case 'interference': {
        const v = grid.interferenceDbm[i]
        if (!Number.isFinite(v)) continue
        ;[r, g, b] = scaleRgb(v, INTERFERENCE_SCALE)
        break
      }
      case 'capacity': {
        const v = grid.capacity[i]
        if (!Number.isFinite(v)) continue
        ;[r, g, b] = scaleRgb(v, CAPACITY_SCALE)
        break
      }
      case 'datarate': {
        const v = grid.dataRate[i]
        if (!Number.isFinite(v)) continue
        ;[r, g, b] = scaleRgb(v, DATARATE_SCALE)
        break
      }
    }

    data[o] = r
    data[o + 1] = g
    data[o + 2] = b
    data[o + 3] = 255
  }
}
