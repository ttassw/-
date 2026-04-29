export type CanvasPerformanceDiagnosticEvent = Record<string, unknown> & {
  kind: string
}

type CanvasPerformanceDiagnosticStore = {
  events: Array<Record<string, unknown>>
  counters?: Record<string, number>
  state?: Record<string, unknown>
}

declare global {
  interface Window {
    __roleFlowMediaDebug?: CanvasPerformanceDiagnosticStore
  }
}

const canvasDiagnosticsFlag = 'role-flow:canvas-diagnostics'
const interactionVerificationFlags = [
  'role-flow:verify-drag-renders',
  'role-flow:verify-pan-renders',
  'role-flow:verify-interaction-renders',
]
const maxStoredDiagnosticEvents = 400

export function areCanvasPerformanceDiagnosticsEnabled() {
  if (typeof window === 'undefined') {
    return false
  }

  if (window.localStorage.getItem(canvasDiagnosticsFlag) === '1') {
    return true
  }

  return interactionVerificationFlags.some((flag) => window.localStorage.getItem(flag) === '1')
}

function getCanvasPerformanceDiagnosticStore() {
  const store = window.__roleFlowMediaDebug ?? { events: [] }
  store.counters ??= {}
  store.state ??= {}
  window.__roleFlowMediaDebug = store
  return store
}

export function recordCanvasPerformanceDiagnostic(
  event: CanvasPerformanceDiagnosticEvent,
  options?: {
    counter?: string
    state?: Record<string, unknown>
  },
) {
  if (typeof window === 'undefined' || !areCanvasPerformanceDiagnosticsEnabled()) {
    return
  }

  const store = getCanvasPerformanceDiagnosticStore()

  if (options?.counter) {
    store.counters![options.counter] = (store.counters![options.counter] ?? 0) + 1
  }

  if (options?.state) {
    Object.assign(store.state!, options.state)
  }

  store.events.push({
    ts: Number(performance.now().toFixed(2)),
    ...event,
  })

  if (store.events.length > maxStoredDiagnosticEvents) {
    store.events.splice(0, store.events.length - maxStoredDiagnosticEvents)
  }
}

export function recordCanvasInteractionPhaseDiagnostic(
  phase: string,
  details?: Record<string, unknown>,
) {
  recordCanvasPerformanceDiagnostic(
    {
      kind: 'interaction-phase',
      phase,
      ...details,
    },
    {
      counter: 'interactionPhaseChanges',
      state: {
        interactionPhase: phase,
      },
    },
  )
}

export function recordCanvasVisibilityDiagnostic({
  mode,
  reason,
  total,
  entered,
  exited,
  viewport,
  phase,
}: {
  mode: 'coarse' | 'exact'
  reason: string
  total: number
  entered: string[]
  exited: string[]
  viewport?: { x: number; y: number; zoom: number }
  phase: string
}) {
  recordCanvasPerformanceDiagnostic(
    {
      kind: 'visibility-apply',
      mode,
      reason,
      total,
      entered,
      exited,
      viewport,
      phase,
    },
    {
      counter: mode === 'coarse' ? 'coarseVisibilityApplies' : 'exactVisibilityApplies',
      state: {
        lastVisibilityMode: mode,
        lastVisibilityReason: reason,
        lastVisibleNodeCount: total,
      },
    },
  )
}
