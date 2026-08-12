/**
 * Channel / interference / roaming analysis.
 *
 * Works at the graph level (AP-to-AP), using the same RF model as the grid
 * engine so the numbers agree with the heatmap:
 *
 *   - AP-to-AP co-channel / adjacent-channel interference matrix (weighted
 *     by channel overlap),
 *   - a greedy channel assignment for a band (only over 2.4 GHz channels,
 *     which is where adjacent-channel overlap is a real problem),
 *   - roaming overlap between neighbouring APs (are there areas served by
 *     both APs at an acceptable RSSI?).
 *
 * These helpers are pure and deterministic so they can be tested and reused
 * by the UI analysis panel.
 */

import type { Band, ChannelWidth, Project } from '@/lib/types'
import { channelCenterMhz, channelOverlapFactor } from '@/engine/rf/bands'
import { pathLossDb } from '@/engine/rf/pathloss'
import { segmentHitsThickWall } from '@/engine/walls/geometry'
import { wallAttDb } from '@/engine/walls/materials'
import type { ApGridInput, ComputeOptions } from '@/engine/heatmap/compute'
import { CHANNELS_24 } from '@/engine/rf/bands'

export interface ApLink {
  fromId: string
  toId: string
  /** RSSI (dBm) of the from→to link at the mid-point between the two APs. */
  rssiAtMidpoint: number
  /** Distance between the APs, in metres. */
  distanceM: number
  /** Number of walls crossed along the straight line. */
  wallsCrossed: number
  /** Interference power (dBm) contributed by `from` onto `to`'s channel. */
  interferenceDbm: number
  /** Overlap-weighted interference, 0..1 scale (1 = co-channel). */
  overlap: number
}

export interface ApChannelPlan {
  band: Band
  /** Proposed channel per AP id. */
  channels: Record<string, number>
  /** Co-channel interference summary per AP (dB above noise). */
  coChannelDb: Record<string, number>
  /** Estimated total interference per AP (dB above noise). */
  totalInterferenceDb: Record<string, number>
  /** True if the assignment is feasible with the design max co-channel. */
  feasible: boolean
}

export interface RoamingZone {
  apA: string
  apB: string
  /** Fraction (0..1) of the line between the APs that has good signal from both. */
  overlap: number
}

export interface ChannelAnalysisResult {
  band: Band
  links: ApLink[]
  /** Current, unmodified channel plan. */
  current: ApChannelPlan
  /** Suggested improved plan (only if different from current). */
  suggested: ApChannelPlan | null
  roaming: RoamingZone[]
}

const CLIENT_HEIGHT_M = 1.2

function apInputsForBand(
  project: Project,
  band: Band,
  floorId: string,
  includeOtherFloors = false,
): ApGridInput[] {
  const out: ApGridInput[] = []
  for (const ap of project.aps) {
    if (!ap.enabled) continue
    if (ap.floorId !== floorId && !includeOtherFloors) continue
    const radio = ap.radios.find((r) => r.band === band && r.enabled)
    if (!radio) continue
    const floor = project.floors.find((f) => f.id === ap.floorId)
    if (!floor) continue
    out.push({
      id: ap.id,
      name: ap.name,
      floorId: ap.floorId,
      floorIndex: project.floors.findIndex((f) => f.id === ap.floorId),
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
    })
  }
  return out
}

function computeOptions(project: Project): ComputeOptions {
  return {
    model: project.settings.model,
    clutterLossDb: project.settings.clutterLossDb,
    clientRxGainDbi: project.settings.clientRxGainDbi,
    throughputEfficiency: project.settings.throughputEfficiency,
    clientHeightM: CLIENT_HEIGHT_M,
    floorHeightM: 3.2,
    floorLossDb: 15,
  }
}

function linkBudget(
  ap: ApGridInput,
  other: ApGridInput,
  project: Project,
  opts: ComputeOptions,
): { distanceM: number; rssi: number; walls: number } {
  const dM = Math.hypot(
    (ap.x - other.x) * ap.floorMpp,
    (ap.y - other.y) * ap.floorMpp,
  )
  const vM = Math.abs(ap.heightM - other.heightM)
  const d3 = Math.hypot(dM, vM)

  let wallLoss = 0
  let walls = 0
  if (ap.floorId === other.floorId) {
    const a = { x: ap.x, y: ap.y }
    const b = { x: other.x, y: other.y }
    for (const wall of project.walls) {
      if (wall.floorId !== ap.floorId) continue
      const halfPx = wall.thicknessCm / 100 / ap.floorMpp / 2
      if (segmentHitsThickWall(a, b, wall.start, wall.end, halfPx)) {
        walls++
        wallLoss += wallAttDb(wall, ap.radio.band)
      }
    }
  }

  const freq = channelCenterMhz(ap.radio.band, ap.radio.channel)
  const pl = pathLossDb({
    model: opts.model,
    dMeters: d3,
    fMhz: freq,
    wallLossDb: wallLoss,
    clutterLossDb: opts.clutterLossDb,
  })
  const rssi =
    ap.radio.txPowerDb +
    ap.radio.gainDbi +
    opts.clientRxGainDbi -
    pl
  return { distanceM: d3, rssi, walls }
}

export function analyzeChannels(
  project: Project,
  band: Band,
  floorId: string,
): ChannelAnalysisResult {
  const aps = apInputsForBand(project, band, floorId)
  const opts = computeOptions(project)

  const links: ApLink[] = []
  for (let i = 0; i < aps.length; i++) {
    for (let j = i + 1; j < aps.length; j++) {
      const a = aps[i]
      const b = aps[j]
      const l1 = linkBudget(a, b, project, opts)
      const l2 = linkBudget(b, a, project, opts)
      const rssi = (l1.rssi + l2.rssi) / 2
      const overlap = channelOverlapFactor(
        band,
        a.radio.channel,
        a.radio.width as ChannelWidth,
        b.radio.channel,
        b.radio.width as ChannelWidth,
      )
      links.push({
        fromId: a.id,
        toId: b.id,
        rssiAtMidpoint: rssi,
        distanceM: (l1.distanceM + l2.distanceM) / 2,
        wallsCrossed: l1.walls + l2.walls,
        interferenceDbm: rssi,
        overlap,
      })
    }
  }

  const current = buildPlan(project, band, floorId, aps, links, false)
  const suggested = buildPlan(project, band, floorId, aps, links, true)

  const roaming = computeRoamingZones(project, band, floorId)

  return {
    band,
    links,
    current,
    suggested: suggested && differsFrom(current, suggested) ? suggested : null,
    roaming,
  }
}

/** Compute per-AP aggregate interference for a given channel assignment. */
function planInterference(
  links: ApLink[],
  channels: Record<string, number>,
  band: Band,
  widthByAp: Record<string, ChannelWidth>,
): Record<string, number> {
  const agg: Record<string, number> = {}
  for (const link of links) {
    const a = link.fromId
    const b = link.toId
    const overlap = channelOverlapFactor(
      band,
      channels[a],
      widthByAp[a],
      channels[b],
      widthByAp[b],
    )
    if (overlap <= 0) continue
    const linA = Math.pow(10, link.interferenceDbm / 10)
    const linB = Math.pow(10, link.interferenceDbm / 10)
    agg[a] = (agg[a] ?? 0) + linA * overlap
    agg[b] = (agg[b] ?? 0) + linB * overlap
  }
  const out: Record<string, number> = {}
  for (const [apId, lin] of Object.entries(agg)) {
    out[apId] = lin > 0 ? 10 * Math.log10(lin) : -Infinity
  }
  return out
}

function differsFrom(a: ApChannelPlan, b: ApChannelPlan): boolean {
  for (const key of Object.keys(a.channels)) {
    if (a.channels[key] !== b.channels[key]) return true
  }
  return false
}

function buildPlan(
  project: Project,
  band: Band,
  floorId: string,
  aps: ApGridInput[],
  links: ApLink[],
  optimize: boolean,
): ApChannelPlan {
  const channels: Record<string, number> = {}
  const widthByAp: Record<string, ChannelWidth> = {}
  for (const ap of aps) {
    channels[ap.id] = ap.radio.channel
    widthByAp[ap.id] = ap.radio.width
  }

  if (optimize && band === '2.4') {
    // Greedy: sort APs by link count (most connected first), then pick the
    // channel with the least aggregate overlap-weighted interference.
    const order = aps.slice().sort((a, b) => {
      const countA = links.filter((l) => l.fromId === a.id || l.toId === a.id).length
      const countB = links.filter((l) => l.fromId === b.id || l.toId === b.id).length
      return countB - countA
    })
    const assigned: Record<string, number> = {}
    for (const ap of order) {
      let bestCh = ap.radio.channel
      let bestScore = Infinity
      for (const ch of CHANNELS_24) {
        let score = 0
        for (const link of links) {
          const other = link.fromId === ap.id ? link.toId : link.fromId
          if (other === ap.id) continue
          if (!(other in assigned)) continue
          const overlap = channelOverlapFactor(band, ch, ap.radio.width, assigned[other], widthByAp[other])
          if (overlap > 0) score += Math.pow(10, link.interferenceDbm / 10) * overlap
        }
        if (score < bestScore) {
          bestScore = score
          bestCh = ch
        }
      }
      assigned[ap.id] = bestCh
    }
    for (const [id, ch] of Object.entries(assigned)) channels[id] = ch
  }

  const agg = planInterference(links, channels, band, widthByAp)

  return {
    band,
    channels,
    coChannelDb: agg,
    totalInterferenceDb: agg,
    feasible: Object.values(agg).every(
      (v) => !Number.isFinite(v) || v < project.requirements.maxCoChannelInterference,
    ),
  }
}

function computeRoamingZones(
  project: Project,
  band: Band,
  floorId: string,
): RoamingZone[] {
  const aps = apInputsForBand(project, band, floorId)
  const opts = computeOptions(project)
  const out: RoamingZone[] = []

  const req = project.requirements
  for (let i = 0; i < aps.length; i++) {
    for (let j = i + 1; j < aps.length; j++) {
      const a = aps[i]
      const b = aps[j]
      const samples = 12
      let both = 0
      for (let s = 0; s <= samples; s++) {
        const t = s / samples
        const px = a.x + (b.x - a.x) * t
        const py = a.y + (b.y - a.y) * t
        const rssiA = rssiFromAp(a, px, py, project, opts)
        const rssiB = rssiFromAp(b, px, py, project, opts)
        if (rssiA >= req.rssiAcceptable && rssiB >= req.rssiAcceptable) both++
      }
      out.push({
        apA: a.id,
        apB: b.id,
        overlap: both / (samples + 1),
      })
    }
  }
  return out.sort((x, y) => y.overlap - x.overlap)
}

function rssiFromAp(
  ap: ApGridInput,
  px: number,
  py: number,
  project: Project,
  opts: ComputeOptions,
): number {
  const hdPx = Math.hypot(ap.x - px, ap.y - py)
  const hdM = hdPx * ap.floorMpp
  const d3 = Math.hypot(hdM, Math.abs(ap.heightM - CLIENT_HEIGHT_M))
  let wallLoss = 0
  const a = { x: ap.x, y: ap.y }
  const b = { x: px, y: py }
  for (const wall of project.walls) {
    if (wall.floorId !== ap.floorId) continue
    const halfPx = wall.thicknessCm / 100 / ap.floorMpp / 2
    if (segmentHitsThickWall(a, b, wall.start, wall.end, halfPx)) {
      wallLoss += wallAttDb(wall, ap.radio.band)
    }
  }
  const freq = channelCenterMhz(ap.radio.band, ap.radio.channel)
  const pl = pathLossDb({
    model: opts.model,
    dMeters: d3,
    fMhz: freq,
    wallLossDb: wallLoss,
    clutterLossDb: opts.clutterLossDb,
  })
  return ap.radio.txPowerDb + ap.radio.gainDbi + opts.clientRxGainDbi - pl
}
