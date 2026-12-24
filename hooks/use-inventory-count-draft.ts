"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { clearFormDraft, loadFormDraft, trySaveFormDraft } from "@/lib/storage/form-draft"

type Pending<T> = { snapshot: () => T }
type Session<T> = {
  userId: string
  scope: string
  pending: Pending<T> | null
  ready: boolean
  timer: ReturnType<typeof setTimeout> | null
}

/** Lazy, verified count drafts. The pending snapshot closure belongs to that
 * exact session: a scope switch cannot write a new user's data to the old key.
 * Expensive materialization/JSON happens only on debounce, explicit save or exit.
 */
export function useInventoryCountDraft<T>(options: {
  userId?: string
  scope: string
  active: boolean
  meaningful: boolean
  getSnapshot: () => T
  isMeaningful: (draft: T) => boolean
  onRestore: (data: T) => void
}) {
  const { userId, scope, active, meaningful, getSnapshot } = options
  const onRestoreRef = useRef(options.onRestore)
  onRestoreRef.current = options.onRestore
  const isMeaningfulRef = useRef(options.isMeaningful)
  isMeaningfulRef.current = options.isMeaningful
  const sessionRef = useRef<Session<T> | null>(null)
  const [restoredAt, setRestoredAt] = useState<string | null>(null)
  const [error, setError] = useState(false)
  const [readyVersion, setReadyVersion] = useState(0)

  function flush(session: Session<T>, showError: boolean) {
    if (session.timer) clearTimeout(session.timer)
    session.timer = null
    if (!session.pending) return true
    const saved = trySaveFormDraft("inventory", session.userId, session.scope, session.pending.snapshot())
    if (showError && sessionRef.current === session) setError(!saved)
    if (saved) session.pending = null
    return saved !== null
  }

  useEffect(() => {
    if (!active || !userId) return
    const session: Session<T> = { userId, scope, pending: null, ready: false, timer: null }
    sessionRef.current = session
    setError(false)
    const draft = loadFormDraft<T>("inventory", userId, scope)
    if (draft && isMeaningfulRef.current(draft.data)) {
      onRestoreRef.current(draft.data)
      setRestoredAt(draft.savedAt)
    } else setRestoredAt(null)
    // Wait for the render applying a restored draft before enabling writes.
    const ready = setTimeout(() => {
      if (sessionRef.current !== session) return
      session.ready = true
      setReadyVersion(v => v + 1)
    }, 0)
    const onPageHide = () => { flush(session, true) }
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (!flush(session, true)) { event.preventDefault(); event.returnValue = "" }
    }
    window.addEventListener("pagehide", onPageHide)
    window.addEventListener("beforeunload", beforeUnload)
    return () => {
      clearTimeout(ready)
      window.removeEventListener("pagehide", onPageHide)
      window.removeEventListener("beforeunload", beforeUnload)
      flush(session, false)
      if (sessionRef.current === session) sessionRef.current = null
    }
  }, [active, userId, scope])

  useEffect(() => {
    const session = sessionRef.current
    if (!session || !session.ready || session.userId !== userId || session.scope !== scope || !active) return
    if (session.timer) clearTimeout(session.timer)
    session.pending = meaningful ? { snapshot: getSnapshot } : null
    if (session.pending) session.timer = setTimeout(() => { flush(session, true) }, 700)
    else session.timer = null
  }, [active, userId, scope, meaningful, getSnapshot, readyVersion])

  /** Explicit close cannot announce a draft unless localStorage really accepted it. */
  const saveNow = () => {
    const session = sessionRef.current
    if (!meaningful) return true
    if (!session || session.userId !== userId || session.scope !== scope || !active) {
      setError(true)
      return false
    }
    session.pending = { snapshot: getSnapshot }
    return flush(session, true)
  }
  const clear = useCallback(() => {
    const session = sessionRef.current
    if (session?.userId === userId && session?.scope === scope) {
      session.ready = false
      if (session.timer) clearTimeout(session.timer)
      session.pending = null
    }
    if (userId) clearFormDraft("inventory", userId, scope)
    setRestoredAt(null)
    setError(false)
  }, [userId, scope])
  const discard = useCallback(() => {
    const session = sessionRef.current
    if (session?.userId === userId && session?.scope === scope) {
      if (session.timer) clearTimeout(session.timer)
      session.pending = null
    }
    if (userId) clearFormDraft("inventory", userId, scope)
    setRestoredAt(null)
    setError(false)
  }, [userId, scope])
  return { restoredAt, error, saveNow, clear, discard, dismissNotice: () => setRestoredAt(null) }
}
