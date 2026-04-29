import { createContext, useContext, type ReactNode } from 'react'
import type { DocumentStore, ExecutionEngine, ExecutionQueueStore, RuntimeStore } from '../runtime'

export type RuntimeUiContextValue = {
  documentStore: DocumentStore
  runtimeStore: RuntimeStore
  queueStore: ExecutionQueueStore
  engine: ExecutionEngine
  interactionSimplified: boolean
}

const RuntimeUiContext = createContext<RuntimeUiContextValue | null>(null)

export function RuntimeUiProvider({
  children,
  value,
}: {
  children: ReactNode
  value: RuntimeUiContextValue
}) {
  return (
    <RuntimeUiContext.Provider value={value}>
      {children}
    </RuntimeUiContext.Provider>
  )
}

export function useRuntimeUiContext() {
  return useContext(RuntimeUiContext)
}

