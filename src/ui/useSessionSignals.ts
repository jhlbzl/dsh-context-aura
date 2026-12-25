import { useEffect, useState } from 'react'
import type { SessionsService } from '../client-types.ts'
import { applySignalWindowChange, foldSignalEntries } from '../context/signals.ts'
import {
  EMPTY_SESSION_SIGNALS,
  type SessionSignalsState,
} from '../context/types.ts'

interface HookState {
  readonly sessionId: string
  readonly signals: SessionSignalsState
}

/**
 * Subscribe to the Session's official durable event window for route identity and
 * compaction lifecycle. Only incremental change entries are folded, never the whole
 * history on every token; the shared Session connection is released on unmount.
 */
export function useSessionSignals(sessions: SessionsService, sessionId: string): SessionSignalsState {
  const [state, setState] = useState<HookState>({
    sessionId: '',
    signals: EMPTY_SESSION_SIGNALS,
  })

  useEffect(() => {
    let cancelled = false
    let unsubscribe: (() => void) | null = null
    let reference: ReturnType<SessionsService['retain']> | null = null
    let current = EMPTY_SESSION_SIGNALS
    const publish = (next: SessionSignalsState): void => {
      if (cancelled || next === current) return
      current = next
      setState({ sessionId, signals: next })
    }
    const clear = (): void => {
      current = EMPTY_SESSION_SIGNALS
      setState({ sessionId, signals: EMPTY_SESSION_SIGNALS })
    }
    clear()

    try {
      // A retained reference keeps the shared Session object and its event source
      // alive even if the composer remounts during a navigation transition. It is
      // released at the bottom of this effect.
      reference = sessions.retain(sessionId, { source: 'contextAura', connection: true })
    } catch (error) {
      console.warn('[dsh-context-aura] session metadata feed unavailable:', error)
      return undefined
    }

    const attach = (binding: { eventSource: { getSnapshot(): { entries: readonly unknown[]; change?: unknown }; subscribe(listener: () => void): () => void } }): void => {
      if (cancelled) return
      const source = binding.eventSource
      const initial = foldSignalEntries(EMPTY_SESSION_SIGNALS, source.getSnapshot().entries, Date.now())
      publish(initial)
      unsubscribe = source.subscribe(() => {
        if (cancelled) return
        const snapshot = source.getSnapshot()
        const change = snapshot.change as { kind?: string } | undefined
        if (change?.kind === 'append') {
          publish(applySignalWindowChange(current, change))
        } else if (change?.kind === 'replace') {
          publish(foldSignalEntries(EMPTY_SESSION_SIGNALS, snapshot.entries, Date.now()))
        }
        // prepend and assistant settlement deltas never introduce newest route or compaction metadata.
      })
    }

    void reference.ready.then(attach, () => {
      // An unavailable Session simply leaves the signal state empty; the visual
      // engine still receives contextPressure if that projection is available.
    })

    return () => {
      cancelled = true
      unsubscribe?.()
      reference?.release()
    }
  }, [sessions, sessionId])

  // Never expose the previous session's signals during the one render before the
  // effect subscribes to the new Session.
  return state.sessionId === sessionId ? state.signals : EMPTY_SESSION_SIGNALS
}
