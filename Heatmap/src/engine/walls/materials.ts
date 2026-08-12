/**
 * Wall / obstacle material catalog.
 *
 * IMPORTANT: the attenuation values below are *simulation model defaults*
 * based on real-world measurements, NOT universal values. Real attenuation
 * depends heavily on construction, thickness, moisture, structure and actual
 * material. Users can override the attenuation for any placed wall.
 *
 * Reference data (at ~2.4 / ~5 / ~6.5 GHz):
 *  - NIST 1997 "Electromagnetic Signal Attenuation in Construction Materials"
 *    (measured wall penetration loss; see Wi-Fi Vitae summary, wifivitae.com)
 *  - ibwave "A closer look at attenuation across materials" material-family
 *    measurements (2.4 & 5 GHz)
 *  - USC/Magis Networks material loss measurements (2.3 & 5.25 GHz)
 */

import type { Band } from '@/lib/types'

export interface MaterialDef {
  id: string
  name: string
  /** English + Indonesian label shown in the UI. */
  labelEn: string
  labelId: string
  /** Default attenuation per band in dB. */
  att: Record<Band, number>
  /** Sensible default wall thickness in cm. */
  defaultThicknessCm: number
  /** Colour used on the canvas. */
  color: string
  /** Whether this material blocks RF (false for open space). */
  isOpen: boolean
  /** Per-band attenuation range used to hint a plausible edit range. */
  range: Record<Band, [number, number]>
  notes?: string
}

export const MATERIALS: MaterialDef[] = [
  {
    id: 'concrete',
    name: 'Concrete',
    labelEn: 'Concrete',
    labelId: 'Beton',
    att: { '2.4': 15, '5': 22, '6': 25 },
    defaultThicknessCm: 15,
    color: '#7c8794',
    isOpen: false,
    range: { '2.4': [10, 20], '5': [15, 28], '6': [18, 32] },
    notes: 'Poured concrete ~10–20 cm. NIST measured 15 dB @2.4, 22 dB @5, 25 dB @6.5 for 102 mm.',
  },
  {
    id: 'reinforced-concrete',
    name: 'Reinforced Concrete',
    labelEn: 'Reinforced Concrete',
    labelId: 'Beton Bertulang',
    att: { '2.4': 26, '5': 42, '6': 48 },
    defaultThicknessCm: 20,
    color: '#5b6470',
    isOpen: false,
    range: { '2.4': [20, 32], '5': [35, 55], '6': [40, 63] },
    notes: 'Concrete with steel rebar. NIST measured 31/55/63 dB for 203 mm reinforced concrete; ibwave "heavy concrete" 23/45 dB.',
  },
  {
    id: 'lightweight-brick',
    name: 'Lightweight Brick',
    labelEn: 'Lightweight Brick',
    labelId: 'Bata Ringan',
    att: { '2.4': 8, '5': 12, '6': 14 },
    defaultThicknessCm: 10,
    color: '#c9a06c',
    isOpen: false,
    range: { '2.4': [6, 10], '5': [9, 15], '6': [10, 18] },
    notes: 'AAC / aerated concrete block. Masonry block reference: 11/15/16 dB (NIST).',
  },
  {
    id: 'brick',
    name: 'Brick',
    labelEn: 'Brick',
    labelId: 'Bata Merah',
    att: { '2.4': 8, '5': 15, '6': 17 },
    defaultThicknessCm: 12,
    color: '#c96a4a',
    isOpen: false,
    range: { '2.4': [6, 11], '5': [12, 18], '6': [14, 20] },
    notes: 'Solid fired clay brick. NIST measured 6/15/15 dB; brick-faced masonry 10/32/43 dB.',
  },
  {
    id: 'drywall',
    name: 'Drywall / Gypsum',
    labelEn: 'Drywall / Gypsum',
    labelId: 'Drywall / Gypsum',
    att: { '2.4': 4, '5': 6, '6': 8 },
    defaultThicknessCm: 10,
    color: '#d9d2c0',
    isOpen: false,
    range: { '2.4': [3, 6], '5': [4, 8], '6': [5, 10] },
    notes: 'Gypsum board partition. Single panel ~1 dB, double hollow-core partition 4–10 dB (NIST / ibwave).',
  },
  {
    id: 'wood',
    name: 'Wood',
    labelEn: 'Wood',
    labelId: 'Kayu',
    att: { '2.4': 3, '5': 4, '6': 4 },
    defaultThicknessCm: 4,
    color: '#b08d5f',
    isOpen: false,
    range: { '2.4': [2, 5], '5': [3, 6], '6': [4, 7] },
    notes: 'Solid wood / lumber. NIST measured 3/4/4 dB for 38 mm dry lumber; depends strongly on moisture.',
  },
  {
    id: 'glass',
    name: 'Glass',
    labelEn: 'Glass',
    labelId: 'Kaca',
    att: { '2.4': 2, '5': 3, '6': 4 },
    defaultThicknessCm: 1,
    color: '#9ad8e8',
    isOpen: false,
    range: { '2.4': [1, 4], '5': [1, 6], '6': [1, 7] },
    notes: 'Standard float glass 1–3 dB (NIST: 1/1/1). Low-E / thermopane glass attenuates much more (up to ~30 dB more at 5 GHz).',
  },
  {
    id: 'metal',
    name: 'Metal',
    labelEn: 'Metal',
    labelId: 'Logam',
    att: { '2.4': 20, '5': 25, '6': 30 },
    defaultThicknessCm: 2,
    color: '#9aa7b4',
    isOpen: false,
    range: { '2.4': [15, 30], '5': [20, 35], '6': [25, 40] },
    notes: 'Metal doors, racks, lifts and foil-backed materials. Near-total reflection; effective blockage can exceed 30–60 dB.',
  },
  {
    id: 'open',
    name: 'Open Space',
    labelEn: 'Open Space',
    labelId: 'Ruang Terbuka',
    att: { '2.4': 0, '5': 0, '6': 0 },
    defaultThicknessCm: 1,
    color: '#2fbf71',
    isOpen: true,
    range: { '2.4': [0, 1], '5': [0, 1], '6': [0, 1] },
    notes: 'No attenuation (doorway or open passage).',
  },
]

export const MATERIAL_BY_ID: Record<string, MaterialDef> = Object.fromEntries(
  MATERIALS.map((m) => [m.id, m]),
)

export function getMaterial(id: string): MaterialDef {
  return MATERIAL_BY_ID[id] ?? MATERIAL_BY_ID['drywall']
}

/** Per-band attenuation of a wall for a given band. */
export function wallAttDb(wall: { material: string; att24: number; att5: number; att6: number }, band: Band): number {
  if (wall.material === 'open') return 0
  switch (band) {
    case '2.4':
      return wall.att24
    case '5':
      return wall.att5
    case '6':
      return wall.att6
  }
}
