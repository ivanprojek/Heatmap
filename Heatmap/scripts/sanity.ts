/**
 * Ad-hoc engine sanity check (dev only). Run: npx tsx scripts/sanity.ts
 * Verifies the compute + coverage + contour pipeline on the demo project.
 */

import { createDemoProject } from '../src/lib/demo'
import { buildComputeRequest, computeHeatmap } from '../src/engine/heatmap/bridge'
import { analyzeCoverage } from '../src/engine/coverage/coverage'
import { analyzePoint } from '../src/engine/coverage/point'
import { analyzeChannels } from '../src/engine/channels/planning'
import { suggestApPlacement } from '../src/engine/coverage/placement'
import { extractContours } from '../src/engine/heatmap/contour'

function assert(cond: boolean, msg: string) {
  if (!cond) {
    console.error(`FAIL: ${msg}`)
    process.exitCode = 1
  } else {
    console.log(`ok: ${msg}`)
  }
}

async function main() {
  const project = createDemoProject()
  const floorId = project.floors[0].id

  for (const band of ['2.4', '5'] as const) {
    const built = buildComputeRequest(project, {
      floorId,
      band,
      type: 'rssi',
      quality: 'medium',
      apFilter: 'all',
      includeOtherFloors: false,
    })
    assert(!!built, `${band}: buildComputeRequest produced a request`)
    if (!built) continue

    const grid = await computeHeatmap(built.req)
    const report = analyzeCoverage(project, grid, band)

    let finite = 0
    for (let i = 0; i < grid.rssi.length; i++) {
      if (!Number.isNaN(grid.rssi[i])) finite++
    }
    assert(finite > 0, `${band}: grid has ${finite} valid cells`)
    assert(
      report.totalSampledCells === finite,
      `${band}: coverage report sampled ${report.totalSampledCells} == grid ${finite}`,
    )
    assert(
      report.overallRatio >= 0 && report.overallRatio <= 1,
      `${band}: overall ratio ${report.overallRatio.toFixed(3)} in [0,1]`,
    )
    assert(report.medianRssi < -30, `${band}: median RSSI ${report.medianRssi.toFixed(1)} dBm plausible`)
    assert(report.aps.length >= 3, `${band}: report has ${report.aps.length} AP stats`)
    assert(report.rooms.length === 3, `${band}: report has ${report.rooms.length} room summaries`)

    // Point analysis near an AP should give strong RSSI.
    const near = analyzePoint(project, floorId, band, 205, 175, 'all')
    assert(!!near, `${band}: point analysis near AP-A`)
    if (near) {
      assert(near.best.rssi > -55, `${band}: near-AP RSSI ${near.best.rssi.toFixed(1)} dBm is strong`)
      assert(near.alternatives.length === 2, `${band}: 2 alternative APs reported`)
    }

    // Contours (only exist if the RSSI field actually crosses the level).
    let mn = Infinity
    let mx = -Infinity
    for (let i = 0; i < grid.rssi.length; i++) {
      const v = grid.rssi[i]
      if (!Number.isNaN(v)) {
        if (v < mn) mn = v
        if (v > mx) mx = v
      }
    }
    const contourLevels = [-67, -75].filter((lv) => lv > mn && lv < mx)
    if (contourLevels.length > 0) {
      const contours = extractContours(
        grid.rssi,
        grid.meta.width,
        grid.meta.height,
        grid.meta.cellSize,
        grid.meta.offsetX,
        grid.meta.offsetY,
        contourLevels,
      )
      assert(contours.length > 0, `${band}: rssi contours extracted for ${contourLevels.join(',')}`)
    } else {
      console.log(`skip: ${band} rssi range ${mn.toFixed(1)}..${mx.toFixed(1)} dBm doesn't cross a contour level`)
    }
  }

  // Synthetic radial field: must produce closed contour rings.
  {
    const w = 40
    const h = 40
    const cell = 8
    const values = new Float32Array(w * h)
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const d = Math.hypot(i - 20, j - 20)
        values[i + j * w] = -30 - d * 3 // -30 at centre, dropping outward
      }
    }
    const c = extractContours(values, w, h, cell, 0, 0, [-60, -75])
    assert(c.some((r) => r.level === -60 && r.polylines.length > 0), 'synthetic: -60 contour rings extracted')
    assert(c.some((r) => r.level === -75 && r.polylines.length > 0), 'synthetic: -75 contour rings extracted')
  }

  // Channel analysis (5 GHz).
  const ch = analyzeChannels(project, '5', floorId)
  assert(ch.links.length === 3, `channel: 3 inter-AP links (got ${ch.links.length})`)
  assert(Object.keys(ch.current.channels).length === 3, 'channel: current plan covers 3 APs')

  // Placement heuristic.
  const suggestions = suggestApPlacement(project, floorId)
  assert(suggestions.length >= 3, `placement: ${suggestions.length} suggestions for 3 rooms`)

  console.log('sanity complete')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
