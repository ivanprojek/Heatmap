/**
 * Single-point link analysis — the "click any point on the heatmap" feature.
 *
 * This is the same model as the grid computation but for one exact location,
 * exposing the full, traceable budget:
 *
 *   RSSI = TxPower + TxGain + RxGain - FSPL - Σ wall attenuation - clutter
 */

import type { Band, Project } from '@/lib/types'
import { channelCenterMhz, noiseFloorDbm } from '@/engine/rf/bands'
import { pathLossDb } from '@/engine/rf/pathloss'
import { estimatePhyRateMbps, rssiDbm, snrDb } from '@/engine/rf/receiver'
import { segmentHitsThickWall } from '@/engine/walls/geometry'
import { wallAttDb } from '@/engine/walls/materials'
import { classifyCoverage, type CoverageStatus } from '@/engine/heatmap/types'

export interface ApPointBudget {
  apId: string
  apName: string
  distanceM: number
  freqMhz: number
  pathLossDb: number
  wallsCrossed: number
  wallLossDb: number
  txPowerDb: number
  antennaGainDbi: number
  rxGainDbi: number
  clutterLossDb: number
  rssi: number
  snr: number
  dataRateMbps: number
  channel: number
  channelWidth: number
}

export interface PointAnalysisResult {
  x: number
  y: number
  band: Band
  best: ApPointBudget
  alternatives: ApPointBudget[]
  coverageStatus: CoverageStatus
  noiseFloor: number
}

export function analyzePoint(
  project: Project,
  floorId: string,
  band: Band,
  x: number,
  y: number,
  apFilter = 'all',
): PointAnalysisResult | null {
  const floor = project.floors.find((f) => f.id === floorId)
  if (!floor) return null

  const budgets: ApPointBudget[] = []

  for (const ap of project.aps) {
    if (!ap.enabled || ap.floorId !== floorId) continue
    if (apFilter !== 'all' && ap.id !== apFilter) continue
    const radio = ap.radios.find((r) => r.band === band && r.enabled)
    if (!radio) continue

    const hdPx = Math.hypot(ap.x - x, ap.y - y)
    const hdM = hdPx * floor.metersPerPixel
    const verticalM = Math.abs(ap.heightM - 1.2)
    const d3 = Math.hypot(hdM, verticalM)

    let wallLoss = 0
    let crosses = 0
    const a = { x: ap.x, y: ap.y }
    const b = { x, y }
    for (const wall of project.walls) {
      if (wall.floorId !== floorId) continue
      const halfPx = wall.thicknessCm / 100 / floor.metersPerPixel / 2
      if (segmentHitsThickWall(a, b, wall.start, wall.end, halfPx)) {
        crosses++
        wallLoss += wallAttDb(wall, band)
      }
    }

    const freq = channelCenterMhz(band, radio.channel)
    const pl = pathLossDb({
      model: project.settings.model,
      dMeters: d3,
      fMhz: freq,
      wallLossDb: wallLoss,
      clutterLossDb: project.settings.clutterLossDb,
    })
    const rssi = rssiDbm({
      txPowerDb: radio.txPowerDb,
      txGainDbi: radio.antennaGainDbi,
      rxGainDbi: project.settings.clientRxGainDbi,
      pathLossDb: pl,
    })
    const snr = snrDb(rssi, band, radio.channelWidth)

    budgets.push({
      apId: ap.id,
      apName: ap.name,
      distanceM: d3,
      freqMhz: freq,
      pathLossDb: pl,
      wallsCrossed: crosses,
      wallLossDb: wallLoss,
      txPowerDb: radio.txPowerDb,
      antennaGainDbi: radio.antennaGainDbi,
      rxGainDbi: project.settings.clientRxGainDbi,
      clutterLossDb: project.settings.clutterLossDb,
      rssi,
      snr,
      dataRateMbps: estimatePhyRateMbps(snr, {
        band,
        channelWidth: radio.channelWidth,
        maxSpatialStreams: radio.spatialStreams,
      }),
      channel: radio.channel,
      channelWidth: radio.channelWidth,
    })
  }

  if (budgets.length === 0) return null
  budgets.sort((a, b) => b.rssi - a.rssi)
  const best = budgets[0]
  const status = classifyCoverage(best.rssi, best.snr, {
    minRssi: project.requirements.minRssi,
    minSnr: project.requirements.minSnr,
    rssiAcceptable: project.requirements.rssiAcceptable,
    snrAcceptable: project.requirements.snrAcceptable,
    rssiWeak: project.requirements.rssiWeak,
    rssiOnly: project.requirements.rssiOnly,
  })
  return {
    x,
    y,
    band,
    best,
    alternatives: budgets.slice(1),
    coverageStatus: status,
    noiseFloor: noiseFloorDbm(band, best.channelWidth as never),
  }
}
