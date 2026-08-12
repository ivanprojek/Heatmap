/**
 * Receiver-side model: RSSI, SNR and estimated data-rate.
 *
 * RSSI(dBm) = TxPower(conducted) + TxAntennaGain + RxAntennaGain
 *             - PathLoss(d,f,walls,...)
 *
 * SNR(dB) = RSSI - NoiseFloor(band, width)
 *
 * The data-rate estimate maps the point's SNR onto an 802.11ax (HE) MCS
 * using published per-MCS SNR requirements, then scales the single-spatial-
 * stream rate by the number of usable spatial streams, capped at the AP
 * profile's advertised maximum. All thresholds are approximations intended
 * for planning, not per-link guarantees.
 */

import type { Band, ChannelWidth } from '@/lib/types'
import { BAND_DEFS, noiseFloorDbm } from './bands'

/**
 * Approximate SNR (dB) required for each 802.11ax MCS (0..11), AWGN, 1 SS.
 * Widely published per-MCS minimum-SNR values used by WLAN planning tools
 * (Ekahau, Hamina, Cisco, Meraki) for a 20 MHz / 0.8 µs GI link.
 */
export const HE_MCS_SNR_DB: number[] = [10, 13, 16, 19, 22, 25, 27, 30, 34, 37, 40, 43]

/** 802.11ax HE data rates, 1 spatial stream, 0.8 µs guard interval (Mbps). */
export const HE_RATES_20: number[] = [
  8.6, 17.2, 25.8, 34.4, 51.6, 68.8, 77.4, 86.0, 103.2, 114.7, 129.0, 143.4,
]
export const HE_RATES_40: number[] = [
  17.2, 34.4, 51.6, 68.8, 103.2, 137.6, 154.9, 172.1, 206.5, 229.4, 258.1, 286.8,
]
export const HE_RATES_80: number[] = [
  34.4, 68.8, 103.2, 137.6, 206.5, 275.3, 309.7, 344.1, 412.9, 458.9, 516.1, 573.6,
]
export const HE_RATES_160: number[] = [
  68.8, 137.6, 206.5, 275.3, 412.9, 550.6, 619.4, 688.1, 825.9, 917.8, 1032.3, 1147.2,
]

const HE_RATES: Record<ChannelWidth, number[]> = {
  20: HE_RATES_20,
  40: HE_RATES_40,
  80: HE_RATES_80,
  160: HE_RATES_160,
  320: HE_RATES_160, // HE160 rates as upper bound (802.11be 320 MHz not used)
}

export interface RadioLinkParams {
  band: Band
  channelWidth: ChannelWidth
  /** Maximum spatial streams the radio can use. */
  maxSpatialStreams: number
}

/**
 * Estimated PHY data rate (Mbps) for a given SNR, band and radio
 * configuration. Returns 0 when the SNR is below MCS0.
 */
export function estimatePhyRateMbps(
  snrDb: number,
  params: RadioLinkParams,
): number {
  if (!Number.isFinite(snrDb)) return 0
  let mcs = -1
  for (let i = 0; i < HE_MCS_SNR_DB.length; i++) {
    if (snrDb >= HE_MCS_SNR_DB[i]) mcs = i
  }
  if (mcs < 0) return 0
  const width = params.channelWidth
  // 2.4 GHz radios in the AP-25 class are 2 spatial streams and support
  // 40 MHz maximum; wider channels only apply to the 5/6 GHz radios.
  const usableStreams =
    params.band === '2.4'
      ? Math.min(params.maxSpatialStreams, 2)
      : Math.min(params.maxSpatialStreams, 4)
  const rate = HE_RATES[width][mcs] * usableStreams
  return Math.min(rate, maxAdvertisedRate(params.band))
}

/** Advertised max aggregate PHY rate per band (Mbps), from device datasheet. */
function maxAdvertisedRate(band: Band): number {
  switch (band) {
    case '2.4':
      return 574
    case '5':
      return 4800
    case '6':
      return 9600
  }
}

export interface RssiParams {
  /** Conducted Tx power (dBm). */
  txPowerDb: number
  /** Tx antenna gain (dBi). */
  txGainDbi: number
  /** Rx antenna gain (dBi), e.g. client antenna. */
  rxGainDbi: number
  pathLossDb: number
}

/** Received signal strength in dBm. */
export function rssiDbm(p: RssiParams): number {
  return p.txPowerDb + p.txGainDbi + p.rxGainDbi - p.pathLossDb
}

export function snrDb(rssi: number, band: Band, width: ChannelWidth): number {
  return rssi - noiseFloorDbm(band, width)
}

/** Convenience: full link budget from path loss to SNR. */
export function linkSnrDb(p: RssiParams, band: Band, width: ChannelWidth): number {
  return snrDb(rssiDbm(p), band, width)
}

export function bandLabel(band: Band): string {
  return BAND_DEFS[band].label
}
