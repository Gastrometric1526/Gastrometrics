/**
 * CORE STORAGE SYSTEM - SINGLE SOURCE OF TRUTH
 * Centralized localStorage management for GastroMetrics
 * All data operations must go through this module
 */

export const STORAGE_KEYS = {
  RECIPES: "recipes",
  RECIPES_TRASH: "recipesTrash",
  INGREDIENTS: "ingredients",
  BUSINESSES: "businesses",
  INVENTORY: "inventory",
  INVENTORY_HISTORY: "inventoryHistory",
  PURCHASE_ORDERS: "purchaseOrders",
  MENUS: "menus",
  NOTIFICATIONS: "priceChangeNotifications",
  FEEDBACK: "feedback",
  SALES_IMPORTS: "salesImports",
  POS_COLUMN_MAPPING: "posColumnMapping",
  DISH_NAME_MAPPINGS: "dishNameMappings",
  TEAM_MEMBERS: "teamMembers",
  PRICING_DEFAULTS: "pricingDefaults",
} as const

export type StorageKey = (typeof STORAGE_KEYS)[keyof typeof STORAGE_KEYS]

const recentReads = new Map<string, { data: any; timestamp: number }>()
const READ_CACHE_TTL = 1000 // 1 segundo de cache para lecturas frecuentes

// These are the only legacy core-store keys still used by production workflows.
// A business id alone is insufficient: "main" is shared by all accounts, and even
// a real team business may be used by several different authenticated users.
const ACCOUNT_PRIVATE_KEYS = new Set<StorageKey>([STORAGE_KEYS.NOTIFICATIONS, STORAGE_KEYS.PRICING_DEFAULTS])
const ACCOUNT_STORAGE_PREFIX = "gm:account-storage:v1:"
let accountScope: string | null = null

/** Called by the authenticated provider, never inferred from old localStorage keys. */
export function setAccountStorageScope(userId: string | null): void {
  if (accountScope === userId) return
  accountScope = userId
  recentReads.clear()
}

export function getAccountStorageScope(): string | null { return accountScope }

function accountKey(key: StorageKey, businessId?: string | null): string | null {
  if (!accountScope) return null
  return `${ACCOUNT_STORAGE_PREFIX}${encodeURIComponent(accountScope)}:${key}:${encodeURIComponent(businessId || "main")}`
}

/** Legacy private records had no authenticated owner. Leave their bytes intact but never
 * read, mirror or guess an owner for them in a new account. A future verified migration
 * may recover them with explicit provenance; automatic adoption would leak past data. */
function storageKeys(key: StorageKey, businessId?: string | null, expectedAccount?: string | null): string[] {
  if (ACCOUNT_PRIVATE_KEYS.has(key)) {
    if (expectedAccount !== undefined && expectedAccount !== accountScope) return []
    const scoped = accountKey(key, businessId)
    return scoped ? [scoped] : []
  }
  const scope = businessId || "main"
  return scope === "main"
    ? [`${key}_main`, `business_main_${key}`, `gastrometrics_${key}`, key]
    : [`${key}_${scope}`, `business_${scope}_${key}`]
}

function readCacheKey(key: StorageKey, businessId?: string | null): string {
  return ACCOUNT_PRIVATE_KEYS.has(key) ? accountKey(key, businessId) || "" : `${key}_${businessId || "main"}`
}

/**
 * Get data from localStorage with multi-key fallback strategy
 * Private active-store records use only the authenticated account + business key;
 * obsolete non-private storage keeps compatibility aliases.
 */
export function getFromStorage<T>(key: StorageKey, businessId?: string | null, expectedAccount?: string | null): T | null {
  if (typeof window === "undefined") return null

  const possibleKeys = storageKeys(key, businessId, expectedAccount)
  if (!possibleKeys.length) return null
  const cacheKey = readCacheKey(key, businessId)
  const cached = recentReads.get(cacheKey)
  if (cached && Date.now() - cached.timestamp < READ_CACHE_TTL) {
    return cached.data
  }

  for (const storageKey of possibleKeys) {
    try {
      const data = localStorage.getItem(storageKey)
      if (data) {
        const parsed = JSON.parse(data)
        if (Array.isArray(parsed) ? parsed.length > 0 : parsed) {
          recentReads.set(cacheKey, { data: parsed, timestamp: Date.now() })
          return parsed
        }
      }
    } catch (error) {
      console.error(`[Storage] Error reading from key ${storageKey}:`, error)
    }
  }

  return null
}

/**
 * Save current private data only to the scoped key. Legacy non-private storage
 * keeps its aliases for backwards compatibility.
 * This ensures data is accessible from any entry point
 */
export function saveToStorage<T>(key: StorageKey, data: T, businessId?: string | null, expectedAccount?: string | null): void {
  if (typeof window === "undefined") return

  const targetBusinessId = businessId || "main"
  const keys = storageKeys(key, businessId, expectedAccount)
  if (!keys.length) return
  recentReads.delete(readCacheKey(key, businessId))

  const serializedData = JSON.stringify(data)

  let successCount = 0
  keys.forEach((storageKey) => {
    try {
      localStorage.setItem(storageKey, serializedData)
      successCount++
    } catch (error) {
      console.error(`[Storage] Error saving to key ${storageKey}:`, error)
    }
  })

  // Dispatch custom event for real-time updates
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent(`${key}Updated`, {
        detail: { businessId: targetBusinessId, count: Array.isArray(data) ? data.length : 1, timestamp: Date.now() },
      }),
    )
  }
}

/**
 * Remove data from all possible storage keys
 */
export function removeFromStorage(key: StorageKey, businessId?: string | null): void {
  if (typeof window === "undefined") return

  const keys = storageKeys(key, businessId)
  if (!keys.length) return
  recentReads.delete(readCacheKey(key, businessId))

  keys.forEach((storageKey) => {
    try {
      localStorage.removeItem(storageKey)
    } catch (error) {
      console.error(`[Storage] Error removing key ${storageKey}:`, error)
    }
  })
}

/**
 * Clear all data for a specific business
 */
export function clearBusinessData(businessId: string): void {
  if (typeof window === "undefined") return

  try {
    const keysToRemove: string[] = []

    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (key && !key.startsWith(ACCOUNT_STORAGE_PREFIX) && ![...ACCOUNT_PRIVATE_KEYS].some(privateKey => key === privateKey || key.startsWith(`${privateKey}_`) || key.endsWith(`_${privateKey}`)) && (key.includes(`_${businessId}`) || key.includes(`${businessId}_`))) {
        keysToRemove.push(key)
      }
    }

    // Do not remove any other account’s private key, or unowned legacy history.
    for (const key of ACCOUNT_PRIVATE_KEYS) keysToRemove.push(...storageKeys(key, businessId))
    keysToRemove.forEach((key) => localStorage.removeItem(key))

    for (const key of recentReads.keys()) {
      if (key.includes(businessId)) {
        recentReads.delete(key)
      }
    }

    console.log(`[Storage] Cleared all data for business ${businessId}`)
  } catch (error) {
    console.error(`[Storage] Error clearing business ${businessId}:`, error)
  }
}

export function clearReadCache(): void {
  recentReads.clear()
}
