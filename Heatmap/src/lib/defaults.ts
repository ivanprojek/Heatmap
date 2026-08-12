/**
 * Shared design defaults used when creating a new project.
 *
 * Coverage thresholds are derived from IEEE 802.11 receiver sensitivity and
 * per-MCS minimum SNR (see engine/rf/sensitivity.ts). "Covered" means the
 * strongest AP sustains at least MCS8 (256-QAM 3/4, ~103 Mbps @ 20 MHz),
 * which is deliberately strict and appropriate for concrete buildings.
 *
 * These mirror the design targets used by the demo project so a freshly
 * created project starts from the same, sane baseline. Users can edit them
 * later via the project settings UI.
 */

import type { DesignRequirements, ProjectSettings } from '@/lib/types'
import { coverageTierThresholds } from '@/engine/rf/sensitivity'

const COV = coverageTierThresholds()

export const DEFAULT_REQUIREMENTS: DesignRequirements = {
  minRssi: COV.minRssi,
  minSnr: COV.minSnr,
  coverageTarget: 95,
  maxChannelUtilization: 60,
  maxCoChannelInterference: 8,
  targetClientDensity: 50,
  targetThroughputMbps: 150,
  targetApplication: 'Office / Mixed',
  minOverlap: 10,
  maxOverlap: 30,
  rssiExcellent: COV.rssiExcellent,
  rssiGood: COV.rssiGood,
  rssiAcceptable: COV.rssiAcceptable,
  rssiWeak: COV.rssiWeak,
  snrExcellent: COV.snrExcellent,
  snrGood: COV.snrGood,
  snrAcceptable: COV.snrAcceptable,
  rssiOnly: false,
}

export const DEFAULT_SETTINGS: ProjectSettings = {
  clutterLossDb: 4,
  clientRxGainDbi: 0,
  model: 'itu',
  throughputEfficiency: 0.7,
  coverageStandard: 'auto',
}

export const DEFAULT_REGULATORY_CODE = 'id'

/**
 * Default regulatory EIRP ceiling applied to newly placed AP radios (dBm).
 * Mirrors the demo project. The RF engine re-clamps per-channel using the
 * selected regulatory domain.
 */
export const DEFAULT_MAX_EIRP: Record<'2.4' | '5' | '6', number> = {
  '2.4': 20,
  '5': 23,
  '6': 23,
}
