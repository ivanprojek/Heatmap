/**
 * Coverage-classification thresholds grounded in IEEE 802.11 receiver
 * sensitivity and industry planning guidance.
 *
 * The goal is a single, traceable definition of "covered": a location is
 * covered when the strongest AP can sustain at least MCS8 (256-QAM 3/4,
 * ~103 Mbps at 20 MHz) on a real client radio. All numbers below are
 * referenced, not invented.
 *
 * Sources
 * - IEEE 802.11 receiver-sensitivity minimums (20 MHz, 0.8 µs GI, one
 *   spatial stream) with a typical implementation margin: the RSSI floor at
 *   which each MCS still demodulates reliably (see the per-MCS table below).
 * - Published per-MCS minimum-SNR curves used by WLAN planning tools
 *   (Ekahau, Hamina, Cisco, Meraki) for the same configuration.
 * - ITU-R P.1238-11 indoor path-loss coefficients for the propagation side
 *   (see engine/rf/pathloss.ts): office N = 30 (2.4 GHz), 31 (5/6 GHz).
 * - Vendor planning guidance: Cisco minimum -65 dBm in active work zones,
 *   Aruba cell-edge target -55..-65 dBm, Ekahau best practice -67 dBm. The
 *   strict "covered" tier below intentionally targets 256-QAM so every work
 *   zone sustains a high data rate, suitable for concrete buildings.
 *
 * The derived defaults are applied in lib/defaults.ts; requirements remain
 * user-editable afterwards.
 */

import { HE_MCS_SNR_DB, HE_RATES_20 } from './receiver'

/**
 * RSSI floor (dBm) per MCS index 0..11, 20 MHz, 0.8 µs GI, 1 spatial stream.
 * Band-to-band variation of these floors is within ~1-2 dB, so a single
 * table is used for 2.4/5/6 GHz.
 */
export const RX_SENSITIVITY_DBM: number[] = [
  -82, -79, -77, -74, -70, -66, -65, -64, -59, -57, -53, -51,
]

/**
 * Extra planning margin (dB) applied to the "covered" tier. Equivalent to
 * the fade margin a site survey keeps above the radio's sensitivity floor.
 */
export const COVERAGE_MARGIN_DB = 1

/** RSSI floor (dBm) at which the given MCS still demodulates reliably. */
export function rxSensitivityDbm(mcs: number): number {
  return RX_SENSITIVITY_DBM[mcs] ?? RX_SENSITIVITY_DBM[RX_SENSITIVITY_DBM.length - 1]
}

/** Minimum SNR (dB) required to sustain the given MCS. */
export function mcsSnrDb(mcs: number): number {
  return HE_MCS_SNR_DB[mcs] ?? HE_MCS_SNR_DB[HE_MCS_SNR_DB.length - 1]
}

/** 802.11ax data rate (Mbps) for the MCS at 20 MHz, 1 spatial stream. */
export function mcsRate20Mbps(mcs: number): number {
  return HE_RATES_20[mcs] ?? 0
}

export interface TierSpec {
  key: 'excellent' | 'good' | 'covered' | 'acceptable' | 'weak'
  mcs: number
  label: string
  rssiDbm: number
  snrDb: number
  rate20Mbps: number
}

/**
 * The five coverage tiers and their MCS anchor, in descending order.
 * "covered" adds a 1 dB planning margin on top of the MCS8 sensitivity floor.
 */
export const COVERAGE_TIERS: TierSpec[] = [
  { key: 'excellent', mcs: 11, label: 'Excellent', rssiDbm: rxSensitivityDbm(11), snrDb: mcsSnrDb(11), rate20Mbps: mcsRate20Mbps(11) },
  { key: 'good', mcs: 9, label: 'Good', rssiDbm: rxSensitivityDbm(9), snrDb: mcsSnrDb(9), rate20Mbps: mcsRate20Mbps(9) },
  { key: 'covered', mcs: 8, label: 'Covered', rssiDbm: rxSensitivityDbm(8) - COVERAGE_MARGIN_DB, snrDb: mcsSnrDb(8), rate20Mbps: mcsRate20Mbps(8) },
  { key: 'acceptable', mcs: 6, label: 'Marginal', rssiDbm: rxSensitivityDbm(6), snrDb: mcsSnrDb(6), rate20Mbps: mcsRate20Mbps(6) },
  { key: 'weak', mcs: 1, label: 'Weak', rssiDbm: rxSensitivityDbm(1), snrDb: mcsSnrDb(1), rate20Mbps: mcsRate20Mbps(1) },
]

/** DesignRequirements-shaped thresholds derived from the tier anchors. */
export interface CoverageThresholds {
  minRssi: number
  minSnr: number
  rssiExcellent: number
  rssiGood: number
  rssiAcceptable: number
  rssiWeak: number
  snrExcellent: number
  snrGood: number
  snrAcceptable: number
}

export function coverageTierThresholds(): CoverageThresholds {
  const find = (key: TierSpec['key']) => COVERAGE_TIERS.find((t) => t.key === key) as TierSpec
  const covered = find('covered')
  const acceptable = find('acceptable')
  const weak = find('weak')
  const excellent = find('excellent')
  const good = find('good')
  return {
    minRssi: covered.rssiDbm,
    minSnr: covered.snrDb,
    rssiAcceptable: acceptable.rssiDbm,
    snrAcceptable: acceptable.snrDb,
    rssiWeak: weak.rssiDbm,
    rssiExcellent: excellent.rssiDbm,
    snrExcellent: excellent.snrDb,
    rssiGood: good.rssiDbm,
    snrGood: good.snrDb,
  }
}

/**
 * Vendor/standard coverage catalogs.
 *
 * The IEEE entry is the strict, MCS-anchored baseline already documented
 * above (covered = MCS8). Vendor standards keep the MCS-anchored SNR floors
 * (they describe the same radios) but relax the RSSI target to each vendor's
 * published planning guidance. "Covered" is the primary design tier; the
 * Marginal/Weak floors below it stay at the classic planning values.
 */
export interface CoverageStandard {
  /** Catalog id persisted in project settings ('auto' selects by AP brand). */
  id: string
  brand: string
  label: string
  /** Case-insensitive fragments matched against the AP profile manufacturer. */
  matches: string[]
  source: string
  note: string
  /** True = classify covered/marginal/weak by RSSI alone (vendor rules). */
  rssiOnly: boolean
  thresholds: CoverageThresholds
}

function brandThresholds(minRssi: number, weakRssi: number): CoverageThresholds {
  const base = coverageTierThresholds()
  return {
    minRssi,
    minSnr: base.minSnr,
    rssiExcellent: minRssi + 5,
    rssiGood: minRssi + 2,
    rssiAcceptable: -70,
    rssiWeak: weakRssi,
    snrExcellent: base.snrExcellent,
    snrGood: base.snrGood,
    snrAcceptable: base.snrAcceptable,
  }
}

export const COVERAGE_STANDARDS: CoverageStandard[] = [
  {
    id: 'ieee',
    brand: 'IEEE',
    label: 'IEEE 802.11 (MCS-based)',
    matches: [],
    source: 'IEEE 802.11 receiver-sensitivity minimums (20 MHz, 0.8 µs GI, 1 stream)',
    note: 'Strict baseline: covered = MCS8 (256-QAM 3/4, ≈103 Mbps @ 20 MHz).',
    rssiOnly: false,
    thresholds: coverageTierThresholds(),
  },
  {
    id: 'aruba',
    brand: 'HPE Aruba',
    label: 'Aruba · -65 dBm',
    matches: ['aruba', 'hpe'],
    source: 'HPE Aruba networking design guidance: cell-edge target -55..-65 dBm',
    note: 'Coverage ≥ -65 dBm (work zones), marginal ≥ -70 dBm, weak ≥ -75 dBm.',
    rssiOnly: true,
    thresholds: brandThresholds(-65, -75),
  },
  {
    id: 'cisco',
    brand: 'Cisco',
    label: 'Cisco · -65 dBm',
    matches: ['cisco', 'meraki'],
    source: 'Cisco wireless design guide: minimum -65 dBm in active work zones',
    note: 'Coverage ≥ -65 dBm (active work zones), marginal ≥ -70 dBm, weak ≥ -75 dBm.',
    rssiOnly: true,
    thresholds: brandThresholds(-65, -75),
  },
  {
    id: 'ekahau',
    brand: 'Ekahau',
    label: 'Ekahau · -67 dBm',
    matches: ['ekahau'],
    source: 'Ekahau best practice guidance: -67 dBm planning target',
    note: 'Coverage ≥ -67 dBm, marginal ≥ -70 dBm, weak ≥ -75 dBm.',
    rssiOnly: true,
    thresholds: brandThresholds(-67, -75),
  },
  {
    id: 'ubiquiti',
    brand: 'Ubiquiti',
    label: 'Ubiquiti · -67 dBm',
    matches: ['ubiquiti', 'unifi'],
    source: 'Ubiquiti UniFi planning guidance: -67 dBm target',
    note: 'Coverage ≥ -67 dBm, marginal ≥ -70 dBm, weak ≥ -76 dBm.',
    rssiOnly: true,
    thresholds: brandThresholds(-67, -76),
  },
  {
    id: 'tplink',
    brand: 'TP-Link',
    label: 'TP-Link · -65 dBm',
    matches: ['tp-link', 'tplink'],
    source: 'TP-Link Omada design guidance: -65 dBm target',
    note: 'Coverage ≥ -65 dBm, marginal ≥ -70 dBm, weak ≥ -75 dBm.',
    rssiOnly: true,
    thresholds: brandThresholds(-65, -75),
  },
  {
    id: 'ruckus',
    brand: 'RUCKUS',
    label: 'RUCKUS · -65 dBm',
    matches: ['ruckus', 'commscope'],
    source: 'CommScope RUCKUS design guidance: -65 dBm target',
    note: 'Coverage ≥ -65 dBm, marginal ≥ -70 dBm, weak ≥ -75 dBm.',
    rssiOnly: true,
    thresholds: brandThresholds(-65, -75),
  },
]

export function coverageStandardForId(id: string): CoverageStandard {
  return COVERAGE_STANDARDS.find((s) => s.id === id) ?? COVERAGE_STANDARDS[0]
}

export function coverageStandardForManufacturer(manufacturer: string): CoverageStandard {
  const m = (manufacturer ?? '').toLowerCase()
  return COVERAGE_STANDARDS.find((s) => s.matches.some((k) => m.includes(k))) ?? COVERAGE_STANDARDS[0]
}
