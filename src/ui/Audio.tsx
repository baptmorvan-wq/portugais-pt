import { useState } from 'react'
import { speak } from '../platform/tts'
import { useApp } from './context'
import { IconSnail, IconSpeaker } from './icons'

export function useSpeak() {
  const { settings } = useApp()
  return (text: string, slow = false) => speak(text, { slow, slowRate: settings.slowRate, voiceURI: settings.voiceURI })
}

/** Bouton « écouter » (vitesse normale ou ralentie), réutilisable à volonté. */
export function AudioButton({ text, slow = false, label, big = false }: { text: string; slow?: boolean; label?: string; big?: boolean }) {
  const say = useSpeak()
  const [playing, setPlaying] = useState(false)
  const play = async () => {
    setPlaying(true)
    try {
      await say(text, slow)
    } finally {
      setPlaying(false)
    }
  }
  return (
    <button
      type="button"
      className={`audio-btn${big ? ' big' : ''}${playing ? ' playing' : ''}`}
      onClick={play}
      aria-label={`${slow ? 'Écouter lentement' : 'Écouter'} : ${text}`}
    >
      {slow ? <IconSnail /> : <IconSpeaker />}
      {label && <span>{label}</span>}
    </button>
  )
}

export function AudioPair({ text }: { text: string }) {
  return (
    <span className="row" style={{ gap: 8 }}>
      <AudioButton text={text} />
      <AudioButton text={text} slow />
    </span>
  )
}
