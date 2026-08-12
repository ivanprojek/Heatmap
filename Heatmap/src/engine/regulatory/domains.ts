/**
 * Regulatory / regulatory-domain profiles.
 *
 * The Indonesia profile is based on the official KEPMEN KOMDIGI No. 12 of
 * 2025 "Spectrum based on class permits and technical standards of
 * telecommunication devices for Radio Local Area Networks" (signed 15 Jan
 * 2025). Key limits used by the app:
 *   - 2400-2483.5 MHz  : ≤ 27 dBm EIRP (type-1 access), max 40 MHz
 *   - 5150-5250 MHz    : ≤ 23 dBm EIRP, indoor only, max 80 MHz
 *   - 5250-5350 MHz    : ≤ 23 dBm EIRP, indoor only, max 80 MHz
 *   - 5725-5825 MHz    : ≤ 23 dBm EIRP, max 80 MHz
 *   - 5925-6425 MHz    : 6 GHz LPI ≤ 23 dBm EIRP indoor / VLP ≤ 14 dBm
 *
 * Other domains are provided as *planning reference defaults* aggregated
 * from public regulatory summaries and must be verified against the current
 * local regulation before use. The app flags channels/EIRP that exceed the
 * selected profile. These are regulatory ceilings, not Wi-Fi design targets.
 */

import type { Band, BandSegment, RegulatoryProfile } from '@/lib/types'

export const REGULATORY_PROFILES: RegulatoryProfile[] = [
  {
    code: 'ID',
    name: 'Indonesia',
    source:
      'KEPMEN KOMDIGI No. 12 Tahun 2025 - Radio Local Area Network technical standards',
    url: 'https://jdih.komdigi.go.id/produk_hukum/view/id/950/t/keputusan+menteri+komunikasi+dan+digital+nomor+12+tahun+2025',
    bandSegments: {
      '2.4': [
        {
          label: '2400-2483.5 MHz',
          start: 2400,
          end: 2483.5,
          maxEirpDb: 27,
          indoorOnly: false,
          maxWidth: 40,
          dfs: false,
        },
      ],
      '5': [
        {
          label: '5150-5250 MHz (indoor)',
          start: 5150,
          end: 5250,
          maxEirpDb: 23,
          indoorOnly: true,
          maxWidth: 80,
          dfs: false,
        },
        {
          label: '5250-5350 MHz (indoor)',
          start: 5250,
          end: 5350,
          maxEirpDb: 23,
          indoorOnly: true,
          maxWidth: 80,
          dfs: false,
        },
        {
          label: '5725-5825 MHz',
          start: 5725,
          end: 5825,
          maxEirpDb: 23,
          indoorOnly: false,
          maxWidth: 80,
          dfs: false,
        },
      ],
      '6': [
        {
          label: '5925-6425 MHz LPI (indoor)',
          start: 5925,
          end: 6425,
          maxEirpDb: 23,
          indoorOnly: true,
          maxWidth: 320,
          dfs: false,
        },
        {
          label: '5925-6425 MHz VLP',
          start: 5925,
          end: 6425,
          maxEirpDb: 14,
          indoorOnly: false,
          maxWidth: 80,
          dfs: false,
        },
      ],
    },
    notes: [
      'Official limits from Kepmen Komdigi 12/2025 (type-1 access).',
      '5150-5350 MHz is indoor only.',
      '6 GHz allowed as LPI (indoor) or VLP devices.',
    ],
  },
  {
    code: 'US',
    name: 'United States (FCC)',
    source: 'FCC 47 CFR Part 15.407 / 15.247 (planning reference)',
    url: 'https://www.ecfr.gov/current/title-47/chapter-I/subchapter-A/part-15',
    bandSegments: {
      '2.4': [
        {
          label: '2400-2483.5 MHz',
          start: 2400,
          end: 2483.5,
          maxEirpDb: 36,
          indoorOnly: false,
          maxWidth: 40,
          dfs: false,
        },
      ],
      '5': [
        {
          label: '5150-5250 MHz',
          start: 5150,
          end: 5250,
          maxEirpDb: 30,
          indoorOnly: false,
          maxWidth: 160,
          dfs: false,
        },
        {
          label: '5250-5350 MHz',
          start: 5250,
          end: 5350,
          maxEirpDb: 24,
          indoorOnly: false,
          maxWidth: 160,
          dfs: true,
        },
        {
          label: '5470-5725 MHz',
          start: 5470,
          end: 5725,
          maxEirpDb: 30,
          indoorOnly: false,
          maxWidth: 160,
          dfs: true,
        },
        {
          label: '5725-5850 MHz',
          start: 5725,
          end: 5850,
          maxEirpDb: 36,
          indoorOnly: false,
          maxWidth: 160,
          dfs: false,
        },
      ],
      '6': [
        {
          label: '5925-7125 MHz LPI (indoor)',
          start: 5925,
          end: 7125,
          maxEirpDb: 24,
          indoorOnly: true,
          maxWidth: 320,
          dfs: false,
        },
      ],
    },
    notes: [
      'Planning reference values; verify against current FCC rules.',
      'DFS/TPC applies to the 5250-5350 and 5470-5725 bands.',
    ],
  },
  {
    code: 'EU',
    name: 'European Union (ETSI)',
    source: 'ETSI EN 300 328 / EN 301 893 (planning reference)',
    url: 'https://www.etsi.org/deliver/etsi_en/301800_301899/301893/',
    bandSegments: {
      '2.4': [
        {
          label: '2400-2483.5 MHz',
          start: 2400,
          end: 2483.5,
          maxEirpDb: 20,
          indoorOnly: false,
          maxWidth: 40,
          dfs: false,
        },
      ],
      '5': [
        {
          label: '5150-5250 MHz (indoor)',
          start: 5150,
          end: 5250,
          maxEirpDb: 23,
          indoorOnly: true,
          maxWidth: 160,
          dfs: false,
        },
        {
          label: '5250-5350 MHz (indoor)',
          start: 5250,
          end: 5350,
          maxEirpDb: 23,
          indoorOnly: true,
          maxWidth: 160,
          dfs: true,
        },
        {
          label: '5470-5725 MHz',
          start: 5470,
          end: 5725,
          maxEirpDb: 30,
          indoorOnly: false,
          maxWidth: 160,
          dfs: true,
        },
      ],
      '6': [
        {
          label: '5925-6425 MHz LPI (indoor)',
          start: 5925,
          end: 6425,
          maxEirpDb: 23,
          indoorOnly: true,
          maxWidth: 320,
          dfs: false,
        },
      ],
    },
    notes: [
      'Planning reference values; verify against current ETSI decisions.',
      '5470-5725 MHz requires DFS and TPC.',
    ],
  },
  {
    code: 'SG',
    name: 'Singapore (IMDA)',
    source: 'IMDA technical specifications for short-range devices (planning reference)',
    bandSegments: {
      '2.4': [
        {
          label: '2400-2483.5 MHz',
          start: 2400,
          end: 2483.5,
          maxEirpDb: 20,
          indoorOnly: false,
          maxWidth: 40,
          dfs: false,
        },
      ],
      '5': [
        {
          label: '5150-5350 MHz (indoor)',
          start: 5150,
          end: 5350,
          maxEirpDb: 23,
          indoorOnly: true,
          maxWidth: 160,
          dfs: false,
        },
        {
          label: '5470-5725 MHz',
          start: 5470,
          end: 5725,
          maxEirpDb: 30,
          indoorOnly: false,
          maxWidth: 160,
          dfs: true,
        },
      ],
      '6': [
        {
          label: '5925-6425 MHz LPI (indoor)',
          start: 5925,
          end: 6425,
          maxEirpDb: 23,
          indoorOnly: true,
          maxWidth: 320,
          dfs: false,
        },
      ],
    },
    notes: ['Planning reference values; verify against current IMDA rules.'],
  },
  {
    code: 'MY',
    name: 'Malaysia (MCMC)',
    source: 'MCMC SRD standards (planning reference)',
    bandSegments: {
      '2.4': [
        {
          label: '2400-2483.5 MHz',
          start: 2400,
          end: 2483.5,
          maxEirpDb: 20,
          indoorOnly: false,
          maxWidth: 40,
          dfs: false,
        },
      ],
      '5': [
        {
          label: '5150-5350 MHz (indoor)',
          start: 5150,
          end: 5350,
          maxEirpDb: 23,
          indoorOnly: true,
          maxWidth: 160,
          dfs: false,
        },
        {
          label: '5470-5725 MHz',
          start: 5470,
          end: 5725,
          maxEirpDb: 30,
          indoorOnly: false,
          maxWidth: 160,
          dfs: true,
        },
      ],
      '6': [
        {
          label: '5945-6425 MHz LPI (indoor)',
          start: 5945,
          end: 6425,
          maxEirpDb: 23,
          indoorOnly: true,
          maxWidth: 320,
          dfs: false,
        },
      ],
    },
    notes: ['Planning reference values; verify against current MCMC rules.'],
  },
  {
    code: 'JP',
    name: 'Japan (MIC)',
    source: 'MIC regulations for RLAN (planning reference)',
    bandSegments: {
      '2.4': [
        {
          label: '2400-2483.5 MHz',
          start: 2400,
          end: 2483.5,
          maxEirpDb: 20,
          indoorOnly: false,
          maxWidth: 40,
          dfs: false,
        },
      ],
      '5': [
        {
          label: '5250-5350 MHz W53 (indoor)',
          start: 5250,
          end: 5350,
          maxEirpDb: 23,
          indoorOnly: true,
          maxWidth: 80,
          dfs: true,
        },
        {
          label: '5470-5725 MHz W56',
          start: 5470,
          end: 5725,
          maxEirpDb: 30,
          indoorOnly: false,
          maxWidth: 160,
          dfs: true,
        },
      ],
      '6': [
        {
          label: '5925-6425 MHz LPI (indoor)',
          start: 5925,
          end: 6425,
          maxEirpDb: 23,
          indoorOnly: true,
          maxWidth: 320,
          dfs: false,
        },
      ],
    },
    notes: ['Planning reference values; verify against current MIC rules.'],
  },
]

export const PROFILE_BY_CODE: Record<string, RegulatoryProfile> = Object.fromEntries(
  REGULATORY_PROFILES.map((p) => [p.code, p]),
)

export function getRegulatoryProfile(code: string): RegulatoryProfile {
  return PROFILE_BY_CODE[code] ?? PROFILE_BY_CODE['ID']
}

/**
 * Effective EIRP ceiling for a given centre frequency (MHz) in a band.
 * Returns the tightest limit of the containing segment, or null when the
 * frequency is outside every segment (i.e. not authorised).
 */
export function eirpLimitForFrequency(
  profile: RegulatoryProfile,
  band: Band,
  freqMhz: number,
): number | null {
  const segments = profile.bandSegments[band]
  if (!segments) return null
  let limit: number | null = null
  for (const seg of segments) {
    if (freqMhz >= seg.start && freqMhz <= seg.end) {
      limit = limit === null ? seg.maxEirpDb : Math.min(limit, seg.maxEirpDb)
    }
  }
  return limit
}

/**
 * Validate a channel+width in a band against a regulatory profile.
 * Returns { allowed, maxEirpDb, reason }.
 */
export function validateChannel(
  profile: RegulatoryProfile,
  band: Band,
  freqMhz: number,
  width: number,
): { allowed: boolean; maxEirpDb: number | null; reason: string } {
  const segments = profile.bandSegments[band]
  if (!segments || segments.length === 0) {
    return { allowed: false, maxEirpDb: null, reason: `${band} GHz band not authorised in ${profile.name}` }
  }
  let found = false
  let maxEirp: number | null = null
  let widthOk = false
  for (const seg of segments) {
    if (freqMhz >= seg.start && freqMhz <= seg.end) {
      found = true
      maxEirp = maxEirp === null ? seg.maxEirpDb : Math.min(maxEirp, seg.maxEirpDb)
      if (width <= seg.maxWidth) widthOk = true
    }
  }
  if (!found) {
    return { allowed: false, maxEirpDb: null, reason: `${freqMhz} MHz not authorised in ${profile.name}` }
  }
  if (!widthOk) {
    return { allowed: false, maxEirpDb: maxEirp, reason: `${width} MHz width not authorised in ${profile.name}` }
  }
  return { allowed: true, maxEirpDb: maxEirp, reason: 'ok' }
}

/** Returns the band segment descriptors for display. */
export function bandSegmentsForProfile(
  profile: RegulatoryProfile,
  band: Band,
): BandSegment[] {
  return profile.bandSegments[band] ?? []
}
