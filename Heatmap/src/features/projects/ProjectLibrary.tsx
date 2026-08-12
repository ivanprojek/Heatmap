'use client'

/**
 * Project library screen — shown when no project is open.
 *
 * Lists saved projects from IndexedDB, lets the user open/delete them, load
 * the built-in demo, or create a brand new project by name.
 */

import { useEffect, useState } from 'react'
import { useHeatmapStore } from '@/features/heatmap/heatmapStore'
import { fmtDate } from '@/lib/format'

export function ProjectLibrary() {
  const metas = useHeatmapStore((s) => s.metas)
  const loadProjects = useHeatmapStore((s) => s.loadProjects)
  const openProject = useHeatmapStore((s) => s.openProject)
  const openDemo = useHeatmapStore((s) => s.openDemo)
  const createProject = useHeatmapStore((s) => s.createProject)
  const removeProject = useHeatmapStore((s) => s.removeProject)

  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    void loadProjects()
  }, [loadProjects])

  const submit = () => {
    if (!name.trim()) return
    createProject(name.trim())
  }

  const onDelete = async (id: string, projectName: string) => {
    if (busy) return
    if (!confirm(`Hapus proyek "${projectName}"?`)) return
    setBusy(true)
    await removeProject(id)
    setBusy(false)
  }

  return (
    <div className="flex min-h-screen w-full items-start justify-center bg-slate-950 px-6 py-12 text-slate-200">
      <div className="w-full max-w-3xl">
        <header className="mb-8">
          <h1 className="text-2xl font-semibold text-white">WiFi Heatmap Planner</h1>
          <p className="mt-1 text-sm text-slate-400">
            Buat atau buka proyek untuk merencanakan dan menganalisis cakupan Wi-Fi.
          </p>
        </header>

        <div className="mb-8 rounded-xl border border-slate-800 bg-slate-900 p-5">
          {!creating ? (
            <div className="flex flex-col gap-4">
              <button
                onClick={() => setCreating(true)}
                className="rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-900 transition hover:bg-emerald-400"
              >
                + Proyek Baru
              </button>
              <button
                onClick={() => openDemo()}
                className="rounded-lg border border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-300 transition hover:bg-slate-800"
              >
                Muat Proyek Demo
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
                Proyek Baru
              </h2>
              <label className="flex flex-col gap-1 text-sm">
                <span className="text-slate-400">Nama proyek</span>
                <input
                  autoFocus
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') submit()
                  }}
                  placeholder="cth. Kantor Lantai 2"
                  className="rounded-md border border-slate-700 bg-slate-800 px-3 py-2 outline-none focus:border-emerald-500"
                />
              </label>
              <p className="text-xs text-slate-500">
                Denah lantai dapat diunggah setelah proyek terbuka.
              </p>
              <div className="flex gap-2">
                <button
                  onClick={submit}
                  disabled={!name.trim()}
                  className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-900 transition hover:bg-emerald-400 disabled:opacity-40"
                >
                  Buat Proyek
                </button>
                <button
                  onClick={() => {
                    setCreating(false)
                    setName('')
                  }}
                  className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300 transition hover:bg-slate-800"
                >
                  Batal
                </button>
              </div>
            </div>
          )}
        </div>

        <div>
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
            Proyek Tersimpan
          </h2>
          {metas.length === 0 ? (
            <p className="text-sm text-slate-500">
              Belum ada proyek tersimpan. Buat proyek baru atau muat demo.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {metas.map((m) => (
                <li
                  key={m.id}
                  className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900 px-4 py-3"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">{m.name}</div>
                    <div className="mt-0.5 text-xs text-slate-400">
                      {m.floorCount} lantai · {m.apCount} AP · diperbarui {fmtDate(m.updatedAt)}
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <button
                      onClick={() => void openProject(m.id)}
                      className="rounded-md bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-700"
                    >
                      Buka
                    </button>
                    <button
                      onClick={() => void onDelete(m.id, m.name)}
                      className="rounded-md border border-red-500/30 px-3 py-1.5 text-xs font-medium text-red-400 transition hover:bg-red-500/10"
                    >
                      Hapus
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}
