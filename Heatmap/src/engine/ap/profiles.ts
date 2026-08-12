/**
 * Access-point device profiles.
 *
 * The Aruba AP-25 profile below is based on the official HPE "Aruba Instant
 * On AP25 Indoor Access Points" data sheet (see Technical References):
 *  - Dual radio, simultaneous dual band: 5 GHz 802.11ax 4x4:4 and
 *    2.4 GHz 802.11ax 2x2:2
 *  - Max conducted total Tx power (regulatory limited): +24 dBm @5 GHz,
 *    +21 dBm @2.4 GHz
 *  - Peak effective antenna gain: 4.55 dBi @5 GHz, 3.77 dBi @2.4 GHz
 *  - Max PHY rates: 4.8 Gbps @5 GHz (HE160 4SS), 574 Mbps @2.4 GHz
 *  - 802.3at PoE (class 4), Wi-Fi 6, WPA2/WPA3
 *
 * Profiles are data, not logic: edit them to reflect the current datasheet
 * without touching the RF engine.
 */

import type { Band, ChannelWidth, Radio } from '@/lib/types'
import { uid } from '@/lib/ids'

export interface RadioCapability {
  band: Band
  defaultChannel: number
  channelWidths: ChannelWidth[]
  maxTxPowerDb: number
  antennaGainDbi: number
  spatialStreams: number
}

export interface ApProfile {
  id: string
  manufacturer: string
  model: string
  wifiGeneration: string
  bands: Band[]
  /** Aggregate max PHY data rate (Mbps) per band. */
  maxRateMbps: Partial<Record<Band, number>>
  /** Per-band radio capabilities. APs may not support every band. */
  radioCaps: Partial<Record<Band, RadioCapability>>
  poe: '802.3af' | '802.3at' | '802.3bt'
  maxPowerW: number
  security: string[]
  notes: string
  source: string
}

export const ARUBA_AP25_PROFILE_ID = 'aruba-ap-25'
export const ARUBA_AP27_PROFILE_ID = 'aruba-ap-27'
export const UNIFI_U6LR_PROFILE_ID = 'unifi-u6-lr'
export const UNIFI_U6PRO_PROFILE_ID = 'unifi-u6-pro'
export const UNIFI_U7PRO_PROFILE_ID = 'unifi-u7-pro'
export const TPLINK_EAP670_PROFILE_ID = 'tplink-eap670'
export const RUCKUS_R650_PROFILE_ID = 'ruckus-r650'

export const AP_PROFILES: ApProfile[] = [
  {
    id: ARUBA_AP25_PROFILE_ID,
    manufacturer: 'HPE Aruba Networking',
    model: 'AP-25',
    wifiGeneration: 'Wi-Fi 6 (802.11ax)',
    bands: ['2.4', '5'],
    maxRateMbps: { '2.4': 574, '5': 4800 },
    radioCaps: {
      '2.4': {
        band: '2.4',
        defaultChannel: 6,
        channelWidths: [20, 40],
        maxTxPowerDb: 21,
        antennaGainDbi: 3.77,
        spatialStreams: 2,
      },
      '5': {
        band: '5',
        defaultChannel: 36,
        channelWidths: [20, 40, 80, 160],
        maxTxPowerDb: 24,
        antennaGainDbi: 4.55,
        spatialStreams: 4,
      },
      '6': {
        band: '6',
        defaultChannel: 1,
        channelWidths: [20, 40, 80, 160, 320],
        maxTxPowerDb: 24,
        antennaGainDbi: 5,
        spatialStreams: 2,
      },
    },
    poe: '802.3at',
    maxPowerW: 20.1,
    security: ['WPA2', 'WPA3'],
    notes:
      'Dual-radio Wi-Fi 6 AP with 2.5G uplink. The 2.4 GHz radio is 2x2:2 ' +
      '(max 40 MHz) and the 5 GHz radio is 4x4:4 (max 160 MHz). Antenna gain ' +
      'defaults are the datasheet peak effective per-antenna values. 6 GHz is ' +
      'not supported by this model.',
    source:
      'HPE Aruba Instant On AP25 Indoor Access Points data sheet (DS_AIO_AP25)',
  },
  {
    id: 'aruba-ap-27',
    manufacturer: 'HPE Aruba Networking',
    model: 'AP-27',
    wifiGeneration: 'Wi-Fi 6E (802.11ax)',
    bands: ['2.4', '5', '6'],
    maxRateMbps: { '2.4': 574, '5': 1200, '6': 1200 },
    radioCaps: {
      '2.4': {
        band: '2.4',
        defaultChannel: 6,
        channelWidths: [20, 40],
        maxTxPowerDb: 21,
        antennaGainDbi: 3.5,
        spatialStreams: 2,
      },
      '5': {
        band: '5',
        defaultChannel: 36,
        channelWidths: [20, 40, 80, 160],
        maxTxPowerDb: 24,
        antennaGainDbi: 4.7,
        spatialStreams: 2,
      },
      '6': {
        band: '6',
        defaultChannel: 1,
        channelWidths: [20, 40, 80, 160],
        maxTxPowerDb: 24,
        antennaGainDbi: 4.7,
        spatialStreams: 2,
      },
    },
    poe: '802.3at',
    maxPowerW: 20.1,
    security: ['WPA2', 'WPA3'],
    notes:
      'Tri-radio Wi-Fi 6E AP. Demonstrates the 6 GHz band. Planning defaults ' +
      'are configurable; verify against the current HPE data sheet.',
    source: 'HPE Aruba Instant On series data sheets',
  },
  {
    id: UNIFI_U6LR_PROFILE_ID,
    manufacturer: 'Ubiquiti',
    model: 'UniFi U6-LR',
    wifiGeneration: 'Wi-Fi 6 (802.11ax)',
    bands: ['2.4', '5'],
    maxRateMbps: { '2.4': 600, '5': 2400 },
    radioCaps: {
      '2.4': {
        band: '2.4',
        defaultChannel: 6,
        channelWidths: [20, 40],
        maxTxPowerDb: 26,
        antennaGainDbi: 4,
        spatialStreams: 4,
      },
      '5': {
        band: '5',
        defaultChannel: 36,
        channelWidths: [20, 40, 80, 160],
        maxTxPowerDb: 26,
        antennaGainDbi: 5.5,
        spatialStreams: 4,
      },
    },
    poe: '802.3at',
    maxPowerW: 18.5,
    security: ['WPA2', 'WPA3'],
    notes:
      'Long-range ceiling AP, IP54. 4x4 MIMO on both bands; 5 GHz max 2.4 Gbps ' +
      'at 160 MHz. Planning defaults per official datasheet.',
    source: 'Ubiquiti UniFi U6-LR datasheet (u6-lr_ds.pdf)',
  },
  {
    id: UNIFI_U6PRO_PROFILE_ID,
    manufacturer: 'Ubiquiti',
    model: 'UniFi U6-Pro',
    wifiGeneration: 'Wi-Fi 6 (802.11ax)',
    bands: ['2.4', '5'],
    maxRateMbps: { '2.4': 573.5, '5': 4800 },
    radioCaps: {
      '2.4': {
        band: '2.4',
        defaultChannel: 6,
        channelWidths: [20, 40],
        maxTxPowerDb: 22,
        antennaGainDbi: 4,
        spatialStreams: 2,
      },
      '5': {
        band: '5',
        defaultChannel: 36,
        channelWidths: [20, 40, 80, 160],
        maxTxPowerDb: 26,
        antennaGainDbi: 6,
        spatialStreams: 4,
      },
    },
    poe: '802.3af',
    maxPowerW: 13,
    security: ['WPA2', 'WPA3'],
    notes:
      'Standard indoor U6. 5 GHz 4x4:4 HE160 (4.8 Gbps), 2.4 GHz 2x2:2 HE40. ' +
      'Planning defaults per official datasheet.',
    source: 'Ubiquiti UniFi U6 Pro datasheet (u6-pro_ds.pdf)',
  },
  {
    id: UNIFI_U7PRO_PROFILE_ID,
    manufacturer: 'Ubiquiti',
    model: 'UniFi U7 Pro',
    wifiGeneration: 'Wi-Fi 7 (802.11be)',
    bands: ['2.4', '5', '6'],
    maxRateMbps: { '2.4': 688, '5': 4300, '6': 5800 },
    radioCaps: {
      '2.4': {
        band: '2.4',
        defaultChannel: 6,
        channelWidths: [20, 40],
        maxTxPowerDb: 23,
        antennaGainDbi: 4,
        spatialStreams: 2,
      },
      '5': {
        band: '5',
        defaultChannel: 36,
        channelWidths: [20, 40, 80, 160],
        maxTxPowerDb: 26,
        antennaGainDbi: 6,
        spatialStreams: 2,
      },
      '6': {
        band: '6',
        defaultChannel: 1,
        channelWidths: [20, 40, 80, 160, 320],
        maxTxPowerDb: 23,
        antennaGainDbi: 5.8,
        spatialStreams: 2,
      },
    },
    poe: '802.3at',
    maxPowerW: 21,
    security: ['WPA2', 'WPA3'],
    notes:
      'Tri-band Wi-Fi 7 AP, 2.5G uplink. 6 GHz 2x2:2 HE320 up to 5.8 Gbps. ' +
      'Planning defaults per official tech specs.',
    source: 'Ubiquiti UniFi U7 Pro tech specs (techspecs.ui.com/unifi/wifi/u7-pro)',
  },
  {
    id: TPLINK_EAP670_PROFILE_ID,
    manufacturer: 'TP-Link',
    model: 'Omada EAP670 (AX5400)',
    wifiGeneration: 'Wi-Fi 6 (802.11ax)',
    bands: ['2.4', '5'],
    maxRateMbps: { '2.4': 574, '5': 4804 },
    radioCaps: {
      '2.4': {
        band: '2.4',
        defaultChannel: 6,
        channelWidths: [20, 40],
        maxTxPowerDb: 22,
        antennaGainDbi: 4,
        spatialStreams: 2,
      },
      '5': {
        band: '5',
        defaultChannel: 36,
        channelWidths: [20, 40, 80, 160],
        maxTxPowerDb: 22,
        antennaGainDbi: 5,
        spatialStreams: 4,
      },
    },
    poe: '802.3at',
    maxPowerW: 22.3,
    security: ['WPA2', 'WPA3'],
    notes:
      'Ceiling AX5400, 2.5G port, 6-stream (5 GHz 4x4 HE160, 2.4 GHz 2x2 HE40). ' +
      'Tx power is FCC conducted per official datasheet.',
    source: 'TP-Link Omada EAP670 datasheet (v2.20)',
  },
  {
    id: RUCKUS_R650_PROFILE_ID,
    manufacturer: 'CommScope RUCKUS',
    model: 'R650',
    wifiGeneration: 'Wi-Fi 6 (802.11ax)',
    bands: ['2.4', '5'],
    maxRateMbps: { '2.4': 574, '5': 2400 },
    radioCaps: {
      '2.4': {
        band: '2.4',
        defaultChannel: 6,
        channelWidths: [20, 40],
        maxTxPowerDb: 26,
        antennaGainDbi: 3,
        spatialStreams: 2,
      },
      '5': {
        band: '5',
        defaultChannel: 36,
        channelWidths: [20, 40, 80, 160],
        maxTxPowerDb: 28,
        antennaGainDbi: 3,
        spatialStreams: 4,
      },
    },
    poe: '802.3at',
    maxPowerW: 21.6,
    security: ['WPA2', 'WPA3'],
    notes:
      'Indoor Wi-Fi 6 4x4:4 (5 GHz) + 2x2:2 (2.4 GHz) with BeamFlex+ adaptive ' +
      'antennas and 2.5G backhaul. Planning defaults per official datasheet.',
    source: 'RUCKUS R650 data sheet (ds-ruckus-r650.pdf)',
  },
]

export const PROFILE_BY_ID: Record<string, ApProfile> = Object.fromEntries(
  AP_PROFILES.map((p) => [p.id, p]),
)

export function getProfile(id: string): ApProfile {
  return PROFILE_BY_ID[id] ?? PROFILE_BY_ID[ARUBA_AP25_PROFILE_ID]
}

/** Create default radios for a profile, honouring only supported bands. */
export function makeRadiosForProfile(profileId: string, maxEirp: Record<Band, number>): Radio[] {
  const profile = getProfile(profileId)
  return profile.bands.map((band) => {
    const cap = profile.radioCaps[band]!
    return {
      id: uid('radio'),
      band,
      enabled: true,
      channel: cap.defaultChannel,
      channelWidth: cap.channelWidths.includes(80) ? 80 : 20,
      txPowerDb: Math.min(18, cap.maxTxPowerDb),
      antennaGainDbi: cap.antennaGainDbi,
      spatialStreams: cap.spatialStreams,
      maxEirpDb: maxEirp[band] ?? 30,
    }
  })
}

/** Clamp a radio's EIRP to its regulatory ceiling and return the clamped tx power. */
export function clampEirp(
  txPowerDb: number,
  antennaGainDbi: number,
  maxEirpDb: number,
): number {
  const eirp = txPowerDb + antennaGainDbi
  if (eirp <= maxEirpDb) return txPowerDb
  return maxEirpDb - antennaGainDbi
}
