'use client'

/**
 * HeatmapCanvas — the interactive planning surface.
 *
 * Renders the floor plan (image + rooms + walls + APs + clients), the computed
 * heatmap overlay, contour lines and an interactive hover inspector. Supports
 * wheel-zoom to cursor, drag-pan, click-to-analyse and the drawing tools
 * (wall/door/window, AP, client, room, measure).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Ap, Band, Client, Point, Project, Room, Wall } from '@/lib/types'
import type { HeatmapGrid } from '@/engine/heatmap/types'
import type { PointAnalysisResult } from '@/engine/coverage/point'
import { classifyCoverage } from '@/engine/heatmap/types'
import { extractContour } from '@/engine/heatmap/contour'
import { dist, distToSegment, pointInPolygon, polygonCentroid, segmentHitsRect, wallRect } from '@/engine/walls/geometry'
import { getMaterial } from '@/engine/walls/materials'
import { bandLabel } from '@/engine/rf/receiver'
import { useHeatmapStore } from './heatmapStore'
import { paintGridInto } from './paint'
import { fmt, fmtDbm, fmtMbps } from '@/lib/format'

interface Props {
  project: Project
  floorId: string
  band: Band
  grid: HeatmapGrid | null
  showContours: boolean
}

const AP_COLOR = '#a78bfa'
const AP_SELECTED = '#fbbf24'
const CLIENT_COLOR = '#22d3ee'
const ENDPOINT_RADIUS = 6

const STATUS_LABEL: Record<string, string> = {
  covered: 'Covered',
  marginal: 'Marginal',
  weak: 'Weak',
  dead: 'Dead',
}

type Editing =
  | { kind: 'wall-end'; wallId: string; end: 'start' | 'end' }
  | { kind: 'selection-move'; startImg: Point; lastDelta: { x: number; y: number } }
  | { kind: 'marquee'; startImg: Point; additive: boolean }

interface HoverState {
  point: Point
  screenX: number
  screenY: number
}

export function HeatmapCanvas({ project, floorId, band, grid, showContours }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const viewRef = useRef({ x: 0, y: 0, scale: 1 })
  const fittedFloorRef = useRef<string | null>(null)
  const dragRef = useRef<{ sx: number; sy: number; ox: number; oy: number; pan: boolean } | null>(null)
  const suppressClickRef = useRef(false)
  const editingRef = useRef<Editing | null>(null)
  const wallPlacedRef = useRef(false)
  const wallPreviewRef = useRef<Point | null>(null)
  const imgRef = useRef<HTMLImageElement | null>(null)
  const paintCacheRef = useRef<{ key: string; canvas: HTMLCanvasElement } | null>(null)

  const [view, setView] = useState({ x: 0, y: 0, scale: 1 })

  const updateView = useCallback((v: { x: number; y: number; scale: number }) => {
    viewRef.current = v
    setView(v)
  }, [])
  const [wallStart, setWallStart] = useState<Point | null>(null)
  const [measure, setMeasure] = useState<{ a: Point; b: Point; m: number } | null>(null)
  const [measureStart, setMeasureStart] = useState<Point | null>(null)
  const [roomPoly, setRoomPoly] = useState<Point[]>([])
  const [hover, setHover] = useState<HoverState | null>(null)
  const [analysis, setAnalysis] = useState<{ result: PointAnalysisResult; x: number; y: number } | null>(null)
  const [marquee, setMarquee] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null)
  const selectedIdsRef = useRef<string[]>([])

  const tool = useHeatmapStore((s) => s.tool)
  const opacity = useHeatmapStore((s) => s.opacity)
  const showGrid = useHeatmapStore((s) => s.showGrid)
  const selectedApId = useHeatmapStore((s) => s.selectedApId)
  const selectedWallId = useHeatmapStore((s) => s.selectedWallId)
  const selectedIds = useHeatmapStore((s) => s.selectedIds)
  const disabledAps = useHeatmapStore((s) => s.disabledAps)
  const gridApOrder = useHeatmapStore((s) => s.gridApOrder)
  const status = useHeatmapStore((s) => s.status)
  const progress = useHeatmapStore((s) => s.progress)
  const analyzePointAt = useHeatmapStore((s) => s.analyzePointAt)
  const selectAp = useHeatmapStore((s) => s.selectAp)
  const selectWall = useHeatmapStore((s) => s.selectWall)
  const selectOnly = useHeatmapStore((s) => s.selectOnly)
  const toggleSelect = useHeatmapStore((s) => s.toggleSelect)
  const setSelectedIds = useHeatmapStore((s) => s.setSelectedIds)
  const clearSelection = useHeatmapStore((s) => s.clearSelection)
  const translateSelection = useHeatmapStore((s) => s.translateSelection)
  const removeSelected = useHeatmapStore((s) => s.removeSelected)
  const updateWall = useHeatmapStore((s) => s.updateWall)
  const addWall = useHeatmapStore((s) => s.addWall)
  const removeWall = useHeatmapStore((s) => s.removeWall)
  const removeAp = useHeatmapStore((s) => s.removeAp)
  const addAp = useHeatmapStore((s) => s.addAp)
  const addClient = useHeatmapStore((s) => s.addClient)
  const addRoom = useHeatmapStore((s) => s.addRoom)

  useEffect(() => {
    selectedIdsRef.current = selectedIds
  }, [selectedIds])

  const prevToolRef = useRef<string>(tool)
  useEffect(() => {
    if (prevToolRef.current !== tool) {
      prevToolRef.current = tool
      setWallStart(null)
      wallPlacedRef.current = false
      wallPreviewRef.current = null
    }
  }, [tool])

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds])

  const floor = useMemo(() => project.floors.find((f) => f.id === floorId) ?? null, [project, floorId])

  const clampScale = useCallback((s: number) => Math.min(2.5, Math.max(0.03, s)), [])

  const fitView = useCallback(() => {
    const container = containerRef.current
    const canvas = canvasRef.current
    if (!container || !canvas || !floor) return
    const rect = container.getBoundingClientRect()
    const pad = 64
    const scale = clampScale(
      Math.min((rect.width - pad) / floor.imageWidth, (rect.height - pad) / floor.imageHeight),
    )
    const x = (rect.width - floor.imageWidth * scale) / 2
    const y = (rect.height - floor.imageHeight * scale) / 2
    updateView({ x, y, scale })
  }, [floor, clampScale, updateView])

  useEffect(() => {
    fittedFloorRef.current = null
  }, [floorId])

  useEffect(() => {
    if (fittedFloorRef.current !== floorId) {
      fittedFloorRef.current = floorId
      fitView()
    }
  }, [fitView, floorId])

  const draw = useCallback(() => {
    const container = containerRef.current
    const canvas = canvasRef.current
    if (!container || !canvas) return
    const rect = container.getBoundingClientRect()
    const w = Math.max(1, Math.round(rect.width))
    const h = Math.max(1, Math.round(rect.height))
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const isDark = window.matchMedia('(prefers-color-scheme: dark)').matches
    const grad = ctx.createLinearGradient(0, 0, w, h)
    grad.addColorStop(0, isDark ? '#0b1220' : '#e8edf5')
    grad.addColorStop(1, isDark ? '#101a30' : '#cdd6e4')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)

    if (!floor) {
      ctx.fillStyle = 'rgba(148,163,184,0.85)'
      ctx.font = '14px system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText('No floor plan — add a floor image from the panel to start.', w / 2, h / 2)
      return
    }

    const { x: ox, y: oy, scale: s } = viewRef.current
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, 0, w, h)
    ctx.clip()
    ctx.translate(ox, oy)
    ctx.scale(s, s)

    // floor image
    const img = imgRef.current
    if (floor.image && img && img.complete && img.naturalWidth > 0) {
      ctx.drawImage(img, 0, 0, floor.imageWidth, floor.imageHeight)
    }

    // rooms
    for (const room of project.rooms.filter((r) => r.floorId === floorId)) {
      if (room.vertices.length < 3) continue
      const isSel = selectedSet.has(room.id)
      ctx.beginPath()
      ctx.moveTo(room.vertices[0].x, room.vertices[0].y)
      for (let i = 1; i < room.vertices.length; i++) ctx.lineTo(room.vertices[i].x, room.vertices[i].y)
      ctx.closePath()
      ctx.fillStyle = isSel ? 'rgba(99,102,241,0.16)' : 'rgba(255,255,255,0.055)'
      ctx.fill()
      ctx.strokeStyle = isSel ? '#818cf8' : isDark ? 'rgba(203,213,225,0.5)' : 'rgba(51,65,85,0.45)'
      ctx.lineWidth = (isSel ? 2 : 1) / s
      ctx.stroke()
      if (room.name) {
        const c = polygonCentroid(room.vertices)
        ctx.fillStyle = isDark ? 'rgba(226,232,240,0.75)' : 'rgba(30,41,59,0.75)'
        ctx.font = `${11 / s}px system-ui, sans-serif`
        ctx.textAlign = 'center'
        ctx.fillText(room.name, c.x, c.y)
      }
    }

    // heatmap overlay
    if (showGrid && grid && grid.meta.floorId === floorId && grid.meta.cellSize > 0) {
      const hiddenSig = [...disabledAps].sort().join(',')
      const key = `${grid.meta.settingsHash}|${hiddenSig}`
      let painted = paintCacheRef.current
      if (!painted || painted.key !== key) {
        const off = document.createElement('canvas')
        off.width = grid.meta.width
        off.height = grid.meta.height
        const octx = off.getContext('2d')
        if (octx) {
          const idata = octx.createImageData(grid.meta.width, grid.meta.height)
          paintGridInto(idata, grid, project)
          octx.putImageData(idata, 0, 0)
        }
        painted = { key, canvas: off }
        paintCacheRef.current = painted
      }
      ctx.globalAlpha = opacity
      ctx.drawImage(painted.canvas, 0, 0, floor.imageWidth, floor.imageHeight)
      ctx.globalAlpha = 1
    }

    // contours
    if (showContours && grid && grid.meta.floorId === floorId) {
      const levels = [project.requirements.minRssi, project.requirements.rssiAcceptable]
      for (const level of levels) {
        const result = extractContour(
          grid.rssi,
          grid.meta.width,
          grid.meta.height,
          grid.meta.cellSize,
          grid.meta.offsetX,
          grid.meta.offsetY,
          level,
        )
        ctx.strokeStyle = isDark ? 'rgba(15,23,42,0.9)' : 'rgba(241,245,249,0.9)'
        ctx.globalAlpha = 0.85
        ctx.lineWidth = 1.4 / s
        for (const poly of result.polylines) {
          if (poly.length < 2) continue
          ctx.beginPath()
          ctx.moveTo(poly[0].x, poly[0].y)
          for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x, poly[i].y)
          ctx.stroke()
        }
        ctx.globalAlpha = 1
      }
    }

    // walls
    for (const wall of project.walls.filter((wr) => wr.floorId === floorId)) {
      drawWallShape(ctx, wall, floor.metersPerPixel, isDark, s, selectedSet.has(wall.id))
    }

    // measure tool overlay — only visible while the measure tool is active
    if (tool === 'measure' && measure) {
      ctx.setLineDash([6 / s, 5 / s])
      ctx.strokeStyle = CLIENT_COLOR
      ctx.lineWidth = 1.6 / s
      ctx.beginPath()
      ctx.moveTo(measure.a.x, measure.a.y)
      ctx.lineTo(measure.b.x, measure.b.y)
      ctx.stroke()
      ctx.setLineDash([])
      const mx = (measure.a.x + measure.b.x) / 2
      const my = (measure.a.y + measure.b.y) / 2
      ctx.fillStyle = CLIENT_COLOR
      ctx.font = `${12 / s}px system-ui, sans-serif`
      ctx.textAlign = 'center'
      ctx.fillText(`${fmt(measure.m, 1)} m`, mx, my - 8 / s)
    }
    if (tool === 'measure' && measureStart && hover) {
      ctx.setLineDash([6 / s, 5 / s])
      ctx.strokeStyle = CLIENT_COLOR
      ctx.lineWidth = 1.6 / s
      ctx.beginPath()
      ctx.moveTo(measureStart.x, measureStart.y)
      ctx.lineTo(hover.point.x, hover.point.y)
      ctx.stroke()
      ctx.setLineDash([])
    }

    // in-progress room polygon
    if (roomPoly.length > 0 && hover) {
      ctx.fillStyle = 'rgba(255,255,255,0.08)'
      ctx.strokeStyle = isDark ? 'rgba(226,232,240,0.85)' : 'rgba(30,41,59,0.7)'
      ctx.lineWidth = 1.4 / s
      ctx.setLineDash([5 / s, 4 / s])
      ctx.beginPath()
      ctx.moveTo(roomPoly[0].x, roomPoly[0].y)
      for (let i = 1; i < roomPoly.length; i++) ctx.lineTo(roomPoly[i].x, roomPoly[i].y)
      ctx.lineTo(hover.point.x, hover.point.y)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
      ctx.setLineDash([])
    }

    // wall tool preview
    if (wallStart && (hover || wallPreviewRef.current)) {
      const end = wallPreviewRef.current ?? (hover ? hover.point : wallStart)
      const half = getMaterial('concrete').defaultThicknessCm / 100 / (floor.metersPerPixel || 0.02) / 2
      const quad = wallRect(wallStart, end, Math.max(0.5, half))
      ctx.fillStyle = 'rgba(148,163,184,0.35)'
      ctx.strokeStyle = 'rgba(226,232,240,0.9)'
      ctx.lineWidth = 1 / s
      ctx.setLineDash([4 / s, 3 / s])
      ctx.beginPath()
      ctx.moveTo(quad[0].x, quad[0].y)
      for (let i = 1; i < quad.length; i++) ctx.lineTo(quad[i].x, quad[i].y)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
      ctx.setLineDash([])
    }
    if (wallStart) {
      ctx.beginPath()
      ctx.arc(wallStart.x, wallStart.y, 5 / s, 0, Math.PI * 2)
      ctx.fillStyle = '#22d3ee'
      ctx.fill()
      ctx.strokeStyle = 'rgba(255,255,255,0.9)'
      ctx.lineWidth = 1.5 / s
      ctx.stroke()
      ctx.fillStyle = 'rgba(34,211,238,0.95)'
      ctx.font = `600 ${10.5 / s}px system-ui, sans-serif`
      ctx.textAlign = 'center'
      ctx.fillText('Start', wallStart.x, wallStart.y - 12 / s)
    }

    // APs
    for (const ap of project.aps.filter((a) => a.floorId === floorId)) {
      drawAp(ctx, ap, isDark, s, selectedSet.has(ap.id), disabledAps.includes(ap.id))
    }

    // clients
    for (const client of project.clients.filter((c) => c.floorId === floorId)) {
      const isSel = selectedSet.has(client.id)
      ctx.fillStyle = CLIENT_COLOR
      ctx.beginPath()
      ctx.arc(client.x, client.y, 4.5 / s, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = isSel ? '#fbbf24' : 'rgba(0,0,0,0.35)'
      ctx.lineWidth = (isSel ? 2.4 : 1) / s
      ctx.stroke()
      if (isSel) {
        ctx.beginPath()
        ctx.arc(client.x, client.y, 9 / s, 0, Math.PI * 2)
        ctx.strokeStyle = 'rgba(251,191,36,0.5)'
        ctx.lineWidth = 1 / s
        ctx.stroke()
      }
      if (client.name) {
        ctx.fillStyle = CLIENT_COLOR
        ctx.font = `${10 / s}px system-ui, sans-serif`
        ctx.textAlign = 'center'
        ctx.fillText(client.name, client.x, client.y + 14 / s)
      }
    }

    // selection box (marquee)
    if (marquee) {
      const { x0, y0, x1, y1 } = marquee
      ctx.fillStyle = 'rgba(99,102,241,0.14)'
      ctx.strokeStyle = '#818cf8'
      ctx.lineWidth = 1.5 / s
      ctx.setLineDash([5 / s, 4 / s])
      ctx.beginPath()
      ctx.rect(x0, y0, x1 - x0, y1 - y0)
      ctx.fill()
      ctx.stroke()
      ctx.setLineDash([])
    }

    ctx.restore()

    // screen-space overlay text
    ctx.textAlign = 'center'
    ctx.font = '12px system-ui, sans-serif'
    ctx.fillStyle = isDark ? 'rgba(148,163,184,0.9)' : 'rgba(51,65,85,0.85)'
    if (status === 'computing') {
      ctx.fillText(`Computing heatmap… ${Math.round(progress * 100)}%`, w / 2, h - 18)
    } else if (!grid && project.aps.filter((a) => a.floorId === floorId).length === 0) {
      ctx.fillText(`No APs on ${bandLabel(band)} — use the AP tool to add one.`, w / 2, h - 18)
    }
    ctx.fillText(
      `${bandLabel(band)} · ${project.aps.filter((a) => a.floorId === floorId).length} AP`,
      14,
      22,
    )
    ctx.textAlign = 'left'
  }, [project, floorId, band, grid, showGrid, showContours, opacity, selectedSet, disabledAps, wallStart, measure, measureStart, roomPoly, hover, status, progress, floor, marquee, tool])

  useEffect(() => {
    if (!floor?.image) {
      imgRef.current = null
      return
    }
    const current = imgRef.current
    if (current && current.src === floor.image) return
    const img = new Image()
    img.onload = () => {
      imgRef.current = img
      draw()
    }
    img.src = floor.image
  }, [floor, draw])

  useEffect(() => {
    draw()
  }, [draw, view])

  useEffect(() => {
    const onResize = () => draw()
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [draw])

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      const target = e.target as Node
      if (!el.contains(target)) return
      e.preventDefault()
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12
      const rect = el.getBoundingClientRect()
      const mx = e.clientX - rect.left
      const my = e.clientY - rect.top
      const cur = viewRef.current
      const next = clampScale(cur.scale * factor)
      const k = next / cur.scale
      updateView({ x: mx - (mx - cur.x) * k, y: my - (my - cur.y) * k, scale: next })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [clampScale, updateView])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      const typing =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)
      if (e.key === 'Escape') {
        setWallStart(null)
        wallPlacedRef.current = false
        wallPreviewRef.current = null
        setMeasureStart(null)
        setRoomPoly([])
        setMarquee(null)
        suppressClickRef.current = false
        editingRef.current = null
      } else if (e.key === 'Enter' && roomPoly.length >= 3) {
        addRoom(roomPoly)
        setRoomPoly([])
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        if (typing) return
        e.preventDefault()
        if (tool === 'select' && selectedIds.length > 0) {
          const step = e.shiftKey ? 10 : 2
          const dx = e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0
          const dy = e.key === 'ArrowDown' ? step : e.key === 'ArrowUp' ? -step : 0
          translateSelection(dx, dy)
        } else {
          const v = viewRef.current
          const pan = e.shiftKey ? 160 : 40
          const dx = e.key === 'ArrowRight' ? pan : e.key === 'ArrowLeft' ? -pan : 0
          const dy = e.key === 'ArrowDown' ? pan : e.key === 'ArrowUp' ? -pan : 0
          updateView({ x: v.x + dx, y: v.y + dy, scale: v.scale })
        }
      } else if ((e.key === 'Backspace' || e.key === 'Delete') && !typing) {
        e.preventDefault()
        if (selectedIds.length > 0) {
          removeSelected()
        } else if (selectedWallId) {
          removeWall(selectedWallId)
          clearSelection()
        } else if (selectedApId) {
          removeAp(selectedApId)
          clearSelection()
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [roomPoly, addRoom, selectedIds, selectedWallId, selectedApId, removeWall, removeAp, clearSelection, removeSelected, translateSelection, tool, updateView])

  const imagePt = (e: { clientX: number; clientY: number }): Point => {
    const rect = containerRef.current?.getBoundingClientRect() ?? { left: 0, top: 0 }
    const v = viewRef.current
    return {
      x: (e.clientX - rect.left - v.x) / v.scale,
      y: (e.clientY - rect.top - v.y) / v.scale,
    }
  }

  const hitTestAp = (p: Point): Ap | undefined => {
    const s = viewRef.current.scale
    const tol = 12 / s
    return project.aps.find((ap) => {
      if (ap.floorId !== floorId) return false
      const dx = ap.x - p.x
      const dy = ap.y - p.y
      return dx * dx + dy * dy < tol * tol
    })
  }

  const hitTestWall = (p: Point): Wall | undefined => {
    if (!floor) return undefined
    const s = viewRef.current.scale
    const tol = 6 / s
    for (const wall of project.walls) {
      if (wall.floorId !== floorId) continue
      const halfPx = Math.max(0.5, wall.thicknessCm / 100 / (floor.metersPerPixel || 0.02) / 2)
      const quad = wallRect(wall.start, wall.end, halfPx)
      if (pointInPolygon(p, quad)) return wall
      if (dist(p, wall.start) < tol || dist(p, wall.end) < tol) return wall
      const d = distToSegment(p, wall.start, wall.end)
      if (d < tol + halfPx) return wall
    }
    return undefined
  }

  const hitTestClient = (p: Point): Client | undefined => {
    const s = viewRef.current.scale
    const tol = 10 / s
    return project.clients.find((c) => {
      if (c.floorId !== floorId) return false
      const dx = c.x - p.x
      const dy = c.y - p.y
      return dx * dx + dy * dy < tol * tol
    })
  }

  const hitTestRoom = (p: Point): Room | undefined => {
    for (const room of project.rooms) {
      if (room.floorId !== floorId || room.vertices.length < 3) continue
      if (pointInPolygon(p, room.vertices)) return room
    }
    return undefined
  }

  /** Snap a point to the nearest existing wall endpoint on this floor (no gaps). */
  const snapWallPoint = (p: Point): Point => {
    const s = viewRef.current.scale
    const tol = 10 / s
    const tol2 = tol * tol
    let best: Point | null = null
    let bestD = tol2
    for (const wall of project.walls) {
      if (wall.floorId !== floorId) continue
      const d1 = (wall.start.x - p.x) * (wall.start.x - p.x) + (wall.start.y - p.y) * (wall.start.y - p.y)
      if (d1 <= bestD) {
        bestD = d1
        best = wall.start
      }
      const d2 = (wall.end.x - p.x) * (wall.end.x - p.x) + (wall.end.y - p.y) * (wall.end.y - p.y)
      if (d2 <= bestD) {
        bestD = d2
        best = wall.end
      }
    }
    return best ?? p
  }

  type HitKind = 'ap' | 'wall' | 'client' | 'room'
  const hitTestObject = (p: Point): { id: string; kind: HitKind } | null => {
    const ap = hitTestAp(p)
    if (ap) return { id: ap.id, kind: 'ap' }
    const wall = hitTestWall(p)
    if (wall) return { id: wall.id, kind: 'wall' }
    const client = hitTestClient(p)
    if (client) return { id: client.id, kind: 'client' }
    const room = hitTestRoom(p)
    if (room) return { id: room.id, kind: 'room' }
    return null
  }

  const objectsInBox = (box: { x0: number; y0: number; x1: number; y1: number }): string[] => {
    const ids: string[] = []
    const inside = (p: Point) => p.x >= box.x0 && p.x <= box.x1 && p.y >= box.y0 && p.y <= box.y1
    const wallHitsBox = (start: Point, end: Point) => {
      if (inside(start) || inside(end)) return true
      const mid = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 }
      if (inside(mid)) return true
      const rect = [
        { x: box.x0, y: box.y0 },
        { x: box.x1, y: box.y0 },
        { x: box.x1, y: box.y1 },
        { x: box.x0, y: box.y1 },
      ]
      return segmentHitsRect(start, end, rect)
    }
    for (const ap of project.aps) if (ap.floorId === floorId && inside(ap)) ids.push(ap.id)
    for (const wall of project.walls) if (wall.floorId === floorId && wallHitsBox(wall.start, wall.end)) ids.push(wall.id)
    for (const client of project.clients) if (client.floorId === floorId && inside(client)) ids.push(client.id)
    for (const room of project.rooms) {
      if (room.floorId !== floorId || room.vertices.length < 3) continue
      if (room.vertices.some(inside) || inside(polygonCentroid(room.vertices))) ids.push(room.id)
    }
    return ids
  }

  const onMouseDown = (e: React.MouseEvent) => {
    const img = imagePt(e)
    suppressClickRef.current = false
    dragRef.current = {
      sx: e.clientX,
      sy: e.clientY,
      ox: viewRef.current.x,
      oy: viewRef.current.y,
      pan: tool === 'pan' || e.button === 1,
    }

    if (tool === 'pan' || e.button === 1) return

    if (tool === 'select') {
      if (selectedSet.size === 1) {
        const selWall = project.walls.find((wr) => wr.id === selectedWallId && wr.floorId === floorId)
        if (selWall) {
          const s = viewRef.current.scale
          const tol = 10 / s
          if (dist(img, selWall.start) < tol) {
            e.preventDefault()
            editingRef.current = { kind: 'wall-end', wallId: selWall.id, end: 'start' }
            suppressClickRef.current = true
            return
          }
          if (dist(img, selWall.end) < tol) {
            e.preventDefault()
            editingRef.current = { kind: 'wall-end', wallId: selWall.id, end: 'end' }
            suppressClickRef.current = true
            return
          }
        }
      }

      const hit = hitTestObject(img)
      if (hit) {
        e.preventDefault()
        if (e.shiftKey) {
          toggleSelect(hit.id)
        } else if (!selectedSet.has(hit.id)) {
          if (hit.kind === 'ap') selectAp(hit.id)
          else if (hit.kind === 'wall') selectWall(hit.id)
          else selectOnly(hit.id)
        }
        if (useHeatmapStore.getState().selectedIds.includes(hit.id)) {
          editingRef.current = { kind: 'selection-move', startImg: img, lastDelta: { x: 0, y: 0 } }
          suppressClickRef.current = true
        }
        return
      }

      const additive = e.shiftKey
      if (!additive) clearSelection()
      editingRef.current = { kind: 'marquee', startImg: img, additive }
      return
    }

    if (tool === 'wall' || tool === 'door' || tool === 'window') {
      if (!wallStart) {
        setWallStart(snapWallPoint(img))
        wallPlacedRef.current = false
      }
    } else if (tool === 'room') {
      setRoomPoly((pts) => [...pts, img])
    } else if (tool === 'measure') {
      if (measureStart) {
        const m = dist(measureStart, img) * (floor?.metersPerPixel ?? 0.02)
        setMeasure({ a: measureStart, b: img, m })
        setMeasureStart(null)
      } else {
        setMeasureStart(img)
      }
    }
  }

  const onMouseMove = (e: React.MouseEvent) => {
    const img = imagePt(e)
    setHover({ point: img, screenX: e.clientX, screenY: e.clientY })

    const drag = dragRef.current
    if (drag && drag.pan) {
      updateView({ x: drag.ox + (e.clientX - drag.sx), y: drag.oy + (e.clientY - drag.sy), scale: viewRef.current.scale })
      return
    }

    const ed = editingRef.current
    if (ed) {
      if (ed.kind === 'selection-move') {
        const delta = { x: img.x - ed.startImg.x, y: img.y - ed.startImg.y }
        const step = { x: delta.x - ed.lastDelta.x, y: delta.y - ed.lastDelta.y }
        if (step.x !== 0 || step.y !== 0) {
          translateSelection(step.x, step.y)
          ed.lastDelta = delta
        }
      } else if (ed.kind === 'marquee') {
        setMarquee({
          x0: Math.min(ed.startImg.x, img.x),
          y0: Math.min(ed.startImg.y, img.y),
          x1: Math.max(ed.startImg.x, img.x),
          y1: Math.max(ed.startImg.y, img.y),
        })
      } else if (ed.kind === 'wall-end') {
        const snapped = snapWallPoint(img)
        updateWall(ed.wallId, ed.end === 'start' ? { start: snapped } : { end: snapped })
      }
      return
    }

    if (tool === 'wall' || tool === 'door' || tool === 'window') {
      wallPreviewRef.current = wallStart ? snapWallPoint(img) : null
    }
  }

  const onMouseUp = (e: React.MouseEvent) => {
    const wasDragging =
      dragRef.current !== null && (Math.abs(e.clientX - dragRef.current.sx) > 3 || Math.abs(e.clientY - dragRef.current.sy) > 3)
    if (wasDragging) suppressClickRef.current = true
    dragRef.current = null

    const ed = editingRef.current
    if (ed) {
      if (ed.kind === 'marquee') {
        const img = imagePt(e)
        const moved =
          Math.abs(img.x - ed.startImg.x) * viewRef.current.scale > 3 ||
          Math.abs(img.y - ed.startImg.y) * viewRef.current.scale > 3
        if (moved) {
          const found = objectsInBox({
            x0: Math.min(ed.startImg.x, img.x),
            y0: Math.min(ed.startImg.y, img.y),
            x1: Math.max(ed.startImg.x, img.x),
            y1: Math.max(ed.startImg.y, img.y),
          })
          if (ed.additive) {
            const merged = [...selectedIdsRef.current]
            for (const id of found) if (!merged.includes(id)) merged.push(id)
            setSelectedIds(merged)
          } else {
            setSelectedIds(found)
          }
          suppressClickRef.current = true
        }
        setMarquee(null)
      }
      editingRef.current = null
      return
    }

    if (tool === 'wall' || tool === 'door' || tool === 'window') {
      if (wallStart) {
        const img = snapWallPoint(imagePt(e))
        if (wallPlacedRef.current) {
          if (dist(wallStart, img) > 3) addWall({ start: wallStart, end: img, kind: tool })
          setWallStart(null)
          wallPlacedRef.current = false
        } else if (wasDragging && dist(wallStart, img) > 3) {
          addWall({ start: wallStart, end: img, kind: tool })
          setWallStart(null)
        } else {
          wallPlacedRef.current = true
        }
        wallPreviewRef.current = null
      }
    }
  }

  const onClick = (e: React.MouseEvent) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false
      return
    }
    const img = imagePt(e)
    if (tool === 'select') {
      const result = analyzePointAt(img.x, img.y)
      if (result) setAnalysis({ result, x: e.clientX, y: e.clientY })
    } else if (tool === 'ap') {
      addAp(img.x, img.y)
    } else if (tool === 'client') {
      addClient(img.x, img.y)
    }
  }

  const onDoubleClick = () => {
    if (tool === 'room' && roomPoly.length >= 3) {
      addRoom(roomPoly)
      setRoomPoly([])
    }
  }

  const hoverInfo = useMemo(() => {
    if (!hover || !grid || grid.meta.floorId !== floorId) return null
    const meta = grid.meta
    const cx = Math.floor((hover.point.x - meta.offsetX) / meta.cellSize)
    const cy = Math.floor((hover.point.y - meta.offsetY) / meta.cellSize)
    if (cx < 0 || cy < 0 || cx >= meta.width || cy >= meta.height) return null
    const idx = cy * meta.width + cx
    const rssi = grid.rssi[idx]
    if (!Number.isFinite(rssi)) return null
    const snr = grid.snr[idx]
    const apIdx = grid.bestApIndex[idx]
    const apId = apIdx >= 0 ? gridApOrder[apIdx] : undefined
    const ap = apId ? project.aps.find((a) => a.id === apId) : undefined
    const status = classifyCoverage(rssi, snr, project.requirements)
    const dataRate = grid.dataRate[idx]
    return {
      rssi,
      snr,
      dataRate: Number.isFinite(dataRate) ? dataRate : null,
      ap,
      status,
    }
  }, [hover, grid, floorId, project, gridApOrder])

  const showTooltip = tool === 'select' && hoverInfo !== null && hover !== null

  return (
    <div ref={containerRef} className="relative h-full w-full overflow-hidden">
      <canvas
        ref={canvasRef}
        className="absolute inset-0 h-full w-full"
        onMouseDown={onMouseDown}
        onMouseMove={onMouseMove}
        onMouseUp={onMouseUp}
        onClick={onClick}
        onDoubleClick={onDoubleClick}
        onMouseLeave={() => setHover(null)}
      />
      {showTooltip && hover && (
        <div
          className="pointer-events-none absolute z-20 rounded-md border border-slate-700 bg-slate-900/90 px-2.5 py-1.5 text-[11px] leading-4 text-slate-100 shadow-lg"
          style={{
            left: Math.min(hover.screenX + 14, window.innerWidth - 220),
            top: hover.screenY - 8,
          }}
        >
          <div className="flex items-center gap-2">
            <span className={`inline-block h-2 w-2 rounded-full ${statusDot(hoverInfo.status)}`} />
            <span className="font-semibold">{STATUS_LABEL[hoverInfo.status]}</span>
          </div>
          <div>
            RSSI <span className="font-mono text-cyan-300">{fmtDbm(hoverInfo.rssi)}</span> · SNR{' '}
            <span className="font-mono text-emerald-300">{fmt(hoverInfo.snr, 0)} dB</span>
          </div>
          {hoverInfo.ap && (
            <div>
              <span className="text-slate-400">AP </span>
              <span className="font-mono text-violet-300">{hoverInfo.ap.name}</span>
            </div>
          )}
          {hoverInfo.dataRate !== null && (
            <div className="text-slate-400">{fmtMbps(hoverInfo.dataRate)}</div>
          )}
        </div>
      )}
      {analysis && (
        <div
          className="absolute z-30 w-64 rounded-md border border-slate-600 bg-slate-800/95 px-3 py-2 text-xs text-slate-200 shadow-xl"
          style={{
            left: Math.min(analysis.x + 14, window.innerWidth - 280),
            top: Math.min(analysis.y + 14, window.innerHeight - 260),
          }}
        >
          <div className="mb-1 flex items-center justify-between">
            <div className="font-semibold text-slate-100">Signal analysis</div>
            <button
              onClick={() => setAnalysis(null)}
              className="rounded px-1 text-slate-500 hover:bg-slate-700 hover:text-slate-200"
            >
              ✕
            </button>
          </div>
          <div className="grid grid-cols-2 gap-x-2 gap-y-0.5">
            <span className="text-slate-400">Best AP</span>
            <span className="text-right font-mono text-violet-300">{analysis.result.best.apName}</span>
            <span className="text-slate-400">RSSI</span>
            <span className="text-right font-mono text-cyan-300">{fmtDbm(analysis.result.best.rssi)}</span>
            <span className="text-slate-400">SNR</span>
            <span className="text-right font-mono text-emerald-300">{fmt(analysis.result.best.snr, 1)} dB</span>
            <span className="text-slate-400">Data rate</span>
            <span className="text-right font-mono text-amber-300">{fmtMbps(analysis.result.best.dataRateMbps)}</span>
            <span className="text-slate-400">Distance</span>
            <span className="text-right font-mono text-slate-300">{fmt(analysis.result.best.distanceM, 1)} m</span>
            <span className="text-slate-400">Channel</span>
            <span className="text-right font-mono text-slate-300">
              {analysis.result.best.channel} ({analysis.result.best.channelWidth} MHz)
            </span>
            <span className="text-slate-400">Status</span>
            <span className="text-right font-medium">{STATUS_LABEL[analysis.result.coverageStatus]}</span>
          </div>
        </div>
      )}
    </div>
  )
}

function statusDot(status: string): string {
  switch (status) {
    case 'covered':
      return 'bg-emerald-400'
    case 'marginal':
      return 'bg-yellow-300'
    case 'weak':
      return 'bg-orange-400'
    default:
      return 'bg-red-400'
  }
}

function drawWallShape(
  ctx: CanvasRenderingContext2D,
  wall: Wall,
  metersPerPixel: number,
  isDark: boolean,
  s: number,
  selected: boolean,
): void {
  const halfPx = Math.max(0.5, wall.thicknessCm / 100 / (metersPerPixel || 0.02) / 2)
  const quad = wallRect(wall.start, wall.end, halfPx)
  const mat = getMaterial(wall.material)
  const color = mat.color || '#7c8794'

  if (wall.kind === 'open') {
    ctx.strokeStyle = isDark ? 'rgba(47,191,113,0.7)' : 'rgba(13,148,80,0.7)'
    ctx.lineWidth = 1 / s
    ctx.setLineDash([4 / s, 4 / s])
    ctx.beginPath()
    ctx.moveTo(wall.start.x, wall.start.y)
    ctx.lineTo(wall.end.x, wall.end.y)
    ctx.stroke()
    ctx.setLineDash([])
    return
  }

  const alpha = wall.kind === 'door' || wall.kind === 'window' ? 0.55 : 0.92
  ctx.globalAlpha = alpha
  ctx.fillStyle = color
  ctx.strokeStyle = isDark ? 'rgba(15,23,42,0.6)' : 'rgba(255,255,255,0.6)'
  ctx.lineWidth = 1 / s
  ctx.beginPath()
  ctx.moveTo(quad[0].x, quad[0].y)
  for (let i = 1; i < quad.length; i++) ctx.lineTo(quad[i].x, quad[i].y)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.globalAlpha = 1

  if (wall.kind === 'window') {
    ctx.strokeStyle = '#22d3ee'
    ctx.lineWidth = 2 / s
    ctx.beginPath()
    ctx.moveTo(wall.start.x, wall.start.y)
    ctx.lineTo(wall.end.x, wall.end.y)
    ctx.stroke()
  } else if (wall.kind === 'door') {
    ctx.strokeStyle = '#f59e0b'
    ctx.lineWidth = 2 / s
    ctx.setLineDash([4 / s, 3 / s])
    ctx.beginPath()
    ctx.moveTo(wall.start.x, wall.start.y)
    ctx.lineTo(wall.end.x, wall.end.y)
    ctx.stroke()
    ctx.setLineDash([])
  }

  if (selected) {
    ctx.strokeStyle = '#fbbf24'
    ctx.lineWidth = 2.2 / s
    ctx.beginPath()
    ctx.moveTo(quad[0].x, quad[0].y)
    for (let i = 1; i < quad.length; i++) ctx.lineTo(quad[i].x, quad[i].y)
    ctx.closePath()
    ctx.stroke()

    ctx.fillStyle = '#fbbf24'
    for (const p of [wall.start, wall.end]) {
      ctx.beginPath()
      ctx.arc(p.x, p.y, ENDPOINT_RADIUS / s, 0, Math.PI * 2)
      ctx.fill()
    }
  }
}

function drawAp(
  ctx: CanvasRenderingContext2D,
  ap: Ap,
  isDark: boolean,
  s: number,
  selected: boolean,
  disabled: boolean,
): void {
  ctx.save()
  ctx.globalAlpha = disabled ? 0.35 : 1
  const r = 8 / s
  const color = selected ? AP_SELECTED : AP_COLOR

  ctx.beginPath()
  ctx.arc(ap.x, ap.y, r + 3 / s, 0, Math.PI * 2)
  ctx.fillStyle = selected ? 'rgba(251,191,36,0.25)' : 'rgba(167,139,250,0.2)'
  ctx.fill()

  ctx.beginPath()
  ctx.arc(ap.x, ap.y, r, 0, Math.PI * 2)
  ctx.fillStyle = '#1e293b'
  ctx.fill()
  ctx.strokeStyle = color
  ctx.lineWidth = 2 / s
  ctx.stroke()

  // rotation notch (radio pattern direction)
  ctx.strokeStyle = color
  ctx.lineWidth = 2 / s
  ctx.beginPath()
  const rad = ((ap.rotation ?? 0) * Math.PI) / 180
  ctx.moveTo(ap.x, ap.y)
  ctx.lineTo(ap.x + Math.cos(rad) * (r + 4 / s), ap.y + Math.sin(rad) * (r + 4 / s))
  ctx.stroke()

  if (ap.name) {
    ctx.fillStyle = selected ? AP_SELECTED : isDark ? 'rgba(226,232,240,0.9)' : 'rgba(30,41,59,0.9)'
    ctx.font = `600 ${11 / s}px system-ui, sans-serif`
    ctx.textAlign = 'center'
    ctx.fillText(ap.name, ap.x, ap.y + r + 16 / s)
  }
  ctx.restore()
}
