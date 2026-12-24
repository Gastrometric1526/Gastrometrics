import type { BrowserContext } from "@playwright/test"

/** Synthetic local browser only. Record DOM structure, never text, cookies,
 * input values, URLs with query strings or any user records. Does not mutate DOM. */
export async function observeHydration(context: BrowserContext) {
  await context.addInitScript(() => {
    const changes: object[] = []
    const describe = (n: Node) => n instanceof Element ? {
      tag: n.tagName,
      ...(n.tagName === "SCRIPT" ? { source: (n.getAttribute("src") || "inline").split("?")[0].slice(0, 100) } : {}),
      recovery: n.hasAttribute("data-gm-recovery"),
      suspense: n.id.startsWith("S:") || n.id.startsWith("B:"),
    } : { tag: n.nodeName }
    const observer = new MutationObserver(records => {
      for (const r of records) {
        const target = r.target
        if (target !== document && target !== document.documentElement && target !== document.head && target !== document.body) continue
        changes.push({at: Math.round(performance.now()), type: r.type, target: target.nodeName, attribute: r.attributeName,
          added: [...r.addedNodes].map(describe), removed: [...r.removedNodes].map(describe)})
        if (changes.length > 100) changes.shift()
      }
    })
    observer.observe(document, { childList: true, subtree: true, attributes: true })
    window.addEventListener("error", event => {
      if (!/Minified React error #418|Hydration failed|hydration mismatch/i.test(event.message || "")) return
      const root = document.documentElement
      const structure = {
        pathname: location.pathname,
        readyState: document.readyState,
        at: Math.round(performance.now()),
        root: root ? [...root.childNodes].map(describe) : [],
        head: document.head ? [...document.head.childNodes].map(describe) : [],
        body: document.body ? [...document.body.childNodes].map(describe) : [],
        changes,
      }
      console.error("gm-hydration-audit " + JSON.stringify(structure))
    }, true)
  })
}
