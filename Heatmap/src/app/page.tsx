'use client'

/**
 * Planner main page — Hamina-style layout.
 *
 * Top toolbar (tools, band, view, opacity), left panel (floors / APs /
 * clients / rooms), centre canvas, right panel (properties, legend, coverage
 * report, export).
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  AppWindow,
  Box,
  Circle,
  Crosshair,
  DoorOpen,
  Download,
  Eye,
  EyeOff,
  FolderOpen,
  Hand,
  Layers,
  Minus,
  MousePointer2,
  Plus,
  Printer,
  Ruler,
  Smartphone,
  Square,
  Trash2,
  Upload,
  Wifi,
  X,
} from 'lucide-react'
import type { Band, HeatmapType, Quality, ToolId } from '@/lib/types'
import { ProjectLibrary } from '@/features/projects/ProjectLibrary'
import { GuideButton } from '@/features/guide/GuideModal'
import { HeatmapCanvas } from '@/features/heatmap/HeatmapCanvas'
import { View3D } from '@/features/heatmap/View3D'
import { useHeatmapStore } from '@/features/heatmap/heatmapStore'
import { scaleForHeatmapType } from '@/lib/colors'
import { getMaterial, MATERIALS } from '@/engine/walls/materials'
import { AP_PROFILES, getProfile } from '@/engine/ap/profiles'
import { CHANNELS_BY_BAND } from '@/engine/rf/bands'
import { bandLabel } from '@/engine/rf/receiver'
import { COVERAGE_STANDARDS, COVERAGE_TIERS, coverageStandardForId, coverageStandardForManufacturer, type TierSpec } from '@/engine/rf/sensitivity'
import { fmt, fmtPct } from '@/lib/format'

const TYPE_OPTIONS: { value: HeatmapType; label: string }[] = [
  { value: 'rssi', label: 'RSSI' },
  { value: 'snr', label: 'SNR' },
  { value: 'coverage', label: 'Coverage' },
  { value: 'channel', label: 'Channel' },
  { value: 'interference', label: 'Interference' },
  { value: 'capacity', label: 'Capacity' },
  { value: 'datarate', label: 'Data rate' },
]

const QUALITY_OPTIONS: { value: Quality; label: string }[] = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
]

const TOOLS: { id: ToolId; label: string; Icon: typeof MousePointer2 }[] = [
  { id: 'select', label: 'Select', Icon: MousePointer2 },
  { id: 'pan', label: 'Pan', Icon: Hand },
  { id: 'wall', label: 'Wall', Icon: Square },
  { id: 'door', label: 'Door', Icon: DoorOpen },
  { id: 'window', label: 'Window', Icon: AppWindow },
  { id: 'room', label: 'Room', Icon: Circle },
  { id: 'ap', label: 'Add AP', Icon: Wifi },
  { id: 'client', label: 'Client', Icon: Smartphone },
  { id: 'measure', label: 'Measure', Icon: Ruler },
]

const BAND_TABS: Band[] = ['2.4', '5', '6']

function dominantBrand(aps: { profileId: string }[]): string {
  const counts = new Map<string, number>()
  for (const ap of aps) {
    const m = getProfile(ap.profileId).manufacturer
    counts.set(m, (counts.get(m) ?? 0) + 1)
  }
  let best = ''
  let bestCount = 0
  for (const [m, c] of counts) {
    if (c > bestCount) {
      best = m
      bestCount = c
    }
  }
  return best
}

export default function Page() {
  const project = useHeatmapStore((s) => s.project)
  const restoreSession = useHeatmapStore((s) => s.restoreSession)
  const loadProjects = useHeatmapStore((s) => s.loadProjects)

  useEffect(() => {
    void restoreSession()
    void loadProjects()
  }, [restoreSession, loadProjects])

  if (!project) {
    return <ProjectLibrary />
  }

  return <Planner />
}

function Planner() {
  const project = useHeatmapStore((s) => s.project)
  const show3d = useHeatmapStore((s) => s.show3d)
  const mainRef = useRef<HTMLDivElement | null>(null)

  if (!project) return null

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-slate-100 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <Toolbar />
      <div className="flex min-h-0 flex-1">
        <LeftPanel />
        <main ref={mainRef} className="relative min-w-0 flex-1">
          <CanvasArea />
        </main>
        <RightPanel />
      </div>
      <ApSpecDialog />
      <View3D key={show3d ? 'open' : 'closed'} />
    </div>
  )
}

function Toolbar() {
  const project = useHeatmapStore((s) => s.project)
  const tool = useHeatmapStore((s) => s.tool)
  const band = useHeatmapStore((s) => s.band)
  const type = useHeatmapStore((s) => s.type)
  const quality = useHeatmapStore((s) => s.quality)
  const showGrid = useHeatmapStore((s) => s.showGrid)
  const showContours = useHeatmapStore((s) => s.showContours)
  const show3d = useHeatmapStore((s) => s.show3d)
  const opacity = useHeatmapStore((s) => s.opacity)
  const status = useHeatmapStore((s) => s.status)
  const setTool = useHeatmapStore((s) => s.setTool)
  const setBand = useHeatmapStore((s) => s.setBand)
  const setType = useHeatmapStore((s) => s.setType)
  const setQuality = useHeatmapStore((s) => s.setQuality)
  const setShowGrid = useHeatmapStore((s) => s.setShowGrid)
  const setShowContours = useHeatmapStore((s) => s.setShowContours)
  const setShow3d = useHeatmapStore((s) => s.setShow3d)
  const setOpacity = useHeatmapStore((s) => s.setOpacity)
  const setProject = useHeatmapStore((s) => s.setProject)

  return (
    <header className="flex h-12 shrink-0 items-center gap-2 overflow-x-auto border-b border-slate-200 bg-white px-3 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center gap-1.5 pr-2">
        <Crosshair className="h-4 w-4 text-violet-500" />
        <span className="text-sm font-bold tracking-tight">WiFi Heatmap</span>
      </div>
      <button
        onClick={() => setProject(null)}
        className="flex items-center gap-1 rounded-md px-2 py-1 text-xs text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
        title="Project library"
      >
        <FolderOpen className="h-3.5 w-3.5" />
        <span className="max-w-40 truncate">{project?.name}</span>
      </button>
      <GuideButton />

      <div className="mx-1 h-6 w-px bg-slate-200 dark:bg-slate-700" />

      <div className="flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
        {TOOLS.map(({ id, label, Icon }) => (
          <button
            key={id}
            onClick={() => setTool(id)}
            className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
              tool === id
                ? 'bg-white text-violet-600 shadow-sm dark:bg-slate-700 dark:text-violet-300'
                : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
            title={label}
          >
            <Icon className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">{label}</span>
          </button>
        ))}
      </div>

      <div className="mx-1 h-6 w-px bg-slate-200 dark:bg-slate-700" />

      <div className="flex items-center gap-0.5">
        {BAND_TABS.map((b) => (
          <button
            key={b}
            onClick={() => setBand(b)}
            className={`rounded-md px-2 py-1 text-[11px] font-semibold ${
              band === b ? 'bg-violet-600 text-white' : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {bandLabel(b)}
          </button>
        ))}
      </div>

      <select
        value={type}
        onChange={(e) => setType(e.target.value as HeatmapType)}
        className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-800"
      >
        {TYPE_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>

      <select
        value={quality}
        onChange={(e) => setQuality(e.target.value as Quality)}
        className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-800"
        title="Resolution"
      >
        {QUALITY_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label} res
          </option>
        ))}
      </select>

      <button
        onClick={() => setShowGrid(!showGrid)}
        className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium ${
          showGrid ? 'bg-violet-600 text-white' : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
        }`}
        title="Toggle heatmap overlay"
      >
        {showGrid ? <Layers className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
        Heatmap
      </button>

      <button
        onClick={() => setShowContours(!showContours)}
        className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium ${
          showContours ? 'bg-slate-800 text-white dark:bg-slate-600' : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
        }`}
        title="Toggle contour lines"
      >
        <Minus className="h-3.5 w-3.5" />
        Contours
      </button>

      <button
        onClick={() => setShow3d(!show3d)}
        className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium ${
          show3d ? 'bg-violet-600 text-white' : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
        }`}
        title="Open the 3D view"
      >
        <Box className="h-3.5 w-3.5" />
        3D
      </button>

      <div className="flex items-center gap-1.5 px-1" title="Heatmap opacity">
        <Eye className="h-3.5 w-3.5 text-slate-400" />
        <input
          type="range"
          min={0.2}
          max={1}
          step={0.05}
          value={opacity}
          onChange={(e) => setOpacity(parseFloat(e.target.value))}
          className="w-24"
        />
      </div>

      <div className="mx-1 h-6 w-px bg-slate-200 dark:bg-slate-700" />

      {status === 'computing' && (
        <span className="flex items-center gap-1.5 text-[11px] text-amber-600 dark:text-amber-400">
          <span className="h-3 w-3 animate-spin rounded-full border-2 border-amber-500 border-t-transparent" />
          Computing…
        </span>
      )}
      <div className="flex-1" />
    </header>
  )
}

function CanvasArea() {
  const project = useHeatmapStore((s) => s.project)
  const floorId = useHeatmapStore((s) => s.floorId)
  const band = useHeatmapStore((s) => s.band)
  const grid = useHeatmapStore((s) => s.grid)
  const showContours = useHeatmapStore((s) => s.showContours)
  const addFloor = useHeatmapStore((s) => s.addFloor)
  const floors = project?.floors ?? []
  const fileRef = useRef<HTMLInputElement | null>(null)

  const onFile = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0]
      e.target.value = ''
      if (!file) return
      const reader = new FileReader()
      reader.onload = () => {
        if (typeof reader.result === 'string') void addFloor(reader.result, file.name.replace(/\.[^.]+$/, ''))
      }
      reader.readAsDataURL(file)
    },
    [addFloor],
  )

  if (floors.length === 0) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="flex flex-col items-center gap-3 text-center">
          <Upload className="h-10 w-10 text-slate-400" />
          <div className="text-sm text-slate-500">
            Start by adding a floor plan image (PNG or JPG).
          </div>
          <button
            onClick={() => fileRef.current?.click()}
            className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-700"
          >
            Upload floor plan
          </button>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onFile} />
        </div>
      </div>
    )
  }

  return (
    <>
      <HeatmapCanvas
        project={project!}
        floorId={floorId}
        band={band}
        grid={grid}
        showContours={showContours}
      />
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onFile} />
    </>
  )
}

function LeftPanel() {
  const project = useHeatmapStore((s) => s.project)
  const floorId = useHeatmapStore((s) => s.floorId)
  const tool = useHeatmapStore((s) => s.tool)
  const selectedApId = useHeatmapStore((s) => s.selectedApId)
  const setFloorId = useHeatmapStore((s) => s.setFloorId)
  const setTool = useHeatmapStore((s) => s.setTool)
  const selectAp = useHeatmapStore((s) => s.selectAp)
  const updateAp = useHeatmapStore((s) => s.updateAp)
  const removeAp = useHeatmapStore((s) => s.removeAp)
  const removeClient = useHeatmapStore((s) => s.removeClient)
  const removeRoom = useHeatmapStore((s) => s.removeRoom)
  if (!project) return null

  const aps = project.aps
  const clients = project.clients
  const rooms = project.rooms

  return (
    <aside className="flex w-64 shrink-0 flex-col gap-3 overflow-y-auto border-r border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
      <Section title="Floors">
        <select
          value={floorId}
          onChange={(e) => setFloorId(e.target.value)}
          className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
        >
          {project.floors.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
        <button
          onClick={() => setTool('wall')}
          className="mt-1 flex w-full items-center justify-center gap-1 rounded-md border border-dashed border-slate-300 py-1.5 text-[11px] text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
        >
          <Plus className="h-3 w-3" /> Add floor plan
        </button>
      </Section>

      <Section
        title="Access points"
        action={
          <button
            onClick={() => setTool('ap')}
            className={`rounded-md p-1 ${tool === 'ap' ? 'bg-violet-600 text-white' : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'}`}
            title="Add AP"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        }
      >
        {aps.length === 0 && <EmptyText>No APs yet.</EmptyText>}
        <ul className="space-y-1">
          {aps.map((ap) => {
            const profile = getProfile(ap.profileId)
            const active = selectedApId === ap.id
            return (
              <li
                key={ap.id}
                onClick={() => {
                  selectAp(ap.id)
                  setTool('select')
                }}
                className={`group flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-xs ${
                  active ? 'bg-violet-50 ring-1 ring-violet-300 dark:bg-violet-950' : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Wifi className={`h-3.5 w-3.5 ${ap.enabled ? 'text-violet-500' : 'text-slate-400'}`} />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{ap.name}</div>
                  <div className="truncate text-[10px] text-slate-400">{profile?.model ?? ap.profileId}</div>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    updateAp(ap.id, { enabled: !ap.enabled })
                  }}
                  className={`rounded px-1 text-[10px] ${ap.enabled ? 'text-emerald-500' : 'text-slate-400'}`}
                  title={ap.enabled ? 'Enabled' : 'Disabled'}
                >
                  {ap.enabled ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    removeAp(ap.id)
                  }}
                  className="rounded p-0.5 text-slate-300 hover:text-red-500"
                  title="Delete AP"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </li>
            )
          })}
        </ul>
        {tool === 'ap' && <Hint>Pilih model AP pada dialog, lalu klik denah untuk menempatkannya.</Hint>}
      </Section>

      <Section
        title="Clients"
        action={
          <button
            onClick={() => setTool('client')}
            className={`rounded-md p-1 ${tool === 'client' ? 'bg-violet-600 text-white' : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'}`}
            title="Add client"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        }
      >
        {clients.length === 0 && <EmptyText>No clients yet.</EmptyText>}
        <ul className="space-y-1">
          {clients.map((c) => (
            <li key={c.id} className="group flex items-center gap-2 rounded-md px-2 py-1 text-xs hover:bg-slate-100 dark:hover:bg-slate-800">
              <Smartphone className="h-3.5 w-3.5 text-cyan-500" />
              <span className="min-w-0 flex-1 truncate">{c.name}</span>
              <button onClick={() => removeClient(c.id)} className="rounded p-0.5 text-slate-300 hover:text-red-500" title="Delete client">
                <Trash2 className="h-3 w-3" />
              </button>
            </li>
          ))}
        </ul>
        {tool === 'client' && <Hint>Click the map to place the client.</Hint>}
      </Section>

      <Section
        title="Rooms"
        action={
          <button
            onClick={() => setTool('room')}
            className={`rounded-md p-1 ${tool === 'room' ? 'bg-violet-600 text-white' : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'}`}
            title="Add room"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        }
      >
        {rooms.length === 0 && <EmptyText>No rooms yet.</EmptyText>}
        <ul className="space-y-1">
          {rooms.map((r) => (
            <li key={r.id} className="group flex items-center gap-2 rounded-md px-2 py-1 text-xs hover:bg-slate-100 dark:hover:bg-slate-800">
              <Circle className="h-3 w-3 text-slate-400" />
              <span className="min-w-0 flex-1 truncate">{r.name}</span>
              <button onClick={() => removeRoom(r.id)} className="rounded p-0.5 text-slate-300 hover:text-red-500" title="Delete room">
                <Trash2 className="h-3 w-3" />
              </button>
            </li>
          ))}
        </ul>
        {tool === 'room' && <Hint>Click corners, double-click or press Enter to finish.</Hint>}
      </Section>

      <Section title="Walls">
        {project.walls.filter((w) => w.floorId === floorId).length === 0 && <EmptyText>No walls on this floor.</EmptyText>}
        {(tool === 'wall' || tool === 'door' || tool === 'window') && (
          <Hint>Pick the spec on the right, then click to place the start point and drag to the end point. Endpoints snap together automatically — no gaps.</Hint>
        )}
      </Section>
    </aside>
  )
}

function RightPanel() {
  return (
    <aside className="flex w-80 shrink-0 flex-col gap-3 overflow-y-auto border-l border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
      <PropertiesSection />
      <LegendSection />
      <CoverageSection />
      <ExportSection />
    </aside>
  )
}

function Section({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section>
      <div className="mb-1.5 flex items-center justify-between">
        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  )
}

function EmptyText({ children }: { children: React.ReactNode }) {
  return <p className="py-1 text-[11px] italic text-slate-400">{children}</p>
}

function Hint({ children }: { children: React.ReactNode }) {
  return <p className="mt-1 rounded bg-violet-50 px-2 py-1 text-[11px] text-violet-600 dark:bg-violet-950 dark:text-violet-300">{children}</p>
}

function PropertiesSection() {
  const tool = useHeatmapStore((s) => s.tool)
  const selectedApId = useHeatmapStore((s) => s.selectedApId)
  const selectedWallId = useHeatmapStore((s) => s.selectedWallId)
  const selectedIds = useHeatmapStore((s) => s.selectedIds)
  if (tool === 'wall' || tool === 'door' || tool === 'window') return <WallDrawSpecPanel />
  if (selectedIds.length > 1) return <MultiEditor />
  if (selectedApId) return <ApEditor />
  if (selectedWallId) return <WallEditor />
  return <DesignEditor />
}

const WALL_KIND_LABEL: Partial<Record<ToolId, string>> = {
  wall: 'Wall',
  door: 'Door',
  window: 'Window',
}

function WallDrawSpecPanel() {
  const tool = useHeatmapStore((s) => s.tool)
  const wallSpec = useHeatmapStore((s) => s.wallSpec)
  const setWallSpec = useHeatmapStore((s) => s.setWallSpec)
  if (tool !== 'wall' && tool !== 'door' && tool !== 'window') return null
  const mat = getMaterial(wallSpec.material)

  const onMaterial = (id: string) => {
    const m = getMaterial(id)
    setWallSpec({ material: id, thicknessCm: m.defaultThicknessCm })
  }

  return (
    <Section title={`Draw ${WALL_KIND_LABEL[tool] ?? ''} · Spec`}>
      <div className="space-y-2">
        <label className="flex items-center gap-2 text-xs">
          <span className="w-16 text-slate-400">Material</span>
          <select
            value={wallSpec.material}
            onChange={(e) => onMaterial(e.target.value)}
            className="flex-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
          >
            {MATERIALS.filter((m) => !m.isOpen).map((m) => (
              <option key={m.id} value={m.id}>
                {m.labelEn}
              </option>
            ))}
          </select>
        </label>
        <div className="flex items-center gap-1 text-[10px] text-slate-400">
          <span className="h-3 w-3 rounded-sm border border-black/40" style={{ background: mat.color }} />
          <span>{mat.labelId}</span>
          <span className="ml-auto font-mono">
            2.4 GHz {mat.att['2.4']} dB · 5 GHz {mat.att['5']} dB · 6 GHz {mat.att['6']} dB
          </span>
        </div>
        <label className="flex items-center gap-2 text-xs">
          <span className="w-16 text-slate-400">Thickness</span>
          <input
            type="number"
            value={wallSpec.thicknessCm}
            min={0.5}
            max={60}
            step={0.5}
            onChange={(e) => setWallSpec({ thicknessCm: parseFloat(e.target.value) || mat.defaultThicknessCm })}
            className="w-20 rounded-md border border-slate-300 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
          />
          <span className="text-[10px] text-slate-400">cm</span>
        </label>
        <label className="flex items-center gap-2 text-xs">
          <span className="w-16 text-slate-400">Height</span>
          <input
            type="number"
            value={wallSpec.heightCm}
            min={50}
            max={1000}
            step={10}
            onChange={(e) => setWallSpec({ heightCm: parseFloat(e.target.value) || 300 })}
            className="w-20 rounded-md border border-slate-300 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
          />
          <span className="text-[10px] text-slate-400">cm</span>
        </label>
        <Hint>
          Klik di denah untuk menempatkan titik awal, lalu drag atau klik titik kedua untuk
          menyelesaikan {WALL_KIND_LABEL[tool]?.toLowerCase() ?? 'objek'}.
        </Hint>
      </div>
    </Section>
  )
}

function MultiEditor() {
  const project = useHeatmapStore((s) => s.project)
  const selectedIds = useHeatmapStore((s) => s.selectedIds)
  const updateSelectedWalls = useHeatmapStore((s) => s.updateSelectedWalls)
  const updateSelectedAps = useHeatmapStore((s) => s.updateSelectedAps)
  const removeSelected = useHeatmapStore((s) => s.removeSelected)
  const clearSelection = useHeatmapStore((s) => s.clearSelection)
  if (!project) return null

  const count = selectedIds.length
  const selWalls = project.walls.filter((w) => selectedIds.includes(w.id))
  const selAps = project.aps.filter((a) => selectedIds.includes(a.id))
  const selClients = project.clients.filter((c) => selectedIds.includes(c.id))
  const selRooms = project.rooms.filter((r) => selectedIds.includes(r.id))
  const allWalls = selWalls.length === count
  const allAps = selAps.length === count
  const firstWall = selWalls[0]
  const firstAp = selAps[0]

  const typeSummary = [
    selAps.length ? `${selAps.length} AP` : '',
    selWalls.length ? `${selWalls.length} wall` : '',
    selClients.length ? `${selClients.length} client` : '',
    selRooms.length ? `${selRooms.length} room` : '',
  ]
    .filter(Boolean)
    .join(', ')

  return (
    <Section
      title={`Selection · ${count}`}
      action={
        <div className="flex items-center gap-0.5">
          <button onClick={() => clearSelection()} className="rounded-md p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200" title="Clear selection (Esc)">
            <X className="h-3.5 w-3.5" />
          </button>
          <button onClick={removeSelected} className="rounded-md p-1 text-slate-400 hover:text-red-500" title="Delete all selected">
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      }
    >
      <div className="space-y-2">
        <p className="text-[11px] text-slate-500">
          {typeSummary} selected. Drag on the map or use the arrow keys to move them all at once.
        </p>
        {allWalls && firstWall && (
          <>
            <label className="flex items-center gap-2 text-xs">
              <span className="w-16 text-slate-400">Material</span>
              <select
                value={firstWall.material}
                onChange={(e) => updateSelectedWalls({ material: e.target.value })}
                className="flex-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                {MATERIALS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.labelEn}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2 text-xs">
              <span className="w-16 text-slate-400">Kind</span>
              <select
                value={firstWall.kind}
                onChange={(e) => updateSelectedWalls({ kind: e.target.value as 'wall' | 'door' | 'window' | 'partition' | 'open' })}
                className="flex-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="wall">Wall</option>
                <option value="door">Door</option>
                <option value="window">Window</option>
                <option value="partition">Partition</option>
                <option value="open">Opening</option>
              </select>
            </label>
            <label className="flex items-center gap-2 text-xs">
              <span className="w-16 text-slate-400">Thickness</span>
              <input
                type="number"
                value={firstWall.thicknessCm}
                min={0.5}
                max={60}
                step={0.5}
                onChange={(e) => updateSelectedWalls({ thicknessCm: parseFloat(e.target.value) || firstWall.thicknessCm })}
                className="w-20 rounded-md border border-slate-300 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
              <span className="text-[10px] text-slate-400">cm</span>
            </label>
          </>
        )}
        {allAps && firstAp && (
          <>
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={firstAp.enabled}
                onChange={(e) => updateSelectedAps({ enabled: e.target.checked })}
                className="h-3.5 w-3.5"
              />
              Enabled (all selected)
            </label>
            <label className="flex items-center gap-2 text-xs">
              <span className="w-16 text-slate-400">Height</span>
              <input
                type="number"
                value={firstAp.heightM}
                min={0}
                max={10}
                step={0.1}
                onChange={(e) => updateSelectedAps({ heightM: parseFloat(e.target.value) || 0 })}
                className="w-20 rounded-md border border-slate-300 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
              <span className="text-[10px] text-slate-400">m</span>
            </label>
            <label className="flex items-center gap-2 text-xs">
              <span className="w-16 text-slate-400">Rotation</span>
              <input
                type="number"
                value={firstAp.rotation}
                min={0}
                max={360}
                onChange={(e) => updateSelectedAps({ rotation: parseFloat(e.target.value) || 0 })}
                className="w-20 rounded-md border border-slate-300 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
              <span className="text-[10px] text-slate-400">°</span>
            </label>
          </>
        )}
        <p className="text-[10px] text-slate-400">
          Shift+click or box-select to pick many objects · Delete to remove all.
        </p>
      </div>
    </Section>
  )
}

function ApSpecDialog() {
  const tool = useHeatmapStore((s) => s.tool)
  const apProfileId = useHeatmapStore((s) => s.apProfileId)
  const setApProfileId = useHeatmapStore((s) => s.setApProfileId)
  const setTool = useHeatmapStore((s) => s.setTool)
  const [selected, setSelected] = useState<string | null>(null)

  if (tool !== 'ap' || apProfileId !== null) return null

  const place = () => {
    if (selected) setApProfileId(selected)
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onClick={() => setTool('select')}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
          <h2 className="text-sm font-semibold text-slate-100">Pilih model Access Point</h2>
          <button
            onClick={() => setTool('select')}
            className="flex h-7 w-7 items-center justify-center rounded-md text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
            aria-label="Tutup"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-4">
          <p className="text-xs text-slate-400">
            Pilih model AP beserta spesifikasinya, lalu klik{' '}
            <b className="text-slate-200">Lanjut</b> dan klik di denah untuk menempatkan AP. Model ini
            dipakai untuk setiap AP berikutnya hingga Anda mengganti pilihan.
          </p>
          {AP_PROFILES.map((p) => {
            const active = selected === p.id
            const caps = p.bands
              .map((b) => p.radioCaps[b])
              .filter(Boolean)
              .map((c) => `${c!.band} GHz · ${c!.maxTxPowerDb} dBm · ${c!.spatialStreams}x${c!.spatialStreams} · ${c!.channelWidths.slice(-1)[0]} MHz`)
            return (
              <button
                key={p.id}
                onClick={() => setSelected(p.id)}
                className={`w-full rounded-lg border p-3 text-left transition ${
                  active
                    ? 'border-violet-500 bg-violet-950/40 ring-1 ring-violet-500'
                    : 'border-slate-700 bg-slate-800/40 hover:border-slate-500'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-slate-100">
                      {p.manufacturer} {p.model}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {p.wifiGeneration} · {p.bands.map((b) => `${b} GHz`).join(' / ')} · {p.poe}
                    </div>
                  </div>
                  <div className="shrink-0 text-right text-[11px] text-slate-300">
                    {p.bands
                      .map((b) => (p.maxRateMbps[b] ? `${p.maxRateMbps[b]! / 1000} Gbps @${b}` : ''))
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 text-[10px] font-mono text-slate-400">
                  {caps.map((c, i) => (
                    <span key={i}>{c}</span>
                  ))}
                </div>
              </button>
            )
          })}
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-slate-800 px-4 py-3">
          <button
            onClick={() => setTool('select')}
            className="rounded-md px-3 py-1.5 text-xs text-slate-300 transition hover:bg-slate-800"
          >
            Batal
          </button>
          <button
            onClick={place}
            disabled={!selected}
            className="rounded-md bg-violet-600 px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Lanjut → klik denah
          </button>
        </div>
      </div>
    </div>
  )
}

function ApEditor() {
  const project = useHeatmapStore((s) => s.project)
  const selectedApId = useHeatmapStore((s) => s.selectedApId)
  const updateAp = useHeatmapStore((s) => s.updateAp)
  const removeAp = useHeatmapStore((s) => s.removeAp)
  if (!project) return null
  const ap = project.aps.find((a) => a.id === selectedApId)
  if (!ap) return null
  const profile = getProfile(ap.profileId)

  const updateRadio = (radioId: string, patch: Record<string, number | boolean>) => {
    const radios = ap.radios.map((r) => (r.id === radioId ? { ...r, ...patch } : r))
    updateAp(ap.id, { radios })
  }

  return (
    <Section
      title="Access point"
      action={
        <button onClick={() => removeAp(ap.id)} className="rounded-md p-1 text-slate-400 hover:text-red-500" title="Delete AP">
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      }
    >
      <div className="space-y-2">
        <input
          value={ap.name}
          onChange={(e) => updateAp(ap.id, { name: e.target.value })}
          className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
        />
        <div className="text-[11px] text-slate-400">{profile?.manufacturer} {profile?.model}</div>
        <label className="flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={ap.enabled}
            onChange={(e) => updateAp(ap.id, { enabled: e.target.checked })}
            className="h-3.5 w-3.5"
          />
          Enabled
        </label>
        <label className="flex items-center gap-2 text-xs">
          <span className="w-16 text-slate-400">Height</span>
          <input
            type="number"
            value={ap.heightM}
            min={0}
            max={10}
            step={0.1}
            onChange={(e) => updateAp(ap.id, { heightM: parseFloat(e.target.value) || 0 })}
            className="w-20 rounded-md border border-slate-300 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
          />
          <span className="text-[10px] text-slate-400">m</span>
        </label>
        <label className="flex items-center gap-2 text-xs">
          <span className="w-16 text-slate-400">Rotation</span>
          <input
            type="number"
            value={ap.rotation}
            min={0}
            max={360}
            onChange={(e) => updateAp(ap.id, { rotation: parseFloat(e.target.value) || 0 })}
            className="w-20 rounded-md border border-slate-300 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
          />
          <span className="text-[10px] text-slate-400">°</span>
        </label>

        {ap.radios.map((radio) => (
          <fieldset key={radio.id} className="rounded-md border border-slate-200 p-2 dark:border-slate-700">
            <legend className="px-1 text-[11px] font-medium text-violet-600">{bandLabel(radio.band)}</legend>
            <div className="space-y-1.5">
              <label className="flex items-center gap-2 text-[11px]">
                <input
                  type="checkbox"
                  checked={radio.enabled}
                  onChange={(e) => updateRadio(radio.id, { enabled: e.target.checked })}
                  className="h-3 w-3"
                />
                Radio on
              </label>
              <label className="flex items-center gap-2 text-[11px]">
                <span className="w-14 text-slate-400">Channel</span>
                <select
                  value={radio.channel}
                  onChange={(e) => updateRadio(radio.id, { channel: parseInt(e.target.value, 10) || 1 })}
                  className="flex-1 rounded-md border border-slate-300 bg-white px-1.5 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-800"
                >
                  {(CHANNELS_BY_BAND[radio.band] ?? []).map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-2 text-[11px]">
                <span className="w-14 text-slate-400">Width</span>
                <select
                  value={radio.channelWidth}
                  onChange={(e) => updateRadio(radio.id, { channelWidth: parseInt(e.target.value, 10) as 20 | 40 | 80 | 160 | 320 })}
                  className="flex-1 rounded-md border border-slate-300 bg-white px-1.5 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-800"
                >
                  {[20, 40, 80, 160, 320].map((w) => (
                    <option key={w} value={w}>
                      {w} MHz
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-2 text-[11px]">
                <span className="w-14 text-slate-400">Tx power</span>
                <input
                  type="range"
                  min={0}
                  max={30}
                  step={1}
                  value={radio.txPowerDb}
                  onChange={(e) => updateRadio(radio.id, { txPowerDb: parseInt(e.target.value, 10) })}
                  className="flex-1"
                />
                <span className="w-10 text-right font-mono text-[10px]">{radio.txPowerDb} dBm</span>
              </label>
              <label className="flex items-center gap-2 text-[11px]">
                <span className="w-14 text-slate-400">Antenna</span>
                <input
                  type="range"
                  min={0}
                  max={10}
                  step={0.5}
                  value={radio.antennaGainDbi}
                  onChange={(e) => updateRadio(radio.id, { antennaGainDbi: parseFloat(e.target.value) })}
                  className="flex-1"
                />
                <span className="w-10 text-right font-mono text-[10px]">{radio.antennaGainDbi} dBi</span>
              </label>
              <div className="flex justify-between text-[10px] text-slate-400">
                <span>{radio.spatialStreams} streams</span>
                <span>Max EIRP {radio.maxEirpDb} dBm</span>
              </div>
            </div>
          </fieldset>
        ))}
      </div>
    </Section>
  )
}

function WallEditor() {
  const project = useHeatmapStore((s) => s.project)
  const selectedWallId = useHeatmapStore((s) => s.selectedWallId)
  const updateWall = useHeatmapStore((s) => s.updateWall)
  const removeWall = useHeatmapStore((s) => s.removeWall)
  const clearSelection = useHeatmapStore((s) => s.clearSelection)
  if (!project) return null
  const wall = project.walls.find((w) => w.id === selectedWallId)
  if (!wall) return null
  const mat = getMaterial(wall.material)

  return (
    <Section
      title="Wall"
      action={
        <button onClick={() => { removeWall(wall.id); clearSelection() }} className="rounded-md p-1 text-slate-400 hover:text-red-500" title="Delete wall">
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      }
    >
      <div className="space-y-2">
        <label className="flex items-center gap-2 text-xs">
          <span className="w-16 text-slate-400">Material</span>
          <select
            value={wall.material}
            onChange={(e) => updateWall(wall.id, { material: e.target.value })}
            className="flex-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
          >
            {MATERIALS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.labelEn}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-xs">
          <span className="w-16 text-slate-400">Kind</span>
          <select
            value={wall.kind}
            onChange={(e) => updateWall(wall.id, { kind: e.target.value as 'wall' | 'door' | 'window' | 'partition' | 'open' })}
            className="flex-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="wall">Wall</option>
            <option value="door">Door</option>
            <option value="window">Window</option>
            <option value="partition">Partition</option>
            <option value="open">Opening</option>
          </select>
        </label>
        <label className="flex items-center gap-2 text-xs">
          <span className="w-16 text-slate-400">Thickness</span>
          <input
            type="number"
            value={wall.thicknessCm}
            min={0.5}
            max={60}
            step={0.5}
            onChange={(e) => updateWall(wall.id, { thicknessCm: parseFloat(e.target.value) || mat.defaultThicknessCm })}
            className="w-20 rounded-md border border-slate-300 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
          />
          <span className="text-[10px] text-slate-400">cm</span>
        </label>
        <div className="grid grid-cols-3 gap-1 text-center text-[10px] text-slate-400">
          <div>
            <div>2.4 GHz</div>
            <div className="font-mono text-slate-600 dark:text-slate-300">{wall.att24} dB</div>
          </div>
          <div>
            <div>5 GHz</div>
            <div className="font-mono text-slate-600 dark:text-slate-300">{wall.att5} dB</div>
          </div>
          <div>
            <div>6 GHz</div>
            <div className="font-mono text-slate-600 dark:text-slate-300">{wall.att6} dB</div>
          </div>
        </div>
        <p className="text-[10px] text-slate-400">Drag the wall or its endpoints on the map to reposition.</p>
      </div>
    </Section>
  )
}

function DesignEditor() {
  const project = useHeatmapStore((s) => s.project)
  const updateRequirements = useHeatmapStore((s) => s.updateRequirements)
  const updateSettings = useHeatmapStore((s) => s.updateSettings)
  const applyCoverageStandard = useHeatmapStore((s) => s.applyCoverageStandard)
  if (!project) return null
  const r = project.requirements
  const activeStandard =
    project.settings.coverageStandard === 'auto'
      ? coverageStandardForManufacturer(dominantBrand(project.aps))
      : coverageStandardForId(project.settings.coverageStandard)

  const num = (fn: (v: number) => void) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = parseFloat(e.target.value)
    if (!Number.isNaN(v)) fn(v)
  }

  return (
    <Section title="Design">
      <div className="space-y-2">
        <label className="flex items-center gap-2 text-[11px]">
          <span className="w-20 shrink-0 text-slate-400">Coverage std</span>
          <select
            value={project.settings.coverageStandard}
            onChange={(e) => applyCoverageStandard(e.target.value)}
            className="flex-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-800"
            title="Standar cakupan nasional/internasional; mengubahnya menimpa ambang RSSI/SNR"
          >
            <option value="auto">Auto · ikuti merek AP</option>
            {COVERAGE_STANDARDS.map((st) => (
              <option key={st.id} value={st.id}>
                {st.label}
              </option>
            ))}
          </select>
        </label>
        <div className="rounded bg-slate-50 px-2 py-1 text-[10px] dark:bg-slate-800">
          <div className="font-medium text-slate-500 dark:text-slate-300">
            {activeStandard.brand}: covered ≥ {activeStandard.thresholds.minRssi} dBm · marginal ≥{' '}
            {activeStandard.thresholds.rssiAcceptable} dBm · weak ≥ {activeStandard.thresholds.rssiWeak} dBm
          </div>
          <div className="mt-0.5 text-slate-400">
            {activeStandard.source}
            {activeStandard.rssiOnly ? ' · klasifikasi berbasis RSSI (sesuai standar vendor)' : ''}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <Field label="Min RSSI" value={r.minRssi} onChange={num((v) => updateRequirements({ minRssi: v }))} />
          <Field label="Min SNR" value={r.minSnr} onChange={num((v) => updateRequirements({ minSnr: v }))} />
          <Field label="Accept RSSI" value={r.rssiAcceptable} onChange={num((v) => updateRequirements({ rssiAcceptable: v }))} />
          <Field label="Accept SNR" value={r.snrAcceptable} onChange={num((v) => updateRequirements({ snrAcceptable: v }))} />
          <Field label="Weak RSSI" value={r.rssiWeak} onChange={num((v) => updateRequirements({ rssiWeak: v }))} />
          <Field label="Coverage %" value={r.coverageTarget} onChange={num((v) => updateRequirements({ coverageTarget: v }))} />
        </div>
        <label className="flex items-center gap-2 text-[11px]">
          <span className="w-20 text-slate-400">Model</span>
          <select
            value={project.settings.model}
            onChange={(e) => updateSettings({ model: e.target.value as 'fspl' | 'itu' })}
            className="flex-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="itu">ITU indoor</option>
            <option value="fspl">Free-space</option>
          </select>
        </label>
        <Field label="Clutter loss" value={project.settings.clutterLossDb} onChange={num((v) => updateSettings({ clutterLossDb: v }))} />
        <Field label="Client gain" value={project.settings.clientRxGainDbi} onChange={num((v) => updateSettings({ clientRxGainDbi: v }))} />
      </div>
    </Section>
  )
}

function Field({ label, value, onChange }: { label: string; value: number; onChange: (e: React.ChangeEvent<HTMLInputElement>) => void }) {
  return (
    <label className="flex items-center gap-1.5 text-[11px]">
      <span className="w-16 shrink-0 text-slate-400">{label}</span>
      <input type="number" value={value} onChange={onChange} className="w-full min-w-0 rounded-md border border-slate-300 px-1.5 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-800" />
    </label>
  )
}

function LegendSection() {
  const type = useHeatmapStore((s) => s.type)
  const project = useHeatmapStore((s) => s.project)

  const renderCoverage = () => {
    if (!project) return null
    const r = project.requirements
    const tierFor = (rssi: number, snr?: number) =>
      COVERAGE_TIERS.find((t) => t.rssiDbm === rssi && (snr === undefined || t.snrDb === snr))
    const items: { color: string; label: string; note: string; basis?: TierSpec }[] = [
      { color: 'rgb(60,180,90)', label: 'Covered', note: `≥ ${r.minRssi} dBm / ${r.minSnr} dB`, basis: tierFor(r.minRssi, r.minSnr) },
      { color: 'rgb(255,235,90)', label: 'Marginal', note: `≥ ${r.rssiAcceptable} dBm / ${r.snrAcceptable} dB`, basis: tierFor(r.rssiAcceptable, r.snrAcceptable) },
      { color: 'rgb(255,170,40)', label: 'Weak', note: `≥ ${r.rssiWeak} dBm`, basis: tierFor(r.rssiWeak) },
      { color: 'rgb(220,40,40)', label: 'Dead', note: `< ${r.rssiWeak} dBm` },
    ]
    return (
      <div className="space-y-1">
        {items.map((it) => (
          <div key={it.label} className="flex items-center gap-2 text-[11px]">
            <span className="h-3 w-3 rounded-sm" style={{ backgroundColor: it.color }} />
            <span className="w-16 font-medium">{it.label}</span>
            <span className="flex flex-col">
              <span className="text-slate-400">{it.note}</span>
              {it.basis && (
                <span className="text-[9px] text-violet-500">
                  MCS{it.basis.mcs} · ≈{fmt(it.basis.rate20Mbps, 0)} Mbps
                </span>
              )}
            </span>
          </div>
        ))}
      </div>
    )
  }

  const renderGradient = () => {
    const scale = scaleForHeatmapType(type)
    if (scale.length === 0) return null
    const min = scale[0].at
    const max = scale[scale.length - 1].at
    const stopsCss = scale.map((st) => `rgb(${st.color[0]},${st.color[1]},${st.color[2]}) ${((st.at - min) / (max - min || 1)) * 100}%`).join(', ')
    const unit = type === 'rssi' ? 'dBm' : type === 'snr' || type === 'interference' ? 'dB' : 'Mbps'
    return (
      <div>
        <div className="h-3 w-full rounded-full" style={{ background: `linear-gradient(to right, ${stopsCss})` }} />
        <div className="mt-0.5 flex justify-between text-[10px] text-slate-400">
          <span>{fmt(min, 0)}</span>
          <span>{fmt(max, 0)} {unit}</span>
        </div>
      </div>
    )
  }

  return (
    <Section title="Legend">
      {type === 'coverage' ? renderCoverage() : renderGradient()}
    </Section>
  )
}

function CoverageSection() {
  const report = useHeatmapStore((s) => s.report)
  const band = useHeatmapStore((s) => s.band)
  if (!report) {
    return (
      <Section title="Coverage">
        <EmptyText>Compute the heatmap to see the coverage summary.</EmptyText>
      </Section>
    )
  }
  const pct = report.overallRatio * 100
  const rows = [
    { label: 'Covered', value: report.coveredCells, color: 'bg-emerald-500' },
    { label: 'Marginal', value: report.marginalCells, color: 'bg-yellow-400' },
    { label: 'Weak', value: report.weakCells, color: 'bg-orange-400' },
    { label: 'Dead', value: report.deadCells, color: 'bg-red-500' },
  ]
  return (
    <Section title={`Coverage · ${bandLabel(band)}`}>
      <div className="mb-1.5 flex items-end justify-between">
        <span className="text-2xl font-bold">{fmtPct(pct, 1)}</span>
        <span className="text-[11px] text-slate-400">covered or marginal</span>
      </div>
      <div className="mb-2 flex h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
        {rows.map((row) =>
          row.value > 0 ? (
            <div key={row.label} className={row.color} style={{ width: `${(row.value / report.totalSampledCells) * 100}%` }} />
          ) : null,
        )}
      </div>
      <div className="space-y-1">
        {rows.map((row) => (
          <div key={row.label} className="flex items-center gap-2 text-[11px]">
            <span className={`h-2.5 w-2.5 rounded-sm ${row.color}`} />
            <span className="flex-1">{row.label}</span>
            <span className="font-mono">{row.value}</span>
          </div>
        ))}
      </div>
      {report.aps.length > 0 && (
        <div className="mt-2 space-y-1">
          {[...report.aps]
            .sort((a, b) => b.footprintRatio - a.footprintRatio)
            .slice(0, 4)
            .map((ap) => (
              <div key={ap.apId} className="flex items-center gap-2 text-[11px]">
                <Wifi className="h-3 w-3 text-violet-500" />
                <span className="min-w-0 flex-1 truncate">{ap.apName}</span>
                <span className="font-mono">{fmt(ap.medianRssi, 0)} dBm</span>
                <span className="w-10 text-right font-mono text-slate-400">{fmt(ap.footprintRatio * 100, 0)}%</span>
              </div>
            ))}
        </div>
      )}
    </Section>
  )
}

function ExportSection() {
  const exportPng = () => {
    const canvas = document.querySelector<HTMLCanvasElement>('main canvas')
    if (!canvas) return
    const a = document.createElement('a')
    a.href = canvas.toDataURL('image/png')
    a.download = 'heatmap.png'
    a.click()
  }
  return (
    <Section title="Export">
      <div className="grid grid-cols-2 gap-2">
        <button onClick={exportPng} className="flex items-center justify-center gap-1.5 rounded-md border border-slate-300 py-1.5 text-xs hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
          <Download className="h-3.5 w-3.5" /> PNG
        </button>
        <button onClick={() => window.print()} className="flex items-center justify-center gap-1.5 rounded-md border border-slate-300 py-1.5 text-xs hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
          <Printer className="h-3.5 w-3.5" /> Print
        </button>
      </div>
    </Section>
  )
}
