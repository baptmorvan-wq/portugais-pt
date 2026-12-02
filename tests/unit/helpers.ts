import { readFileSync } from 'node:fs'
import { buildCatalog } from '../../src/data/catalog'
import type { Dialogue, Item } from '../../src/core/types'

const read = <T>(f: string): T => JSON.parse(readFileSync(new URL('../../public/data/' + f, import.meta.url), 'utf8'))

export function realCatalog() {
  const items = [...read<{ items: Item[] }>('vocabulaire.json').items, ...read<{ items: Item[] }>('conjugaisons.json').items]
  return buildCatalog(items, read<{ dialogues: Dialogue[] }>('dialogues.json').dialogues, read('paradigmes.json'))
}
