import type { SVGProps } from 'react'
import { DRAWN, type DrawnName } from './drawn-data'

// Icônes de l'app : dessins tracés à l'encre (voir Drawn.tsx et scripts/gen_drawn.mjs).
const make = (name: DrawnName) => {
  const C = (p: SVGProps<SVGSVGElement>) => (
    <svg viewBox="0 0 48 48" width={24} height={24} aria-hidden className={`drawn d-${name}`} {...p} dangerouslySetInnerHTML={{ __html: DRAWN[name] }} />
  )
  return C
}

export const IconHome = make('home')
export const IconBook = make('book')
export const IconChat = make('chat')
export const IconGear = make('gear')
export const IconSpeaker = make('speaker')
export const IconSnail = make('slow')
export const IconMic = make('mic')
export const IconClose = make('close')
export const IconFlame = make('flame')
export const IconPlay = make('play')
export const IconBack = make('back')
export const IconLink = make('link')
