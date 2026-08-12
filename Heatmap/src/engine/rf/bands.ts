/**
 * RF band definitions, channel centre frequencies and noise floors.
 *
 * Frequencies follow the IEEE 802.11 channelisation:
 *  - 2.4 GHz : 2412 + (n-1)*5  MHz, n = 1..13
 *  - 5 GHz   : 5180 + ((n-36)/2)*10 MHz for even channel numbers (U-NII)
 *  - 6 GHz   : 5955 + (n-1)*5  MHz, n = 1..233 (U-NII-5..8)
 *
 * Noise floor is estimated as thermal noise (-174 dBm/Hz) integrated over
 * the channel width plus a typical receiver noise figure, i.e.
 *   NF(dBm) = -174 + 10*log10(widthHz) + 6
 * which gives ≈ -95 dBm for a 20 MHz channel. This is a planning estimate
 * used only to translate RSSI into SNR; actual noise depends on the radio.
 */

import type { Band, ChannelWidth } from '@/lib/types'

export const BANDS: Band[] = ['2.4', '5', '6']

export interface BandDef {
  band: Band
  label: string
  centerMHz: number
  /** Typical centre frequency used when no channel is set (MHz). */
  defaultChannel: number
  /** Receiver noise figure used in SNR estimation (dB). */
  noiseFigureDb: number
  /** Thermal noise floor reference at 20 MHz (dBm). */
  baseNoise20Db: number
}

export const BAND_DEFS: Record<Band, BandDef> = {
  '2.4': {
    band: '2.4',
    label: '2.4 GHz',
    centerMHz: 2437,
    defaultChannel: 6,
    noiseFigureDb: 6,
    baseNoise20Db: -95,
  },
  '5': {
    band: '5',
    label: '5 GHz',
    centerMHz: 5180,
    defaultChannel: 36,
    noiseFigureDb: 6,
    baseNoise20Db: -95,
  },
  '6': {
    band: '6',
    label: '6 GHz',
    centerMHz: 5965,
    defaultChannel: 1,
    noiseFigureDb: 6,
    baseNoise20Db: -95,
  },
}

/** Channel centre frequency in MHz for a given channel number + band. */
export function channelCenterMhz(band: Band, channel: number): number {
  switch (band) {
    case '2.4':
      return 2412 + (channel - 1) * 5
    case '5':
      return 5000 + channel * 5
    case '6':
      return 5955 + (channel - 1) * 5
  }
}

/** Standard 2.4 GHz channel set. */
export const CHANNELS_24: number[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]

/** Standard 5 GHz non-DFS + DFS channel numbers. */
export const CHANNELS_5: number[] = [
  36, 40, 44, 48, 52, 56, 60, 64, 100, 104, 108, 112, 116, 120, 124, 128,
  132, 136, 140, 144, 149, 153, 157, 161, 165,
]

/** Standard 6 GHz channel numbers (20 MHz steps). */
export const CHANNELS_6: number[] = Array.from({ length: 233 }, (_, i) => i + 1)

export const CHANNELS_BY_BAND: Record<Band, number[]> = {
  '2.4': CHANNELS_24,
  '5': CHANNELS_5,
  '6': CHANNELS_6,
}

/**
 * Estimated receiver noise floor in dBm for a given band and channel width.
 * Wider channels integrate more thermal noise, raising the floor by
 * 10*log10(width/20).
 */
export function noiseFloorDbm(band: Band, width: ChannelWidth): number {
  const def = BAND_DEFS[band]
  return def.baseNoise20Db + 10 * Math.log10(width / 20)
}

/**
 * A channel occupies a range of frequencies. Returns [start, end] in MHz,
 * given its centre frequency and width.
 */
export function channelSpanMhz(
  band: Band,
  channel: number,
  width: ChannelWidth,
): [number, number] {
  const c = channelCenterMhz(band, channel)
  return [c - width / 2, c + width / 2]
}

/**
 * Overlap factor (0..1) between two channels of given widths, computed from
 * the frequency-span overlap. Used for co-channel (same channel) and
 * adjacent-channel interference estimation.
 */
export function channelOverlapFactor(
  band: Band,
  a: number,
  wA: ChannelWidth,
  b: number,
  wB: ChannelWidth,
): number {
  if (a === b) return 1
  const [s1, e1] = channelSpanMhz(band, a, wA)
  const [s2, e2] = channelSpanMhz(band, b, wB)
  const overlap = Math.max(0, Math.min(e1, e2) - Math.max(s1, s2))
  const minWidth = Math.min(wA, wB)
  if (minWidth <= 0) return 0
  return overlap / minWidth
}
