/**
 * Wi-Fi channel catalogs for the radio editor.
 *
 * 2.4 GHz: 1-13 (common world-wide; 14 excluded).
 * 5 GHz: standard non-overlapping centre channels incl. DFS.
 * 6 GHz: 20 MHz channels 1,5,9,...,233 (U-NII-5..8).
 */

import type { Band } from '@/lib/types'

export function channelOptions(band: Band): number[] {
  if (band === '2.4') return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]
  if (band === '6') return Array.from({ length: 59 }, (_, i) => 1 + i * 4)
  return [
    36, 40, 44, 48, 52, 56, 60, 64, 100, 104, 108, 112, 116, 120, 124, 128, 132,
    136, 140, 144, 149, 153, 157, 161, 165,
  ]
}
