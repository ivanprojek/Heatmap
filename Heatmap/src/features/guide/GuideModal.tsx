'use client'

/**
 * Panduan & simulasi — tombol "?" di kanan-bawah membuka panel berisi
 * panduan langkah-demi-langkah, simulasi interaktif (kanvas mandiri), dan
 * daftar pintasan keyboard.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { distToSegment, segmentHitsThickWall } from '@/engine/walls/geometry'
import { getMaterial, MATERIALS } from '@/engine/walls/materials'
import type { Band, Point } from '@/lib/types'

// ---------- konstanta simulasi ----------
const FLOOR_W = 640
const FLOOR_H = 420
const MPP = 0.05
const CELL = 14
const DEMO_BAND: Band = '5'
const F_MHZ = 5180
const DPR = 2

type DemoWall = {
  id: string
  start: Point
  end: Point
  material: string
  thicknessCm: number
  att: Record<Band, number>
}
type DemoAp = { id: string; name: string; x: number; y: number; txDb: number }
type DemoTool = 'select' | 'add-ap' | 'add-wall'
type DemoSel = { kind: 'ap' | 'wall'; id: string } | null

// ---------- panduan statis ----------

const TABS = [
  { id: 'panduan', label: 'Panduan' },
  { id: 'simulasi', label: 'Simulasi' },
  { id: 'pintasan', label: 'Pintasan' },
] as const
type TabId = (typeof TABS)[number]['id']

export function GuideButton() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        aria-label="Panduan & simulasi"
        title="Panduan & simulasi"
        onClick={() => setOpen(true)}
        className="fixed bottom-4 right-4 z-50 flex h-11 w-11 items-center justify-center rounded-full bg-emerald-500 text-lg font-bold text-slate-900 shadow-lg transition hover:scale-105 hover:bg-emerald-400"
      >
        ?
      </button>
      {open && <GuideModal onClose={() => setOpen(false)} />}
    </>
  )
}

function GuideModal({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<TabId>('panduan')
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onClick={onClose}
    >
      <div
        className="flex h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 px-4 py-3">
          <h2 className="text-sm font-semibold text-slate-100">Panduan & Simulasi — WIFOM Planner</h2>
          <div className="flex items-center gap-1 rounded-lg bg-slate-800 p-1">
            {TABS.map((t) => (
              <button
                key={t.id}
                className={
                  tab === t.id
                    ? 'rounded-md bg-slate-200 px-3 py-1 text-xs font-medium text-slate-900'
                    : 'rounded-md px-3 py-1 text-xs text-slate-400 hover:text-slate-200'
                }
                onClick={() => setTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
          <button
            aria-label="Tutup"
            onClick={onClose}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
          >
            ✕
          </button>
        </div>
        <div className="flex min-h-0 flex-1 flex-col">
          {tab === 'panduan' && <PanduanContent />}
          {tab === 'simulasi' && <SimulationCanvas onClose={onClose} />}
          {tab === 'pintasan' && <PintasanContent />}
        </div>
      </div>
    </div>
  )
}

function Section({ num, title, children }: { num: number; title: string; children: ReactNode }) {
  return (
    <section className="rounded-lg border border-slate-800 bg-slate-800/30 p-3">
      <h3 className="mb-1 text-xs font-semibold uppercase tracking-wider text-emerald-400">
        {num}. {title}
      </h3>
      <div className="text-sm leading-relaxed text-slate-300">{children}</div>
    </section>
  )
}

function kbd(children: ReactNode) {
  return (
    <kbd className="rounded bg-slate-700 px-1 py-0.5 font-mono text-[10px]">{children}</kbd>
  )
}

function PanduanContent() {
  return (
    <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-4">
      <p className="text-sm text-slate-400">
        Berikut cara menggunakan WIFOM Planner secara bertahap. Buka tab{' '}
        <b className="text-slate-200">Simulasi</b> untuk mencoba langsung tanpa mengubah proyek.
      </p>
      <Section num={1} title="Buat Proyek & Denah">
        Di halaman <b>Daftar Proyek</b>: isi nama proyek, unggah gambar denah (PNG/JPG, opsional),
        lalu masukkan <b>lebar ruangan yang diketahui</b> agar skala (m/px) dihitung otomatis. Tekan{' '}
        <b>Buat Proyek</b>, atau muat proyek demo untuk melihat contoh.
      </Section>
      <Section num={2} title="Kenali Panel">
        Panel kiri berisi <b>Project</b>, <b>Tools</b>, <b>Floor</b>, <b>Band</b>, <b>Heatmap</b>,{' '}
        <b>Quality</b>, dan <b>AP Filter</b>. Panel kanan menampilkan laporan coverage dan legenda.
        Di tengah adalah kanvas denah.
      </Section>
      <Section num={3} title="Tambah AP (Access Point)">
        Pilih alat <b>Tambah AP</b>, pilih <b>Model WiFi</b> (mis. Aruba, Ruckus), lalu klik lokasi
        di denah. Setelah ditempatkan, AP bisa dipilih untuk diubah nama, model, tinggi, status
        radio (2.4/5/6 GHz), kanal, lebar kanal, dan daya pancar — atau dihapus.
      </Section>
      <Section num={4} title="Tambah Dinding / Pintu / Jendela">
        Pilih alat <b>Tambah Dinding</b>, <b>Pintu</b>, atau <b>Jendela</b>. Panel kanan otomatis
        menampilkan <b>pilihan spek</b>: Material (Beton, Bata, Drywall, Kaca, Logam — nilai redaman
        dB@band ditampilkan), Ketebalan (cm) dan Tinggi (cm). Lalu <b>klik di denah untuk
        menempatkan titik awal</b>, dan <b>seret atau klik titik kedua</b> untuk menyelesaikan.
        Titik ujung dinding <b>otomatis menempel (snap)</b> ke ujung dinding terdekat sehingga
        tidak ada celah antar dinding. Mode tetap aktif untuk menggambar berikutnya; tekan{' '}
        {kbd('ESC')} untuk berhenti. Ketebalan &amp; tinggi ikut memengaruhi perhitungan sinyal.
      </Section>
      <Section num={5} title="Atur Band & Heatmap">
        Pilih pita frekuensi <b>2.4 / 5 / 6 GHz</b> dan jenis tampilan:{' '}
        <b>Signal, SNR, Coverage, Channel, Interference, Capacity, Data Rate</b>. Naikkan{' '}
        <b>Quality</b> ke High untuk resolusi lebih detail. Nyalakan <b>Contour lines</b> dan{' '}
        <b>AP Filter</b> sesuai kebutuhan.
      </Section>
      <Section num={6} title="Analisis & Laporan">
          Panel kanan menunjukkan <b>Coverage Score</b> (persentase area tertutup, median/worst RSSI
          &amp; SNR), tabel coverage per ruangan, <b>Dead Zones</b>, dan statistik per AP. Tunggu
          status <i>Computing…</i> sampai selesai.
          <p className="mt-2 text-xs text-slate-400">
            <b className="text-slate-200">Standar coverage:</b> area hijau = AP terkuat mampu
            mempertahankan <b>MCS8 (256-QAM, ±103 Mbps @ 20 MHz)</b> — ambang RSSI/SNR-nya diambil
            dari sensitivitas receiver IEEE 802.11 (dipakai oleh Ekahau/Hamina/Cisco). Kuning = MCS6
            (64-QAM, ±77 Mbps), oranye = MCS1 (koneksi dasar), merah = di bawah sensitivitas radio.
            Propagasi memakai model ITU-R P.1238-11 (N=30 untuk 2.4 GHz, N=31 untuk 5/6 GHz) ditambah
            atenuasi dinding material (beton dll). Ambang tetap bisa diubah di pengaturan proyek.
          </p>
        </Section>
      <Section num={7} title="Navigasi Denah">
        Seret denah untuk menggeser, gunakan roda mouse untuk zoom, atau tekan{' '}
        {kbd('↑')} {kbd('↓')} {kbd('←')} {kbd('→')} untuk menggeser denah dari keyboard. Jika
        ada objek yang dipilih (alat Pilih), tombol panah akan memindahkan objek terpilih sekaligus.
      </Section>
      <Section num={8} title="Pilih & Edit Banyak Objek">
        Gunakan alat <b>Pilih</b>, lalu <b>tarik kotak</b> di area kosong untuk memilih banyak
        objek sekaligus, atau tahan {kbd('Shift')} sambil mengklik untuk menambah/mengurangi pilihan.
        Setelah terpilih, objek bisa digeser bersama (seret atau tombol panah), dihapus sekaligus
        dengan {kbd('Delete')}, dan diedit massal lewat panel kanan (material, ketebalan, tinggi,
        rotasi, dan lainnya).
      </Section>
    </div>
  )
}

function PintasanContent() {
  const rows: { keys: ReactNode; desc: string }[] = [
    { keys: kbd('ESC'), desc: 'Berhenti menggambar dinding / kembali ke alat Pilih' },
    { keys: kbd('Roda mouse'), desc: 'Zoom in / out denah' },
    { keys: kbd('Seret'), desc: 'Geser (pan) denah' },
    { keys: kbd('↑ ↓ ← →'), desc: 'Geser denah (tanpa pilihan) / pindahkan objek terpilih (alat Pilih)' },
    { keys: kbd('Seret kotak'), desc: 'Pilih banyak objek sekaligus (alat Pilih)' },
    { keys: kbd('Shift + klik'), desc: 'Tambah / kurangi pilihan objek' },
    { keys: kbd('Delete'), desc: 'Hapus semua objek yang dipilih' },
    { keys: kbd('Klik → seret'), desc: 'Tempatkan titik awal dinding, lalu seret ke titik akhir' },
    { keys: kbd('Klik dua titik'), desc: 'Alternatif: klik titik awal lalu klik titik kedua (alat dinding)' },
    { keys: kbd('Klik'), desc: 'Menempatkan AP (alat Tambah AP)' },
    { keys: kbd('Klik'), desc: 'Memilih AP/dinding untuk diedit (alat Pilih)' },
    { keys: kbd('+ / −'), desc: 'Zoom in / out via tombol' },
    { keys: kbd('⤢'), desc: 'Pas denah ke layar (fit)' },
    { keys: kbd('1:1'), desc: 'Reset ukuran asli denah' },
  ]
  return (
    <div className="flex-1 overflow-y-auto p-4">
      <div className="flex flex-col gap-1.5">
        {rows.map((r, i) => (
          <div
            key={i}
            className="flex items-center gap-3 rounded-lg border border-slate-800 bg-slate-800/30 px-3 py-2"
          >
            <span className="w-28 shrink-0 text-left">{r.keys}</span>
            <span className="text-sm text-slate-300">{r.desc}</span>
          </div>
        ))}
      </div>
      <p className="mt-4 text-xs text-slate-500">
        Simulasi di panel berikutnya memakai pintasan yang sama dengan aplikasi asli.
      </p>
    </div>
  )
}

// ---------- simulasi interaktif ----------

function seedWalls(): DemoWall[] {
  const concrete = getMaterial('concrete')
  const drywall = getMaterial('drywall')
  return [
    {
      id: 'w1',
      start: { x: 340, y: 0 },
      end: { x: 340, y: 300 },
      material: 'concrete',
      thicknessCm: concrete.defaultThicknessCm,
      att: concrete.att,
    },
    {
      id: 'w2',
      start: { x: 100, y: 240 },
      end: { x: 560, y: 240 },
      material: 'drywall',
      thicknessCm: drywall.defaultThicknessCm,
      att: drywall.att,
    },
  ]
}

function seedAps(): DemoAp[] {
  return [
    { id: 'ap1', name: 'AP Lobby', x: 200, y: 120, txDb: 20 },
    { id: 'ap2', name: 'AP Rapat', x: 470, y: 320, txDb: 18 },
  ]
}

function bestRssi(aps: DemoAp[], walls: DemoWall[], p: Point): number {
  let best = -110
  for (const ap of aps) {
    const distM = Math.max(0.1, Math.hypot(ap.x - p.x, ap.y - p.y) * MPP)
    let loss = 20 * Math.log10(distM) + 20 * Math.log10(F_MHZ) - 27.55
    for (const w of walls) {
      const halfPx = Math.max(0.5, w.thicknessCm / 100 / MPP / 2)
      if (segmentHitsThickWall({ x: ap.x, y: ap.y }, p, w.start, w.end, halfPx)) {
        loss += w.att[DEMO_BAND]
      }
    }
    best = Math.max(best, ap.txDb - loss)
  }
  return best
}

function computeHeat(aps: DemoAp[], walls: DemoWall[]) {
  const cols = Math.ceil(FLOOR_W / CELL)
  const rows = Math.ceil(FLOOR_H / CELL)
  const data: number[] = new Array(cols * rows)
  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      data[cy * cols + cx] = bestRssi(aps, walls, {
        x: cx * CELL + CELL / 2,
        y: cy * CELL + CELL / 2,
      })
    }
  }
  return { cols, rows, data }
}

function rssiColor(rssi: number): string {
  const t = Math.max(0, Math.min(1, (rssi + 95) / 55))
  return `rgba(60,130,220,${(0.25 + t * 0.65).toFixed(3)})`
}

function rssiQuality(rssi: number): { label: string; cls: string } {
  if (rssi >= -50) return { label: 'Bagus', cls: 'text-emerald-400' }
  if (rssi >= -60) return { label: 'Cukup', cls: 'text-lime-300' }
  if (rssi >= -70) return { label: 'Lemah', cls: 'text-amber-300' }
  return { label: 'Sangat lemah', cls: 'text-red-400' }
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

const TOOL_LABELS: Record<DemoTool, string> = {
  select: 'Pilih',
  'add-ap': 'Tambah AP',
  'add-wall': 'Tambah Dinding',
}

function SimulationCanvas({ onClose }: { onClose: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [tool, setTool] = useState<DemoTool>('select')
  const [activeMaterial, setActiveMaterial] = useState('concrete')
  const [aps, setAps] = useState<DemoAp[]>(() => seedAps())
  const [walls, setWalls] = useState<DemoWall[]>(() => seedWalls())
  const [draft, setDraft] = useState<Point | null>(null)
  const [hover, setHover] = useState<Point | null>(null)
  const [sel, setSel] = useState<DemoSel>(null)
  const [view, setView] = useState({ x: 0, y: 0, scale: 1 })
  const viewRef = useRef(view)
  const dragRef = useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null)
  const suppressClickRef = useRef(false)
  const wallSeqRef = useRef(100)
  const apSeqRef = useRef(100)

  const heat = useMemo(() => computeHeat(aps, walls), [aps, walls])
  const activeMat = getMaterial(activeMaterial)

  const draw = () => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const v = viewRef.current
    const rect = canvas.getBoundingClientRect()
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0)
    ctx.clearRect(0, 0, rect.width, rect.height)
    ctx.fillStyle = '#0a1120'
    ctx.fillRect(0, 0, rect.width, rect.height)

    ctx.save()
    ctx.translate(v.x, v.y)
    ctx.scale(v.scale, v.scale)

    for (let cy = 0; cy < heat.rows; cy++) {
      for (let cx = 0; cx < heat.cols; cx++) {
        ctx.fillStyle = rssiColor(heat.data[cy * heat.cols + cx])
        ctx.fillRect(cx * CELL, cy * CELL, CELL + 0.5, CELL + 0.5)
      }
    }

    ctx.strokeStyle = 'rgba(148,163,184,0.08)'
    ctx.lineWidth = 1
    ctx.beginPath()
    for (let gx = 0; gx <= FLOOR_W; gx += 40) {
      ctx.moveTo(gx, 0)
      ctx.lineTo(gx, FLOOR_H)
    }
    for (let gy = 0; gy <= FLOOR_H; gy += 40) {
      ctx.moveTo(0, gy)
      ctx.lineTo(FLOOR_W, gy)
    }
    ctx.stroke()

    if (sel?.kind === 'wall') {
      const w = walls.find((x) => x.id === sel.id)
      if (w) {
        const px = Math.max(2, w.thicknessCm / 100 / MPP)
        ctx.strokeStyle = 'rgba(251,191,36,0.9)'
        ctx.lineWidth = px + 4
        ctx.lineCap = 'butt'
        ctx.beginPath()
        ctx.moveTo(w.start.x, w.start.y)
        ctx.lineTo(w.end.x, w.end.y)
        ctx.stroke()
      }
    }

    for (const w of walls) {
      const mat = getMaterial(w.material)
      const px = Math.max(2, w.thicknessCm / 100 / MPP)
      ctx.strokeStyle = mat.color
      ctx.lineWidth = px
      ctx.lineCap = 'butt'
      ctx.beginPath()
      ctx.moveTo(w.start.x, w.start.y)
      ctx.lineTo(w.end.x, w.end.y)
      ctx.stroke()
    }

    if (draft && hover) {
      const px = Math.max(2, activeMat.defaultThicknessCm / 100 / MPP)
      ctx.setLineDash([5, 4])
      ctx.strokeStyle = 'rgba(255,255,255,0.9)'
      ctx.lineWidth = px
      ctx.lineCap = 'butt'
      ctx.beginPath()
      ctx.moveTo(draft.x, draft.y)
      ctx.lineTo(hover.x, hover.y)
      ctx.stroke()
      ctx.setLineDash([])
      ctx.beginPath()
      ctx.arc(draft.x, draft.y, 4, 0, Math.PI * 2)
      ctx.fillStyle = '#ffffff'
      ctx.fill()
    }

    for (const a of aps) {
      const isSel = sel?.kind === 'ap' && sel.id === a.id
      ctx.beginPath()
      ctx.arc(a.x, a.y, 7, 0, Math.PI * 2)
      ctx.fillStyle = '#10b981'
      ctx.fill()
      ctx.lineWidth = isSel ? 3 : 1.5
      ctx.strokeStyle = isSel ? 'rgba(251,191,36,0.9)' : 'rgba(255,255,255,0.7)'
      ctx.stroke()
      if (v.scale > 0.55) {
        ctx.fillStyle = 'rgba(255,255,255,0.85)'
        ctx.font = '600 11px ui-sans-serif, system-ui'
        ctx.textAlign = 'left'
        ctx.textBaseline = 'bottom'
        ctx.fillText(a.name, a.x + 11, a.y - 7)
      }
    }

    ctx.restore()

    if (hover) {
      const sx = hover.x * v.scale + v.x
      const sy = hover.y * v.scale + v.y
      ctx.strokeStyle = 'rgba(255,255,255,0.15)'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(sx, 0)
      ctx.lineTo(sx, rect.height)
      ctx.moveTo(0, sy)
      ctx.lineTo(rect.width, sy)
      ctx.stroke()

      const rssi = bestRssi(aps, walls, hover)
      const q = rssiQuality(rssi)
      const label = `${q.label} · ${Math.round(rssi)} dBm`
      ctx.font = '600 12px ui-sans-serif, system-ui'
      ctx.textAlign = 'right'
      ctx.textBaseline = 'top'
      const tw = ctx.measureText(label).width
      const bw = tw + 18
      const bh = 22
      ctx.fillStyle = 'rgba(15,23,42,0.88)'
      roundRectPath(ctx, rect.width - bw - 8, 8, bw, bh, 6)
      ctx.fill()
      ctx.strokeStyle = 'rgba(148,163,184,0.4)'
      ctx.stroke()
      ctx.fillStyle = q.cls
      ctx.fillText(label, rect.width - 17, 14)
    }
  }

  useEffect(() => {
    draw()
  })

  const fitView = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return
    const scale = Math.min(rect.width / FLOOR_W, rect.height / FLOOR_H) * 0.96
    const nx = (rect.width - FLOOR_W * scale) / 2
    const ny = (rect.height - FLOOR_H * scale) / 2
    viewRef.current = { x: nx, y: ny, scale }
    setView(viewRef.current)
  }, [])

  useEffect(() => {
    const fit = () => {
      fitView()
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [fitView])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (tool === 'add-wall') {
        setDraft(null)
        setTool('select')
      } else if (tool === 'add-ap') {
        setTool('select')
      } else {
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [tool, onClose])

  const toImage = (clientX: number, clientY: number): Point => {
    const rect = canvasRef.current!.getBoundingClientRect()
    const v = viewRef.current
    return {
      x: (clientX - rect.left - v.x) / v.scale,
      y: (clientY - rect.top - v.y) / v.scale,
    }
  }

  const zoomBy = (factor: number) => {
    const rect = canvasRef.current!.getBoundingClientRect()
    const v = viewRef.current
    const mx = rect.width / 2
    const my = rect.height / 2
    const ns = Math.min(4, Math.max(0.2, v.scale * factor))
    const nx = mx - ((mx - v.x) * ns) / v.scale
    const ny = my - ((my - v.y) * ns) / v.scale
    viewRef.current = { x: nx, y: ny, scale: ns }
    setView(viewRef.current)
  }

  const resetScale = () => {
    viewRef.current = { x: 0, y: 0, scale: 1 }
    setView(viewRef.current)
  }

  const hitTest = (p: Point): DemoSel => {
    for (const a of aps) {
      if (Math.hypot(a.x - p.x, a.y - p.y) < 12) return { kind: 'ap', id: a.id }
    }
    for (const w of walls) {
      const halfPx = Math.max(0.5, w.thicknessCm / 100 / MPP / 2)
      if (distToSegment(p, w.start, w.end) <= halfPx + 2) return { kind: 'wall', id: w.id }
    }
    return null
  }

  const addAp = (p: Point) => {
    setAps((as) => [
      ...as,
      { id: `ap${apSeqRef.current++}`, name: `AP ${as.length + 1}`, x: p.x, y: p.y, txDb: 20 },
    ])
  }

  const addWall = (a: Point, b: Point) => {
    setWalls((ws) => [
      ...ws,
      {
        id: `w${wallSeqRef.current++}`,
        start: a,
        end: b,
        material: activeMaterial,
        thicknessCm: activeMat.defaultThicknessCm,
        att: activeMat.att,
      },
    ])
  }

  const resetDemo = () => {
    setAps(seedAps())
    setWalls(seedWalls())
    setDraft(null)
    setSel(null)
    setHover(null)
    fitView()
  }

  const onMouseDown = (e: React.MouseEvent) => {
    const v = viewRef.current
    dragRef.current = { sx: e.clientX, sy: e.clientY, ox: v.x, oy: v.y }
    suppressClickRef.current = false
  }

  const onMouseMove = (e: React.MouseEvent) => {
    const d = dragRef.current
    if (d) {
      if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 3) {
        suppressClickRef.current = true
      }
      const v = viewRef.current
      viewRef.current = { x: d.ox + e.clientX - d.sx, y: d.oy + e.clientY - d.sy, scale: v.scale }
      setView(viewRef.current)
      return
    }
    setHover(toImage(e.clientX, e.clientY))
  }

  const onMouseUp = () => {
    dragRef.current = null
  }

  const onClick = (e: React.MouseEvent) => {
    if (suppressClickRef.current) return
    const p = toImage(e.clientX, e.clientY)
    if (tool === 'add-ap') {
      addAp(p)
      return
    }
    if (tool === 'add-wall') {
      if (!draft) {
        setDraft(p)
      } else {
        addWall(draft, p)
        setDraft(null)
      }
      return
    }
    setSel(hitTest(p))
  }

  const hint =
    tool === 'add-ap'
      ? 'Klik di denah untuk menempatkan AP.'
      : tool === 'add-wall'
        ? draft
          ? 'Klik titik kedua untuk menyelesaikan dinding.'
          : 'Klik titik pertama, lalu klik titik kedua.'
        : 'Seret untuk menggeser denah · gulir untuk zoom · klik AP/dinding untuk memilih.'

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-slate-950">
      <div className="relative flex min-h-0 flex-1 items-center justify-center p-3">
        <canvas
          ref={canvasRef}
          width={FLOOR_W * DPR}
          height={FLOOR_H * DPR}
          className="h-full max-w-full shadow-lg ring-1 ring-slate-800"
          style={{ aspectRatio: `${FLOOR_W} / ${FLOOR_H}` }}
          onMouseDown={onMouseDown}
          onMouseMove={onMouseMove}
          onMouseUp={onMouseUp}
          onClick={onClick}
          onWheel={(e) => zoomBy(e.deltaY > 0 ? 0.9 : 1.1)}
        />
        <div className="absolute bottom-4 right-4 flex flex-col gap-1">
          <button
            title="Perbesar (zoom in)"
            onClick={() => zoomBy(1.25)}
            className="flex h-8 w-8 items-center justify-center rounded-md bg-slate-800 text-sm text-slate-200 shadow transition hover:bg-slate-700"
          >
            +
          </button>
          <button
            title="Perkecil (zoom out)"
            onClick={() => zoomBy(0.8)}
            className="flex h-8 w-8 items-center justify-center rounded-md bg-slate-800 text-sm text-slate-200 shadow transition hover:bg-slate-700"
          >
            −
          </button>
          <button
            title="Sesuaikan tampilan (fit denah)"
            onClick={fitView}
            className="flex h-8 w-8 items-center justify-center rounded-md bg-slate-800 text-xs text-slate-200 shadow transition hover:bg-slate-700"
          >
            ⤢
          </button>
          <button
            title="Reset zoom (100%)"
            onClick={resetScale}
            className="flex h-8 w-8 items-center justify-center rounded-md bg-slate-800 text-[10px] font-bold text-slate-200 shadow transition hover:bg-slate-700"
          >
            1:1
          </button>
        </div>
        <div className="absolute bottom-4 left-4 flex flex-col gap-1">
          {['-95', '-70', '-60', '-50', '-40'].map((lbl, i) => (
            <div key={lbl} className="flex items-center gap-1.5 text-[10px] text-slate-400">
              <span
                className="inline-block h-2.5 w-6 rounded-sm"
                style={{ background: rssiColor(-95 + (i / 4) * 55) }}
              />
              {lbl} dBm
            </div>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-slate-800 bg-slate-900 px-3 py-2">
        <div className="flex gap-1 rounded-lg bg-slate-800 p-1">
          {(Object.keys(TOOL_LABELS) as DemoTool[]).map((t) => (
            <button
              key={t}
              className={
                tool === t
                  ? 'rounded-md bg-slate-200 px-2.5 py-1 text-xs font-medium text-slate-900'
                  : 'rounded-md px-2.5 py-1 text-xs text-slate-400 hover:text-slate-200'
              }
              onClick={() => setTool(t)}
            >
              {TOOL_LABELS[t]}
            </button>
          ))}
        </div>
        {tool === 'add-wall' && (
          <div className="flex items-center gap-1">
            {MATERIALS.filter((m) => !m.isOpen).map((m) => (
              <button
                key={m.id}
                title={`${m.labelId} · ${m.att['5']} dB@5G`}
                className={`flex h-7 items-center gap-1 rounded-md px-1.5 text-[10px] transition ${
                  activeMaterial === m.id ? 'bg-slate-700 text-white' : 'text-slate-400 hover:bg-slate-800'
                }`}
                onClick={() => setActiveMaterial(m.id)}
              >
                <span className="h-3 w-3 rounded-sm border border-black/40" style={{ background: m.color }} />
                {m.labelId}
              </button>
            ))}
          </div>
        )}
        <p className="min-w-0 flex-1 truncate text-[11px] text-slate-500">{hint}</p>
        <button
          onClick={resetDemo}
          className="rounded-md border border-slate-700 px-2 py-1 text-[11px] text-slate-300 transition hover:bg-slate-800"
        >
          Reset demo
        </button>
      </div>
    </div>
  )
}
