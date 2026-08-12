import { create } from 'zustand'
import type {
  Ap,
  Band,
  Client,
  DesignRequirements,
  HeatmapType,
  Point,
  Project,
  ProjectMeta,
  ProjectSettings,
  Quality,
  Room,
  ToolId,
  Wall,
  WallKind,
} from '@/lib/types'
import type { HeatmapGrid } from '@/engine/heatmap/types'
import type { PointAnalysisResult } from '@/engine/coverage/point'
import type { CoverageReport } from '@/engine/coverage/coverage'
import { buildComputeRequest, computeHeatmap } from '@/engine/heatmap/bridge'
import { analyzePoint } from '@/engine/coverage/point'
import { analyzeCoverage } from '@/engine/coverage/coverage'
import { getMaterial } from '@/engine/walls/materials'
import { ARUBA_AP25_PROFILE_ID, getProfile, makeRadiosForProfile } from '@/engine/ap/profiles'
import { coverageStandardForId, coverageStandardForManufacturer } from '@/engine/rf/sensitivity'
import {
  DEFAULT_MAX_EIRP,
  DEFAULT_REGULATORY_CODE,
  DEFAULT_REQUIREMENTS,
  DEFAULT_SETTINGS,
} from '@/lib/defaults'
import { createDemoProject } from '@/lib/demo'
import { uid } from '@/lib/ids'
import { deleteProject, loadProject, loadProjectMetas, saveProject } from '@/lib/storage'

let computeSeq = 0

export type ComputeStatus = 'idle' | 'computing' | 'done' | 'error'

export interface EditState {
  kind: 'ap' | 'wall' | 'client' | 'room' | 'none'
  id?: string
}

type WallPatch = Partial<
  Pick<Wall, 'name' | 'kind' | 'start' | 'end' | 'material' | 'thicknessCm' | 'heightCm' | 'att24' | 'att5' | 'att6'>
>

type ApPatch = Partial<Pick<Ap, 'name' | 'enabled' | 'rotation' | 'heightM' | 'radios' | 'profileId' | 'notes'>>

type ClientPatch = Partial<Pick<Client, 'name' | 'x' | 'y' | 'kind' | 'requiredRssi' | 'requiredSnr' | 'expectedThroughputMbps' | 'priority'>>

type RoomPatch = Partial<Pick<Room, 'name' | 'vertices' | 'requiredRssi' | 'requiredSnr' | 'clientDensity' | 'application' | 'color'>>

export interface WallDrawSpec {
  material: string
  thicknessCm: number
  heightCm: number
}

const MATERIAL_BY_KIND: Record<Exclude<WallKind, 'open'>, string> = {
  wall: 'concrete',
  door: 'wood',
  window: 'glass',
  partition: 'drywall',
}

const SESSION_KEY = 'wifi-heatmap-last'

interface SessionShape {
  projectId: string | null
  floorId: string
  band: Band
  type: HeatmapType
  quality: Quality
  apFilter: string
  showContours: boolean
  showGrid: boolean
  opacity: number
}

/** Derive the primary (panel-editing) selection from a list of selected ids. */
function primaryFromIds(
  ids: string[],
  project: Project | null,
): { selectedApId: string | null; selectedWallId: string | null } {
  let selectedApId: string | null = null
  let selectedWallId: string | null = null
  if (project) {
    for (const id of ids) {
      if (project.aps.some((a) => a.id === id)) selectedApId = id
      if (project.walls.some((w) => w.id === id)) selectedWallId = id
    }
  }
  return { selectedApId, selectedWallId }
}

/** Most common AP manufacturer in the project (empty when no APs). */
function dominantManufacturer(project: Project): string {
  const counts = new Map<string, number>()
  for (const ap of project.aps) {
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

/** Re-apply the auto coverage standard (by AP brand) onto requirements. */
function withAutoCoverage(project: Project): Project {
  if (project.settings.coverageStandard !== 'auto') return project
  const standard = coverageStandardForManufacturer(dominantManufacturer(project))
  return {
    ...project,
    requirements: { ...project.requirements, ...standard.thresholds, rssiOnly: standard.rssiOnly },
  }
}

let computeTimer: ReturnType<typeof setTimeout> | null = null
let saveTimer: ReturnType<typeof setTimeout> | null = null

export interface HeatmapState {
  project: Project | null
  metas: ProjectMeta[]
  floorId: string
  band: Band
  type: HeatmapType
  quality: Quality
  apFilter: string
  disabledAps: string[]
  showContours: boolean
  showGrid: boolean
  opacity: number
  status: ComputeStatus
  progress: number
  grid: HeatmapGrid | null
  gridApOrder: string[]
  gridCache: Record<string, HeatmapGrid>
  cacheOrder: Record<string, string[]>
  report: CoverageReport | null
  selectedIds: string[]
  selectedApId: string | null
  selectedWallId: string | null
  tool: ToolId
  editing: EditState | null
  editable: boolean
  loading: boolean
  computeReady: boolean
  application: string
  wallSpec: WallDrawSpec
  /** AP profile chosen for the next placed AP (null = ask the user first). */
  apProfileId: string | null
  /** Whether the 3D view modal is open. */
  show3d: boolean

  setProject: (project: Project | null) => void
  setApProfileId: (id: string) => void
  setShow3d: (v: boolean) => void
  setFloorId: (floorId: string) => void
  setBand: (band: Band) => void
  setType: (type: HeatmapType) => void
  setQuality: (quality: Quality) => void
  setApFilter: (apFilter: string) => void
  setDisabledAps: (ids: string[]) => void
  setShowContours: (v: boolean) => void
  setShowGrid: (v: boolean) => void
  setOpacity: (v: number) => void
  setTool: (tool: ToolId) => void
  setWallSpec: (patch: Partial<WallDrawSpec>) => void
  setSelectedIds: (ids: string[]) => void
  setEditing: (editing: EditState | null) => void
  setEditable: (v: boolean) => void
  setApplication: (v: string) => void

  selectAp: (id: string) => void
  selectWall: (id: string) => void
  selectOnly: (id: string) => void
  toggleSelect: (id: string) => void
  clearSelection: () => void
  translateSelection: (dx: number, dy: number) => void
  removeSelected: () => void
  updateSelectedWalls: (patch: WallPatch) => void
  updateSelectedAps: (patch: ApPatch) => void

  analyzePointAt: (x: number, y: number) => PointAnalysisResult | null

  compute: () => void
  loadProjects: () => Promise<void>
  openProject: (id: string) => Promise<void>
  createProject: (name: string) => void
  openDemo: () => void
  removeProject: (id: string) => Promise<void>
  addFloor: (dataUrl: string, name?: string) => Promise<void>
  saveState: () => Promise<void>
  restoreSession: () => Promise<void>

  addWall: (input: { start: Point; end: Point; kind?: WallKind; material?: string; thicknessCm?: number }) => void
  updateWall: (id: string, patch: WallPatch) => void
  removeWall: (id: string) => void
  addAp: (x: number, y: number) => void
  updateApPosition: (id: string, point: Point) => void
  updateAp: (id: string, patch: ApPatch) => void
  removeAp: (id: string) => void
  addClient: (x: number, y: number) => void
  updateClient: (id: string, patch: ClientPatch) => void
  removeClient: (id: string) => void
  addRoom: (vertices: Point[]) => void
  updateRoom: (id: string, patch: RoomPatch) => void
  removeRoom: (id: string) => void
  updateRequirements: (patch: Partial<DesignRequirements>) => void
  updateSettings: (patch: Partial<ProjectSettings>) => void
  applyCoverageStandard: (id: string) => void
}

function blankProject(name: string): Project {
  const now = Date.now()
  return {
    id: uid('proj'),
    name,
    createdAt: now,
    updatedAt: now,
    floors: [],
    aps: [],
    walls: [],
    rooms: [],
    clients: [],
    devices: [],
    cables: [],
    requirements: { ...DEFAULT_REQUIREMENTS },
    regulatoryCode: DEFAULT_REGULATORY_CODE,
    settings: { ...DEFAULT_SETTINGS },
  }
}

export const useHeatmapStore = create<HeatmapState>()((set, get) => {
  const persist = () => {
    if (typeof window === 'undefined') return
    const s = get()
    try {
      const payload: SessionShape = {
        projectId: s.project?.id ?? null,
        floorId: s.floorId,
        band: s.band,
        type: s.type,
        quality: s.quality,
        apFilter: s.apFilter,
        showContours: s.showContours,
        showGrid: s.showGrid,
        opacity: s.opacity,
      }
      localStorage.setItem(SESSION_KEY, JSON.stringify(payload))
    } catch {
      /* ignore quota / privacy errors */
    }
  }

  const scheduleCompute = () => {
    if (computeTimer) clearTimeout(computeTimer)
    computeTimer = setTimeout(() => get().compute(), 320)
  }

  const scheduleSave = () => {
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => void get().saveState(), 900)
  }

  return {
    project: null,
    metas: [],
    floorId: '',
    band: '2.4',
    type: 'rssi',
    quality: 'medium',
    apFilter: 'all',
    disabledAps: [],
    showContours: true,
    showGrid: true,
    opacity: 0.85,
    status: 'idle',
    progress: 0,
    grid: null,
    gridApOrder: [],
    gridCache: {},
    cacheOrder: {},
    report: null,
    selectedIds: [],
    selectedApId: null,
    selectedWallId: null,
    tool: 'select',
    editing: null,
    editable: true,
    loading: false,
    computeReady: false,
    application: 'office',
    wallSpec: { material: 'concrete', thicknessCm: 15, heightCm: 300 },
    apProfileId: null,
    show3d: false,

    setProject: (project) =>
      set({
        project,
        floorId: project?.floors[0]?.id ?? '',
        selectedApId: null,
        selectedWallId: null,
        selectedIds: [],
      }),

    setApProfileId: (apProfileId) => set({ apProfileId }),

    setShow3d: (show3d) => set({ show3d }),

    setFloorId: (floorId) => {
      set({ floorId, selectedApId: null, selectedWallId: null, selectedIds: [] })
      get().compute()
      persist()
    },

    setBand: (band) => {
      set({ band })
      get().compute()
      persist()
    },

    setType: (type) => {
      set({ type })
      get().compute()
      persist()
    },

    setQuality: (quality) => {
      set({ quality })
      get().compute()
      persist()
    },

    setApFilter: (apFilter) => {
      set({ apFilter })
      get().compute()
      persist()
    },

    setDisabledAps: (disabledAps) => {
      set({ disabledAps })
      get().compute()
      persist()
    },

    setShowContours: (showContours) => {
      set({ showContours })
      persist()
    },

    setShowGrid: (showGrid) => {
      set({ showGrid })
      persist()
    },

    setOpacity: (opacity) => {
      set({ opacity })
      persist()
    },

    setTool: (tool) => {
      set({ tool })
      if (tool === 'wall' || tool === 'door' || tool === 'window') {
        const mat = getMaterial(MATERIAL_BY_KIND[tool] ?? 'concrete')
        set({
          wallSpec: {
            material: mat.id,
            thicknessCm: mat.defaultThicknessCm,
            heightCm: get().wallSpec.heightCm || 300,
          },
        })
      }
      if (tool === 'ap') {
        // Ask the user to pick the AP model/spec before placing the first one.
        set({ apProfileId: null })
      }
    },

    setWallSpec: (patch) => {
      set({ wallSpec: { ...get().wallSpec, ...patch } })
    },

    setSelectedIds: (selectedIds) => {
      const s = get()
      const { selectedApId, selectedWallId } = primaryFromIds(selectedIds, s.project)
      set({
        selectedIds,
        selectedApId,
        selectedWallId,
        editing: selectedIds.length
          ? {
              kind: selectedApId ? 'ap' : selectedWallId ? 'wall' : 'none',
              id: selectedApId ?? selectedWallId ?? undefined,
            }
          : null,
      })
    },

    setEditing: (editing) => set({ editing }),

    setEditable: (editable) => set({ editable }),

    setApplication: (application) => {
      const p = get().project
      if (!p) return
      set({
        application,
        project: { ...p, requirements: { ...p.requirements, targetApplication: application }, updatedAt: Date.now() },
      })
      get().compute()
      scheduleSave()
    },

    selectAp: (id) => {
      set({ selectedApId: id, selectedWallId: null, selectedIds: [id], editing: { kind: 'ap', id } })
    },

    selectWall: (id) => {
      set({ selectedWallId: id, selectedApId: null, selectedIds: [id], editing: { kind: 'wall', id } })
    },

    selectOnly: (id) => {
      const s = get()
      const { selectedApId, selectedWallId } = primaryFromIds([id], s.project)
      set({
        selectedIds: [id],
        selectedApId,
        selectedWallId,
        editing: selectedApId
          ? { kind: 'ap', id }
          : selectedWallId
            ? { kind: 'wall', id }
            : { kind: 'none' },
      })
    },

    toggleSelect: (id) => {
      const s = get()
      const on = s.selectedIds.includes(id)
      const ids = on ? s.selectedIds.filter((x) => x !== id) : [...s.selectedIds, id]
      const { selectedApId, selectedWallId } = primaryFromIds(ids, s.project)
      set({
        selectedIds: ids,
        selectedApId,
        selectedWallId,
        editing: ids.length
          ? {
              kind: selectedApId ? 'ap' : selectedWallId ? 'wall' : 'none',
              id: selectedApId ?? selectedWallId ?? undefined,
            }
          : null,
      })
    },

    clearSelection: () => set({ selectedApId: null, selectedWallId: null, selectedIds: [], editing: null }),

    translateSelection: (dx, dy) => {
      const s = get()
      if (!s.project || s.selectedIds.length === 0) return
      const ids = new Set(s.selectedIds)
      set({
        project: {
          ...s.project,
          aps: s.project.aps.map((a) => (ids.has(a.id) ? { ...a, x: a.x + dx, y: a.y + dy } : a)),
          walls: s.project.walls.map((w) =>
            ids.has(w.id)
              ? { ...w, start: { x: w.start.x + dx, y: w.start.y + dy }, end: { x: w.end.x + dx, y: w.end.y + dy } }
              : w,
          ),
          clients: s.project.clients.map((c) => (ids.has(c.id) ? { ...c, x: c.x + dx, y: c.y + dy } : c)),
          rooms: s.project.rooms.map((r) =>
            ids.has(r.id) ? { ...r, vertices: r.vertices.map((v) => ({ x: v.x + dx, y: v.y + dy })) } : r,
          ),
          updatedAt: Date.now(),
        },
      })
      scheduleCompute()
      scheduleSave()
    },

    removeSelected: () => {
      const s = get()
      if (!s.project || s.selectedIds.length === 0) return
      const ids = new Set(s.selectedIds)
      set({
        project: {
          ...s.project,
          aps: s.project.aps.filter((a) => !ids.has(a.id)),
          walls: s.project.walls.filter((w) => !ids.has(w.id)),
          clients: s.project.clients.filter((c) => !ids.has(c.id)),
          rooms: s.project.rooms.filter((r) => !ids.has(r.id)),
          updatedAt: Date.now(),
        },
        selectedIds: [],
        selectedApId: null,
        selectedWallId: null,
        editing: null,
        disabledAps: s.disabledAps.filter((x) => !ids.has(x)),
      })
      scheduleCompute()
      scheduleSave()
    },

    updateSelectedWalls: (patch) => {
      const s = get()
      if (!s.project || s.selectedIds.length === 0) return
      const ids = new Set(s.selectedIds)
      const walls = s.project.walls.map((w) => {
        if (!ids.has(w.id)) return w
        const mat = patch.material && patch.material !== w.material ? getMaterial(patch.material) : null
        return {
          ...w,
          ...patch,
          material: patch.material ?? w.material,
          att24: mat ? mat.att['2.4'] : w.att24,
          att5: mat ? mat.att['5'] : w.att5,
          att6: mat ? mat.att['6'] : w.att6,
        }
      })
      set({ project: { ...s.project, walls, updatedAt: Date.now() } })
      scheduleCompute()
      scheduleSave()
    },

    updateSelectedAps: (patch) => {
      const s = get()
      if (!s.project || s.selectedIds.length === 0) return
      const ids = new Set(s.selectedIds)
      const aps = s.project.aps.map((a) => (ids.has(a.id) ? { ...a, ...patch } : a))
      set({ project: { ...s.project, aps, updatedAt: Date.now() } })
      scheduleCompute()
      scheduleSave()
    },

    analyzePointAt: (x, y) => {
      const s = get()
      if (!s.project || !s.grid) return null
      return analyzePoint(s.project, s.floorId, s.band, x, y, s.apFilter)
    },

    compute: () => {
      const s = get()
      if (!s.project) return
      const floor = s.project.floors.find((f) => f.id === s.floorId)
      if (!floor) return

      const projectForCompute = s.disabledAps.length
        ? { ...s.project, aps: s.project.aps.map((a) => (s.disabledAps.includes(a.id) ? { ...a, enabled: false } : a)) }
        : s.project

      const built = buildComputeRequest(projectForCompute, {
        floorId: s.floorId,
        band: s.band,
        type: s.type,
        quality: s.quality,
        apFilter: s.apFilter,
      })

      if (!built) {
        set({ grid: null, gridApOrder: [], report: null, status: 'error', loading: false })
        return
      }

      const key = built.meta.settingsHash
      const cached = s.gridCache[key]
      if (cached) {
        set({ grid: cached, gridApOrder: s.cacheOrder[key] ?? [], status: 'done', progress: 1, loading: false })
        return
      }

      const seq = ++computeSeq
      const id = built.req.id
      set({ status: 'computing', loading: true, progress: 0, computeReady: true })

      computeHeatmap(built.req, (p) => {
        if (computeSeq === seq && p.id === id) set({ progress: p.progress })
      })
        .then((grid) => {
          if (computeSeq !== seq) return
          const order = built.req.aps.map((a) => a.id)
          const report = analyzeCoverage(get().project ?? projectForCompute, grid, get().band)
          set((st) => ({
            grid,
            gridApOrder: order,
            report,
            status: 'done',
            loading: false,
            progress: 1,
            gridCache: { ...st.gridCache, [key]: grid },
            cacheOrder: { ...st.cacheOrder, [key]: order },
          }))
        })
        .catch(() => {
          if (computeSeq === seq) set({ status: 'error', loading: false })
        })
    },

    loadProjects: async () => {
      const metas = await loadProjectMetas()
      const s = get()
      if (s.project) {
        const mine = { id: s.project.id, name: s.project.name, updatedAt: s.project.updatedAt, apCount: s.project.aps.length, floorCount: s.project.floors.length }
        const without = metas.filter((m) => m.id !== mine.id)
        set({ metas: [mine, ...without] })
      } else {
        set({ metas })
      }
    },

    openProject: async (id) => {
      const loaded = await loadProject(id)
      if (!loaded) return
      const p = withAutoCoverage(loaded)
      const floorId = p.floors[0]?.id ?? ''
      set({
        project: p,
        floorId,
        grid: null,
        gridApOrder: [],
        report: null,
        selectedApId: null,
        selectedWallId: null,
        selectedIds: [],
        status: 'idle',
      })
      get().compute()
      persist()
    },

    createProject: (name) => {
      const p = blankProject(name)
      set({ project: p, floorId: '', grid: null, report: null, selectedApId: null, selectedWallId: null, status: 'idle' })
      void saveProject(p)
      persist()
    },

    openDemo: () => {
      const p = withAutoCoverage(createDemoProject())
      set({
        project: p,
        floorId: p.floors[0]?.id ?? '',
        grid: null,
        gridApOrder: [],
        report: null,
        selectedApId: null,
        selectedWallId: null,
        selectedIds: [],
        status: 'idle',
      })
      void saveProject(p)
      persist()
    },

    removeProject: async (id) => {
      await deleteProject(id)
      const s = get()
      set({ metas: s.metas.filter((m) => m.id !== id) })
      if (s.project?.id === id) {
        set({ project: null, grid: null, gridApOrder: [], report: null, selectedApId: null, selectedWallId: null, selectedIds: [], status: 'idle' })
      }
    },

    addFloor: async (dataUrl, name) => {
      const img = new Image()
      img.src = dataUrl
      try {
        await img.decode()
      } catch {
        /* proceed with fallback dims */
      }
      const width = img.naturalWidth || 1000
      const height = img.naturalHeight || 800
      const s = get()
      if (!s.project) return
      const floor = {
        id: uid('floor'),
        name: name ?? `Floor ${s.project.floors.length + 1}`,
        image: dataUrl,
        imageWidth: width,
        imageHeight: height,
        metersPerPixel: 0.02,
        rotation: 0,
        visible: true,
        locked: false,
      }
      set({ project: { ...s.project, floors: [...s.project.floors, floor], updatedAt: Date.now() }, floorId: floor.id })
      get().compute()
      get().saveState()
      persist()
    },

    saveState: async () => {
      const p = get().project
      if (!p) return
      await saveProject(p)
      set({
        metas: get().metas.some((m) => m.id === p.id)
          ? get().metas.map((m) => (m.id === p.id ? { ...m, updatedAt: p.updatedAt, apCount: p.aps.length, floorCount: p.floors.length } : m))
          : [
              { id: p.id, name: p.name, updatedAt: p.updatedAt, apCount: p.aps.length, floorCount: p.floors.length },
              ...get().metas,
            ],
      })
    },

    restoreSession: async () => {
      if (typeof window === 'undefined') return
      try {
        const raw = localStorage.getItem(SESSION_KEY)
        if (!raw) return
        const last = JSON.parse(raw) as SessionShape
        if (!last.projectId) {
          await get().loadProjects()
          return
        }
        const p = await loadProject(last.projectId)
        if (p) {
          const floorId = p.floors.some((f) => f.id === last.floorId) ? last.floorId : p.floors[0]?.id ?? ''
          set({
            project: p,
            floorId,
            band: last.band ?? '2.4',
            type: last.type ?? 'rssi',
            quality: last.quality ?? 'medium',
            apFilter: last.apFilter ?? 'all',
            showContours: last.showContours ?? true,
            showGrid: last.showGrid ?? true,
            opacity: last.opacity ?? 0.85,
          })
          get().compute()
          return
        }
        await get().loadProjects()
      } catch {
        await get().loadProjects()
      }
    },

    addWall: (input) => {
      const s = get()
      if (!s.project) return
      const kind = input.kind ?? 'wall'
      const materialId =
        input.material ?? (kind !== 'open' ? s.wallSpec?.material ?? MATERIAL_BY_KIND[kind] : 'open') ?? 'concrete'
      const mat = getMaterial(materialId)
      const wall: Wall = {
        id: uid('wall'),
        floorId: s.floorId,
        kind,
        name: kind,
        start: input.start,
        end: input.end,
        material: mat.id,
        thicknessCm: input.thicknessCm ?? s.wallSpec?.thicknessCm ?? mat.defaultThicknessCm,
        heightCm: s.wallSpec?.heightCm ?? 300,
        att24: mat.att['2.4'],
        att5: mat.att['5'],
        att6: mat.att['6'],
      }
      set({
        project: { ...s.project, walls: [...s.project.walls, wall], updatedAt: Date.now() },
        selectedWallId: wall.id,
        selectedIds: [wall.id],
        editing: { kind: 'wall', id: wall.id },
      })
      scheduleCompute()
      scheduleSave()
    },

    updateWall: (id, patch) => {
      const s = get()
      if (!s.project) return
      const walls = s.project.walls.map((w) => {
        if (w.id !== id) return w
        const mat = patch.material && patch.material !== w.material ? getMaterial(patch.material) : null
        return {
          ...w,
          ...patch,
          material: patch.material ?? w.material,
          att24: mat ? mat.att['2.4'] : w.att24,
          att5: mat ? mat.att['5'] : w.att5,
          att6: mat ? mat.att['6'] : w.att6,
        }
      })
      set({ project: { ...s.project, walls, updatedAt: Date.now() } })
      scheduleCompute()
      scheduleSave()
    },

    removeWall: (id) => {
      const s = get()
      if (!s.project) return
      set({
        project: { ...s.project, walls: s.project.walls.filter((w) => w.id !== id), updatedAt: Date.now() },
        selectedWallId: s.selectedWallId === id ? null : s.selectedWallId,
        selectedIds: s.selectedIds.filter((x) => x !== id),
        editing: s.selectedWallId === id ? null : s.editing,
      })
      scheduleCompute()
      scheduleSave()
    },

    addAp: (x, y) => {
      const s = get()
      if (!s.project) return
      const profileId = s.apProfileId ?? ARUBA_AP25_PROFILE_ID
      const profile = getProfile(profileId)
      const radios = makeRadiosForProfile(profileId, DEFAULT_MAX_EIRP)
      const ap: Ap = {
        id: uid('ap'),
        name: `AP ${s.project.aps.length + 1}`,
        profileId,
        floorId: s.floorId,
        x,
        y,
        rotation: 0,
        heightM: 3,
        enabled: true,
        radios,
        notes: profile.model,
      }
      set({
        project: { ...s.project, aps: [...s.project.aps, ap], updatedAt: Date.now() },
        selectedApId: ap.id,
        selectedWallId: null,
        selectedIds: [ap.id],
        editing: { kind: 'ap', id: ap.id },
      })
      if (s.project.settings.coverageStandard === 'auto') {
        get().applyCoverageStandard('auto')
      } else {
        scheduleCompute()
        scheduleSave()
      }
    },

    updateApPosition: (id, point) => {
      const s = get()
      if (!s.project) return
      const aps = s.project.aps.map((a) => (a.id === id ? { ...a, x: point.x, y: point.y } : a))
      set({ project: { ...s.project, aps, updatedAt: Date.now() } })
      scheduleCompute()
      scheduleSave()
    },

    updateAp: (id, patch) => {
      const s = get()
      if (!s.project) return
      const aps = s.project.aps.map((a) => (a.id === id ? { ...a, ...patch } : a))
      set({ project: { ...s.project, aps, updatedAt: Date.now() } })
      scheduleCompute()
      scheduleSave()
    },

    removeAp: (id) => {
      const s = get()
      if (!s.project) return
      set({
        project: { ...s.project, aps: s.project.aps.filter((a) => a.id !== id), updatedAt: Date.now() },
        selectedApId: s.selectedApId === id ? null : s.selectedApId,
        selectedIds: s.selectedIds.filter((x) => x !== id),
        disabledAps: s.disabledAps.filter((x) => x !== id),
        editing: s.selectedApId === id ? null : s.editing,
      })
      scheduleCompute()
      scheduleSave()
    },

    addClient: (x, y) => {
      const s = get()
      if (!s.project) return
      const client: Client = {
        id: uid('client'),
        name: `Client ${s.project.clients.length + 1}`,
        floorId: s.floorId,
        x,
        y,
        kind: 'smartphone',
        requiredRssi: s.project.requirements.minRssi,
        requiredSnr: s.project.requirements.minSnr,
        expectedThroughputMbps: 200,
        priority: 3,
      }
      set({ project: { ...s.project, clients: [...s.project.clients, client], updatedAt: Date.now() } })
      scheduleSave()
    },

    updateClient: (id, patch) => {
      const s = get()
      if (!s.project) return
      const clients = s.project.clients.map((c) => (c.id === id ? { ...c, ...patch } : c))
      set({ project: { ...s.project, clients, updatedAt: Date.now() } })
      scheduleSave()
    },

    removeClient: (id) => {
      const s = get()
      if (!s.project) return
      set({
        project: { ...s.project, clients: s.project.clients.filter((c) => c.id !== id), updatedAt: Date.now() },
        selectedIds: s.selectedIds.filter((x) => x !== id),
      })
      scheduleSave()
    },

    addRoom: (vertices) => {
      const s = get()
      if (!s.project) return
      const room: Room = {
        id: uid('room'),
        floorId: s.floorId,
        name: `Room ${s.project.rooms.length + 1}`,
        vertices,
        requiredRssi: s.project.requirements.minRssi,
        requiredSnr: s.project.requirements.minSnr,
        clientDensity: 0.02,
        application: s.application,
      }
      set({ project: { ...s.project, rooms: [...s.project.rooms, room], updatedAt: Date.now() } })
      scheduleSave()
    },

    updateRoom: (id, patch) => {
      const s = get()
      if (!s.project) return
      const rooms = s.project.rooms.map((r) => (r.id === id ? { ...r, ...patch } : r))
      set({ project: { ...s.project, rooms, updatedAt: Date.now() } })
      scheduleSave()
    },

    removeRoom: (id) => {
      const s = get()
      if (!s.project) return
      set({
        project: { ...s.project, rooms: s.project.rooms.filter((r) => r.id !== id), updatedAt: Date.now() },
        selectedIds: s.selectedIds.filter((x) => x !== id),
      })
      scheduleSave()
    },

    updateRequirements: (patch) => {
      const s = get()
      if (!s.project) return
      set({ project: { ...s.project, requirements: { ...s.project.requirements, ...patch }, updatedAt: Date.now() } })
      get().compute()
      scheduleSave()
    },

    updateSettings: (patch) => {
      const s = get()
      if (!s.project) return
      set({ project: { ...s.project, settings: { ...s.project.settings, ...patch }, updatedAt: Date.now() } })
      get().compute()
      scheduleSave()
    },

    applyCoverageStandard: (id) => {
      const s = get()
      if (!s.project) return
      const standard =
        id === 'auto'
          ? coverageStandardForManufacturer(dominantManufacturer(s.project))
          : coverageStandardForId(id)
      set({
        project: {
          ...s.project,
          settings: { ...s.project.settings, coverageStandard: id },
          requirements: { ...s.project.requirements, ...standard.thresholds, rssiOnly: standard.rssiOnly },
          updatedAt: Date.now(),
        },
      })
      get().compute()
      scheduleSave()
    },
  }
})
