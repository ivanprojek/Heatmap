/**
 * Path-loss models.
 *
 * Units are kept explicit: distances are metres, frequencies are MHz.
 *
 * Free-space path loss (FSPL), d in metres, f in MHz:
 *   FSPL(dB) = 20*log10(d) + 20*log10(f) - 27.55
 * derived from FSPL = (4*pi*d*f/c)^2 with c = 299,792,458 m/s:
 *   20*log10(4*pi*d*f/299792458)
 *   = 20*log10(d) + 20*log10(f) + 20*log10(4*pi) - 20*log10(299792458)
 *   = 20*log10(d) + 20*log10(f) + 21.98 - 169.53
 *   = 20*log10(d) + 20*log10(f) - 147.55   (d in m -> use km form: -147.55 + 60)
 * The classic km/MHz form is 32.44 + 20log10(km) + 20log10(MHz), which is
 * identical when converted to metres.
 */

export const SPEED_OF_LIGHT = 299792458 // m/s

export function fsplDb(dMeters: number, fMhz: number): number {
  if (dMeters <= 0) return 0
  return 20 * Math.log10(dMeters) + 20 * Math.log10(fMhz) - 27.55
}

/**
 * ITU-R P.1238-11 indoor propagation model (frequency/space path-loss
 * component):
 *   PL(dB) = 20*log10(f_MHz) + N*log10(d_m) + Lf(n) - 28
 * where N is the distance power-loss coefficient and Lf(n) the floor
 * penetration loss factor for n floors crossed.
 *
 * N follows the ITU-R P.1238-11 "office" environment (Table 1):
 *   2.4 GHz -> N = 30
 *   5   GHz -> N = 31
 *   6   GHz -> N = 31
 * A value of N=20 would equal free space, which grossly overestimates indoor
 * reach (especially through concrete); the office coefficients above keep the
 * predicted coverage realistic. The multi-wall engine adds wall/floor losses
 * on top.
 */
export const ITU_N_OFFICE_24 = 30
export const ITU_N_OFFICE_5 = 31
export const ITU_N_OFFICE_6 = 31

export function ituDistanceCoefficient(fMhz: number): number {
  if (fMhz < 3000) return ITU_N_OFFICE_24
  if (fMhz < 7000) return ITU_N_OFFICE_5
  return ITU_N_OFFICE_6
}

export function ituIndoorPathLossDb(dMeters: number, fMhz: number, nCoeff?: number): number {
  if (dMeters <= 0) return 0
  const n = nCoeff ?? ituDistanceCoefficient(fMhz)
  return 20 * Math.log10(fMhz) + n * Math.log10(dMeters) - 28
}

export interface PathLossOptions {
  model: 'fspl' | 'itu'
  dMeters: number
  fMhz: number
  wallLossDb: number
  floorLossDb?: number
  clutterLossDb?: number
}

/**
 * Total path loss for a link:
 *   PL = baseline(d,f) + Σ wall attenuation + floor loss + clutter loss
 */
export function pathLossDb(o: PathLossOptions): number {
  const baseline =
    o.model === 'itu'
      ? ituIndoorPathLossDb(o.dMeters, o.fMhz)
      : fsplDb(o.dMeters, o.fMhz)
  const floor = o.floorLossDb ?? 0
  const clutter = o.clutterLossDb ?? 0
  return baseline + o.wallLossDb + floor + clutter
}
