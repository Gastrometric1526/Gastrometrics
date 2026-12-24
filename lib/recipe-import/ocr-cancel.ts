/** Abort a wait without leaving a rejecting underlying promise unhandled. */
export function throwIfOcrCancelled(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException("Reading cancelled", "AbortError")
}
export function abortOcrWait<T>(operation: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return operation
  return new Promise<T>((resolve, reject) => {
    const abort = () => {
      signal.removeEventListener("abort", abort)
      reject(new DOMException("Reading cancelled", "AbortError"))
    }
    operation.then(value => {
      signal.removeEventListener("abort", abort)
      if (signal.aborted) abort()
      else resolve(value)
    }, error => {
      signal.removeEventListener("abort", abort)
      reject(error)
    })
    if (signal.aborted) abort()
    else signal.addEventListener("abort", abort, { once: true })
  })
}

/** Progress never moves backwards when Tesseract retries a pass/language. */
export function monotonicOcrProgress(onProgress?: (p: number) => void, signal?: AbortSignal) {
  let previous = 0
  return (value: number) => {
    if (signal?.aborted || !Number.isFinite(value)) return
    const next = Math.max(previous, Math.min(1, Math.max(0, value)))
    if (next !== previous) {
      previous = next
      onProgress?.(next)
    }
  }
}
