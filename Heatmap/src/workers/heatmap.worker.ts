/**
 * Heatmap Web Worker entry point.
 *
 * Receives a ComputeRequest, runs the pure computation off the main thread
 * and transfers the resulting typed arrays back without copying.
 */

import { computeGrid, type ComputeRequest } from '@/engine/heatmap/compute'

export interface WorkerRequest {
  type: 'compute'
  id: string
  req: ComputeRequest
}

const ctx = self as unknown as {
  postMessage(message: unknown, transfer?: Transferable[]): void
  onmessage: ((this: Worker, ev: MessageEvent<WorkerRequest>) => void) | null
}

ctx.onmessage = (ev: MessageEvent<WorkerRequest>) => {
  const msg = ev.data
  if (msg.type !== 'compute') return
  try {
    const grid = computeGrid(msg.req, (p) => {
      ctx.postMessage({ type: 'progress', ...p, id: msg.id })
    })
    ctx.postMessage(
      {
        type: 'done',
        id: msg.id,
        grid: {
          meta: grid.meta,
          rssi: grid.rssi.buffer,
          snr: grid.snr.buffer,
          pathLoss: grid.pathLoss.buffer,
          wallAtt: grid.wallAtt.buffer,
          wallCount: grid.wallCount.buffer,
          distance: grid.distance.buffer,
          dataRate: grid.dataRate.buffer,
          channel: grid.channel.buffer,
          interferenceDbm: grid.interferenceDbm.buffer,
          interferenceOverNoiseDb: grid.interferenceOverNoiseDb.buffer,
          capacity: grid.capacity.buffer,
          bestApIndex: grid.bestApIndex.buffer,
          snrOfBest: grid.snrOfBest.buffer,
        },
      },
      // Transfer the buffers to avoid copying.
      [
        grid.rssi.buffer,
        grid.snr.buffer,
        grid.pathLoss.buffer,
        grid.wallAtt.buffer,
        grid.wallCount.buffer,
        grid.distance.buffer,
        grid.dataRate.buffer,
        grid.channel.buffer,
        grid.interferenceDbm.buffer,
        grid.interferenceOverNoiseDb.buffer,
        grid.capacity.buffer,
        grid.bestApIndex.buffer,
        grid.snrOfBest.buffer,
      ],
    )
  } catch (err) {
    ctx.postMessage({
      type: 'error',
      id: msg.id,
      message: err instanceof Error ? err.message : String(err),
    })
  }
}
