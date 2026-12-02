import type { ReactNode } from 'react'
import { vibrationSupported } from '../platform/feedback'
import { useApp } from './context'

const isIOS = typeof navigator !== 'undefined' && /iPhone|iPad|iPod/.test(navigator.userAgent)

/**
 * Retour haptique expérimental sur iPhone : un interrupteur système invisible
 * est posé sur le bouton. Quand le doigt le touche, iOS (18+) produit un léger
 * « tic ». Ce n'est pas une vibration programmable : le même tic pour toute
 * réponse, et Apple peut le désactiver. Sans effet ailleurs.
 */
export function HapticTap({ children, onTap, disabled }: { children: ReactNode; onTap: () => void; disabled?: boolean }) {
  const { settings } = useApp()
  const active = isIOS && settings.haptics && settings.iosHaptic && !vibrationSupported() && !disabled
  return (
    <div className="haptic-wrap">
      {children}
      {active && (
        <input
          type="checkbox"
          {...{ switch: '' }}
          className="haptic-overlay"
          aria-hidden="true"
          tabIndex={-1}
          onClick={(e) => {
            e.stopPropagation()
            onTap()
          }}
        />
      )}
    </div>
  )
}
