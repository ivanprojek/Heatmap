'use client'

/**
 * View3D — a lightweight 3D inspection view of the current floor.
 *
 * Renders the floor plan in perspective: the heatmap as a coloured surface on
 * the floor, walls / doors / windows as extruded 3D shapes and the APs as
 * vertical markers. Drag to orbit, wheel to zoom. A painter's algorithm with
 * a simple depth sort keeps everything correctly occluded without any 3D
 * library or WebGL dependency.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Box, RotateCw, X } from 'lucide-react'
import type { Project, Wall } from '@/lib/types'
import type { HeatmapGrid } from '@/engine/heatmap/types'
import { classifyCoverage } from '@/engine/heatmap/types'
import { getMaterial } from '@/engine/walls/materials'
import { bandLabel } from '@/engine/rf/receiver'
import { useHeatmapStore } from './heatmapStore'
import {
  CAPACITY_SCALE,
  COVERAGE_COLOR,
  DATARATE_SCALE,
  INTERFERENCE_SCALE,
  RSSI_SCALE,
  SNR_SCALE,
  channelColor,
  scaleRgb,
} from '@/lib/colors'

interface Pt3 {
  x: number
  y: number
  z: number
}

type Face =
  | { kind: 'poly'; pts: Pt3[]; color: string; alpha: number; depth: number }
  | { kind: 'bill'; c: Pt3; r: number; color: string; depth: number }

const AP_COLOR = '#a78bfa'
const FLOOR_COLOR = '#1a2332'
const BORDER_COLOR = 'rgba(100,120,150,0.9)'
const MAX_CELLS = 22000
const ROOM_ALPHA = 0.28

const TYPE_LABEL: Record<string, string> = {
  rssi: 'RSSI',
  snr: 'SNR',
  coverage: 'Coverage',
  channel: 'Channel',
  interference: 'Interference',
  capacity: 'Capacity',
  datarate: 'Data rate',
}

export function View3D() {
  const project = useHeatmapStore((s) => s.project)
  const floorId = useHeatmapStore((s) => s.floorId)
  const band = useHeatmapStore((s) => s.band)
  const type = useHeatmapStore((s) => s.type)
  const grid = useHeatmapStore((s) => s.grid)
  const show3d = useHeatmapStore((s) => s.show3d)
  const setShow3d = useHeatmapStore((s) => s.setShow3d)

  const containerRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const camRef = useRef({ yaw: 0.65, pitch: 52, dist: 1 })
  const dragRef = useRef<{ sx: number; sy: number; yaw: number; pitch: number } | null>(null)
  const [camTick, setCamTick] = useState(0)

  const floor = useMemo(
    () => project?.floors.find((f) => f.id === floorId) ?? null,
    [project, floorId],
  )

  const world = useMemo(() => {
    if (!floor) return null
    const mpp = floor.metersPerPixel || 0.02
    return {
      mpp,
      wm: floor.imageWidth * mpp,
      hm: floor.imageHeight * mpp,
      walls: project!.walls.filter((w) => w.floorId === floorId),
      rooms: project!.rooms.filter((r) => r.floorId === floorId),
      aps: project!.aps.filter((a) => a.floorId === floorId),
      grid: grid && grid.meta.floorId === floorId ? grid : null,
    }
  }, [floor, floorId, project, grid])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShow3d(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [setShow3d])

  const draw = useCallback(() => {
    const container = containerRef.current
    const canvas = canvasRef.current
    if (!container || !canvas || !world) return
    const rect = container.getBoundingClientRect()
    const w = Math.max(1, Math.round(rect.width))
    const h = Math.max(1, Math.round(rect.height))
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr
      canvas.height = h * dpr
    }
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.fillStyle = '#0b1120'
    ctx.fillRect(0, 0, w, h)

    // Orbit camera basis.
    const cam = camRef.current
    const maxDim = Math.max(world.wm, world.hm)
    const D = cam.dist * maxDim
    const tx = world.wm / 2
    const ty = world.hm / 2
    const tz = 1.4
    const p = (cam.pitch * Math.PI) / 180
    const yaw = cam.yaw
    const eye: Pt3 = {
      x: tx + D * Math.cos(p) * Math.sin(yaw),
      y: ty - D * Math.cos(p) * Math.cos(yaw),
      z: tz + D * Math.sin(p),
    }
    const fwd = norm({ x: tx - eye.x, y: ty - eye.y, z: tz - eye.z })
    let right = cross(fwd, { x: 0, y: 0, z: 1 })
    if (len(right) < 1e-4) right = { x: 1, y: 0, z: 0 }
    right = norm(right)
    const up = cross(right, fwd)
    const focal = Math.min(w, h) * 1.6

    const toScreen = (p3: Pt3): { x: number; y: number; z: number } | null => {
      const rx = p3.x - eye.x
      const ry = p3.y - eye.y
      const rz = p3.z - eye.z
      const xc = rx * right.x + ry * right.y + rz * right.z
      const yc = rx * up.x + ry * up.y + rz * up.z
      const zc = rx * fwd.x + ry * fwd.y + rz * fwd.z
      if (zc < 0.5) return null
      return { x: w / 2 + (xc * focal) / zc, y: h / 2 - (yc * focal) / zc, z: zc }
    }

    const faces: Face[] = []

    // Floor plane.
    faces.push({
      kind: 'poly',
      pts: [
        { x: -0.4, y: -0.4, z: -0.02 },
        { x: world.wm + 0.4, y: -0.4, z: -0.02 },
        { x: world.wm + 0.4, y: world.hm + 0.4, z: -0.02 },
        { x: -0.4, y: world.hm + 0.4, z: -0.02 },
      ],
      color: FLOOR_COLOR,
      alpha: 1,
      depth: 0,
    })

    // Room footprints (subtle floor fills).
    for (const room of world.rooms) {
      if (room.vertices.length < 3) continue
      faces.push({
        kind: 'poly',
        pts: room.vertices.map((v) => ({
          x: v.x * world.mpp,
          y: v.y * world.mpp,
          z: 0.04,
        })),
        color: 'rgb(120,140,175)',
        alpha: ROOM_ALPHA,
        depth: 0,
      })
    }

    // Heatmap surface.
    if (world.grid) {
      const g = world.grid
      const { cellSize, width: gw, height: gh, offsetX, offsetY } = g.meta
      const stride = Math.max(1, Math.ceil(Math.sqrt((gw * gh) / MAX_CELLS)))
      for (let row = 0; row < gh; row += stride) {
        for (let col = 0; col < gw; col += stride) {
          const i = row * gw + col
          const rgb = cellColor(g, project!, i)
          if (!rgb) continue
          const x0 = (offsetX + col * cellSize) * world.mpp
          const y0 = (offsetY + row * cellSize) * world.mpp
          const x1 = (offsetX + Math.min(gw, col + stride) * cellSize) * world.mpp
          const y1 = (offsetY + Math.min(gh, row + stride) * cellSize) * world.mpp
          faces.push({
            kind: 'poly',
            pts: [
              { x: x0, y: y0, z: 0.06 },
              { x: x1, y: y0, z: 0.06 },
              { x: x1, y: y1, z: 0.06 },
              { x: x0, y: y1, z: 0.06 },
            ],
            color: `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`,
            alpha: 1,
            depth: 0,
          })
        }
      }
    }

    // Walls (extruded) — doors/windows become cutouts with translucent fills.
    for (const wall of world.walls) {
      if (wall.kind === 'open') continue
      pushWallFaces(faces, wall, world.mpp)
    }

    // AP markers (billboard pins).
    for (const ap of world.aps) {
      faces.push({
        kind: 'bill',
        c: { x: ap.x * world.mpp, y: ap.y * world.mpp, z: ap.heightM + 0.12 },
        r: Math.max(0.18, 0.16 * Math.sqrt(world.wm * world.hm) / 20),
        color: AP_COLOR,
        depth: 0,
      })
    }

    // Project + depth-sort (far first).
    type Drawn = { pts: { x: number; y: number }[]; color: string; alpha: number; depth: number } | { bill: { x: number; y: number }; r: number; color: string; depth: number }
    const drawn: Drawn[] = []
    for (const f of faces) {
      if (f.kind === 'poly') {
        const proj = f.pts.map(toScreen)
        if (proj.some((p) => p === null)) continue
        const pts = proj as { x: number; y: number; z: number }[]
        const depth = pts.reduce((a, p) => a + p.z, 0) / pts.length
        drawn.push({ pts: pts.map((p) => ({ x: p.x, y: p.y })), color: f.color, alpha: f.alpha, depth })
      } else {
        const c = toScreen(f.c)
        if (!c) continue
        drawn.push({ bill: { x: c.x, y: c.y }, r: (f.r * focal) / c.z, color: f.color, depth: c.z })
      }
    }
    drawn.sort((a, b) => b.depth - a.depth)

    for (const d of drawn) {
      if ('bill' in d) {
        ctx.beginPath()
        ctx.arc(d.bill.x, d.bill.y, d.r, 0, Math.PI * 2)
        ctx.fillStyle = d.color
        ctx.fill()
        ctx.strokeStyle = 'rgba(15,23,42,0.8)'
        ctx.lineWidth = 1.5
        ctx.stroke()
        continue
      }
      ctx.beginPath()
      ctx.moveTo(d.pts[0].x, d.pts[0].y)
      for (let i = 1; i < d.pts.length; i++) ctx.lineTo(d.pts[i].x, d.pts[i].y)
      ctx.closePath()
      ctx.fillStyle = d.color
      ctx.globalAlpha = d.alpha
      ctx.fill()
      ctx.strokeStyle = d.color
      ctx.lineWidth = 1
      ctx.globalAlpha = Math.min(1, d.alpha + 0.25)
      ctx.stroke()
      ctx.globalAlpha = 1
    }

    // Floor border frame.
    const frame = [
      { x: 0, y: 0, z: 0 },
      { x: world.wm, y: 0, z: 0 },
      { x: world.wm, y: world.hm, z: 0 },
      { x: 0, y: world.hm, z: 0 },
    ]
    const fp = frame.map(toScreen)
    if (fp.every(Boolean)) {
      ctx.beginPath()
      ctx.moveTo(fp[0]!.x, fp[0]!.y)
      for (let i = 1; i < fp.length; i++) ctx.lineTo(fp[i]!.x, fp[i]!.y)
      ctx.closePath()
      ctx.strokeStyle = BORDER_COLOR
      ctx.lineWidth = 1.5
      ctx.stroke()
    }

    // Screen-space header.
    ctx.fillStyle = 'rgba(15,23,42,0.72)'
    ctx.fillRect(0, 0, w, 34)
    ctx.fillStyle = 'rgba(226,232,240,0.9)'
    ctx.font = '600 12px system-ui, sans-serif'
    ctx.textAlign = 'left'
    ctx.fillText(`${floor?.name ?? 'Floor'} · ${bandLabel(band)} · ${TYPE_LABEL[type] ?? type}`, 12, 22)
    ctx.textAlign = 'right'
    ctx.fillStyle = 'rgba(148,163,184,0.85)'
    ctx.font = '11px system-ui, sans-serif'
    ctx.fillText('Seret: putar · Gulir: zoom', w - 12, 22)
  }, [world, floor, band, type, project])

  useEffect(() => {
    draw()
  }, [draw, camTick])

  useEffect(() => {
    const onResize = () => draw()
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [draw])

  const bump = () => setCamTick((t) => t + 1)

  const onMouseDown = (e: React.MouseEvent) => {
    dragRef.current = { sx: e.clientX, sy: e.clientY, yaw: camRef.current.yaw, pitch: camRef.current.pitch }
  }
  const onMouseMove = (e: React.MouseEvent) => {
    const d = dragRef.current
    if (!d) return
    camRef.current.yaw = d.yaw + (e.clientX - d.sx) * 0.008
    camRef.current.pitch = Math.min(88, Math.max(12, d.pitch - (e.clientY - d.sy) * 0.008))
    bump()
  }
  const onMouseUp = () => {
    dragRef.current = null
  }
  const onWheel = (e: React.WheelEvent) => {
    const factor = e.deltaY > 0 ? 1.12 : 1 / 1.12
    camRef.current.dist = Math.min(8, Math.max(1.05, camRef.current.dist * factor))
    bump()
  }
  const resetView = () => {
    camRef.current = { yaw: 0.65, pitch: 52, dist: 1 }
    bump()
  }

  if (!show3d || !world) {
    return null
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="flex h-full w-full flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-950 shadow-2xl">
        <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-4 py-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <Box className="h-4 w-4 text-violet-400" />
            Tampilan 3D
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={resetView}
              className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-slate-300 transition hover:bg-slate-800"
              title="Reset tampilan"
            >
              <RotateCw className="h-3.5 w-3.5" /> Reset
            </button>
            <button
              onClick={() => setShow3d(false)}
              className="flex h-7 w-7 items-center justify-center rounded-md text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
              title="Tutup (Esc)"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div
          ref={containerRef}
          className="relative min-h-0 flex-1 cursor-grab select-none active:cursor-grabbing"
          onMouseDown={onMouseDown}
          onMouseMove={onMouseMove}
          onMouseUp={onMouseUp}
          onMouseLeave={onMouseUp}
          onWheel={onWheel}
        >
          <canvas ref={canvasRef} className="h-full w-full" />
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t border-slate-800 bg-slate-900 px-3 py-1.5 text-[11px] text-slate-400">
          <span>
            Dinding <span className="mx-0.5 inline-block h-2 w-4 rounded-sm bg-[#7c8794] align-middle" /> Tembok
          </span>
          <span>
            <span className="mx-0.5 inline-block h-2 w-4 rounded-sm bg-amber-300/70 align-middle" /> Pintu
          </span>
          <span>
            <span className="mx-0.5 inline-block h-2 w-4 rounded-sm bg-cyan-300/70 align-middle" /> Jendela
          </span>
          <span>
            <span className="mx-0.5 inline-block h-2 w-2 rounded-full bg-[#a78bfa] align-middle" /> AP
          </span>
          <span className="ml-auto">Seret untuk memutar denah · gulir untuk zoom</span>
        </div>
      </div>
    </div>
  )
}

/** Heatmap cell colour, matching the 2D paint output (or null when empty). */
function cellColor(grid: HeatmapGrid, project: Project, i: number): [number, number, number] | null {
  const { meta } = grid
  switch (meta.type) {
    case 'rssi': {
      const v = grid.rssi[i]
      return Number.isFinite(v) ? scaleRgb(v, RSSI_SCALE) : null
    }
    case 'snr': {
      const v = grid.snr[i]
      return Number.isFinite(v) ? scaleRgb(v, SNR_SCALE) : null
    }
    case 'coverage': {
      const status = classifyCoverage(grid.rssi[i], grid.snr[i], project.requirements)
      return COVERAGE_COLOR[status]
    }
    case 'channel': {
      const c = grid.channel[i]
      return Number.isFinite(c) && c > 0 ? channelColor(c) : null
    }
    case 'interference': {
      const v = grid.interferenceDbm[i]
      return Number.isFinite(v) ? scaleRgb(v, INTERFERENCE_SCALE) : null
    }
    case 'capacity': {
      const v = grid.capacity[i]
      return Number.isFinite(v) ? scaleRgb(v, CAPACITY_SCALE) : null
    }
    case 'datarate': {
      const v = grid.dataRate[i]
      return Number.isFinite(v) ? scaleRgb(v, DATARATE_SCALE) : null
    }
  }
}

/** Add the extruded 3D faces of one wall (with door/window cutouts). */
function pushWallFaces(faces: Face[], wall: Wall, mpp: number): void {
  const half = Math.max(0.05, wall.thicknessCm / 100 / 2)
  const top = Math.max(0.1, wall.heightCm / 100)

  const a = { x: wall.start.x * mpp, y: wall.start.y * mpp }
  const b = { x: wall.end.x * mpp, y: wall.end.y * mpp }
  const dx = b.x - a.x
  const dy = b.y - a.y
  const seg = Math.hypot(dx, dy)
  if (seg < 1e-6) return
  const nx = -dy / seg
  const ny = dx / seg

  // Base quad corners (z = 0), in order A-B-C-D.
  const A = { x: a.x + nx * half, y: a.y + ny * half }
  const B = { x: a.x - nx * half, y: a.y - ny * half }
  const C = { x: b.x - nx * half, y: b.y - ny * half }
  const D = { x: b.x + nx * half, y: b.y + ny * half }

  const mat = getMaterial(wall.material)
  const base = mat.color || '#7c8794'
  const shade = (nz: number) => 0.72 + 0.28 * Math.abs(nz)

  const addSolid = (c0: Pt3, c1: Pt3, c2: Pt3, c3: Pt3) => {
    const e1 = { x: c1.x - c0.x, y: c1.y - c0.y, z: c1.z - c0.z }
    const e2 = { x: c3.x - c0.x, y: c3.y - c0.y, z: c3.z - c0.z }
    const n = cross(e1, e2)
    const nz = len(n) > 0 ? Math.abs(n.z) / len(n) : 0
    const color = shadeRgb(base, shade(nz))
    faces.push({
      kind: 'poly',
      pts: [c0, c1, c2, c3],
      color,
      alpha: 1,
      depth: 0,
    })
  }

  const addPanel = (c0: Pt3, c1: Pt3, c2: Pt3, c3: Pt3, color: string) => {
    faces.push({ kind: 'poly', pts: [c0, c1, c2, c3], color, alpha: 0.55, depth: 0 })
  }

  const at = (p: { x: number; y: number }, z: number): Pt3 => ({ x: p.x, y: p.y, z })

  if (wall.kind === 'door') {
    const doorTop = 2.1
    // Solid lintel above the door opening.
    if (top > doorTop) {
      addSolid(at(A, doorTop), at(B, doorTop), at(B, top), at(A, top))
      addSolid(at(B, doorTop), at(C, doorTop), at(C, top), at(B, top))
      addSolid(at(C, doorTop), at(D, doorTop), at(D, top), at(C, top))
      addSolid(at(D, doorTop), at(A, doorTop), at(A, top), at(D, top))
      addSolid(at(A, doorTop), at(B, doorTop), at(C, doorTop), at(D, doorTop))
    }
    // Door opening: translucent panel.
    addPanel(at(A, 0), at(B, 0), at(B, doorTop), at(A, doorTop), 'rgba(245,158,11,0.75)')
    addPanel(at(B, 0), at(C, 0), at(C, doorTop), at(B, doorTop), 'rgba(245,158,11,0.75)')
    addPanel(at(C, 0), at(D, 0), at(D, doorTop), at(C, doorTop), 'rgba(245,158,11,0.75)')
    addPanel(at(D, 0), at(A, 0), at(A, doorTop), at(D, doorTop), 'rgba(245,158,11,0.75)')
    return
  }

  if (wall.kind === 'window') {
    const winLo = 1.1
    const winHi = 2.05
    const lo = Math.min(winLo, top)
    const hi = Math.min(winHi, top)
    // Solid below the sill.
    addSolid(at(A, 0), at(B, 0), at(B, lo), at(A, lo))
    addSolid(at(B, 0), at(C, 0), at(C, lo), at(B, lo))
    addSolid(at(C, 0), at(D, 0), at(D, lo), at(C, lo))
    addSolid(at(D, 0), at(A, 0), at(A, lo), at(D, lo))
    // Solid above the header.
    if (top > hi) {
      addSolid(at(A, hi), at(B, hi), at(B, top), at(A, top))
      addSolid(at(B, hi), at(C, hi), at(C, top), at(B, top))
      addSolid(at(C, hi), at(D, hi), at(D, top), at(C, top))
      addSolid(at(D, hi), at(A, hi), at(A, top), at(D, top))
      addSolid(at(A, hi), at(B, hi), at(C, hi), at(D, hi))
    }
    // Glass band.
    addPanel(at(A, lo), at(B, lo), at(B, hi), at(A, hi), 'rgba(103,232,249,0.75)')
    addPanel(at(B, lo), at(C, lo), at(C, hi), at(B, hi), 'rgba(103,232,249,0.75)')
    addPanel(at(C, lo), at(D, lo), at(D, hi), at(C, hi), 'rgba(103,232,249,0.75)')
    addPanel(at(D, lo), at(A, lo), at(A, hi), at(D, hi), 'rgba(103,232,249,0.75)')
    return
  }

  // Solid wall / partition.
  addSolid(at(A, 0), at(B, 0), at(B, top), at(A, top))
  addSolid(at(B, 0), at(C, 0), at(C, top), at(B, top))
  addSolid(at(C, 0), at(D, 0), at(D, top), at(C, top))
  addSolid(at(D, 0), at(A, 0), at(A, top), at(D, top))
  addSolid(at(A, top), at(B, top), at(C, top), at(D, top))
}

function shadeRgb(hex: string, factor: number): string {
  const m = hex.replace('#', '')
  const v = parseInt(m.length === 3 ? m.split('').map((c) => c + c).join('') : m, 16)
  const r = Math.min(255, Math.round(((v >> 16) & 255) * factor))
  const g = Math.min(255, Math.round(((v >> 8) & 255) * factor))
  const b = Math.min(255, Math.round((v & 255) * factor))
  return `rgb(${r},${g},${b})`
}

function cross(a: Pt3, b: Pt3): Pt3 {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x }
}
function dot(a: Pt3, b: Pt3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z
}
function len(a: Pt3): number {
  return Math.sqrt(dot(a, a))
}
function norm(a: Pt3): Pt3 {
  const l = len(a) || 1
  return { x: a.x / l, y: a.y / l, z: a.z / l }
}
