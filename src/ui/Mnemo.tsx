// Astuce mnémotechnique de Sardi pour un mot difficile : une phrase, gardée sur l'appareil
// (visible hors ligne une fois trouvée), avec « Une autre » si elle ne parle pas.
import { useEffect, useState } from 'react'
import type { Item } from '../core/types'
import { getAiKey } from '../platform/ai'
import { fetchMnemo } from '../platform/mnemo'
import { getMnemo } from '../data/repo'
import { Rich } from './Rich'
import { Sardi } from './Sardi'
import { useOnline } from './useOnline'

export function MnemoTip({ item }: { item: Item }) {
  const online = useOnline()
  const [text, setText] = useState<string | null>(null)
  const [state, setState] = useState<'load' | 'ready' | 'none'>('load')
  const canAsk = online && !!getAiKey()

  useEffect(() => {
    let alive = true
    getMnemo(item.id).then(async (m) => {
      if (!alive) return
      if (m) {
        setText(m.text)
        setState('ready')
        return
      }
      if (!canAsk) return setState('none')
      const t = await fetchMnemo(item)
      if (!alive) return
      setText(t)
      setState(t ? 'ready' : 'none')
    })
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id])

  const another = async () => {
    setState('load')
    const t = await fetchMnemo(item, true)
    if (t) setText(t)
    setState(t || text ? 'ready' : 'none')
  }

  if (state === 'none') return null
  return (
    <div className="mnemo" aria-live="polite">
      <Sardi size={34} mood={state === 'load' ? 'think' : 'idle'} bubbles={false} says={state === 'ready' ? text : null} />
      <div className="mnemo-body">
        {state === 'load' ? (
          <span className="small muted">Sardi cherche une astuce…</span>
        ) : (
          <>
            <div className="mnemo-text">
              <Rich text={text ?? ''} />
            </div>
            {canAsk && (
              <button type="button" className="linkish small" onClick={() => void another()}>
                Une autre astuce
              </button>
            )}
          </>
        )}
      </div>
    </div>
  )
}
