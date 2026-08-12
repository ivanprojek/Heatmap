/**
 * Number / unit formatting helpers used across the planner UI.
 */

const MISSING = '—'

export function fmt(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return MISSING
  return value.toFixed(digits)
}

export function fmtDb(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return MISSING
  return `${value.toFixed(digits)} dB`
}

export function fmtDbm(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return MISSING
  return `${value.toFixed(digits)} dBm`
}

export function fmtMeters(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return MISSING
  return `${value.toFixed(digits)} m`
}

/** `value` is a percentage number (0..100). */
export function fmtPct(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return MISSING
  return `${value.toFixed(digits)}%`
}

export function fmtMbps(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return MISSING
  const digits = value >= 10 ? 0 : 1
  return `${value.toFixed(digits)} Mbps`
}

export function fmtDate(ts: number): string {
  return new Date(ts).toLocaleString()
}

export function fmtArea(m2: number | null | undefined): string {
  if (m2 === null || m2 === undefined || !Number.isFinite(m2)) return MISSING
  if (m2 < 1) return '<1 m²'
  if (m2 < 100) return `${m2.toFixed(1)} m²`
  return `${Math.round(m2).toLocaleString()} m²`
}

export function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v))
}
