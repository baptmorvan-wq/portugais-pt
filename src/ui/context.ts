import { createContext, useContext } from 'react'
import type { Catalog } from '../data/catalog'
import type { Settings } from '../data/repo'

export interface AppCtx {
  catalog: Catalog
  settings: Settings
  updateSettings: (patch: Partial<Settings>) => void
  reloadCatalog: () => Promise<void>
}

export const AppContext = createContext<AppCtx | null>(null)

export function useApp(): AppCtx {
  const c = useContext(AppContext)
  if (!c) throw new Error('AppContext manquant')
  return c
}
