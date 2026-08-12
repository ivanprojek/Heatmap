/**
 * Project persistence on top of IndexedDB via `idb-keyval`.
 *
 * Projects are stored under a single store key as a map of id → Project.
 * The meta list (for the project library screen) is derived on read.
 *
 * All functions are async and should only be called from the browser
 * (they are never invoked during SSR — the library screen loads them in an
 * effect).
 */

import { get, set } from 'idb-keyval'
import type { Project, ProjectMeta } from '@/lib/types'

const PROJECTS_KEY = 'wifi-heatmap-projects'

function toMeta(p: Project): ProjectMeta {
  return {
    id: p.id,
    name: p.name,
    updatedAt: p.updatedAt,
    apCount: p.aps.length,
    floorCount: p.floors.length,
  }
}

/** All saved projects (full objects). */
export async function loadAllProjects(): Promise<Project[]> {
  const map = (await get<Record<string, Project>>(PROJECTS_KEY)) ?? {}
  return Object.values(map).sort((a, b) => b.updatedAt - a.updatedAt)
}

/** Lightweight list for the library screen. */
export async function loadProjectMetas(): Promise<ProjectMeta[]> {
  const projects = await loadAllProjects()
  return projects.map(toMeta)
}

export async function loadProject(id: string): Promise<Project | null> {
  const map = (await get<Record<string, Project>>(PROJECTS_KEY)) ?? {}
  return map[id] ?? null
}

/** Insert or update a project. */
export async function saveProject(project: Project): Promise<void> {
  const map = (await get<Record<string, Project>>(PROJECTS_KEY)) ?? {}
  map[project.id] = project
  await set(PROJECTS_KEY, map)
}

export async function deleteProject(id: string): Promise<void> {
  const map = (await get<Record<string, Project>>(PROJECTS_KEY)) ?? {}
  delete map[id]
  await set(PROJECTS_KEY, map)
}
