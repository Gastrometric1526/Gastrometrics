"use client"

/** Encargos de un negocio para la cocina y la MEP (docs/448): se leen al abrir y cada 20 segundos. */
import { useCallback, useEffect, useRef, useState } from "react"
import { fetchBookingsForProduction, markBookingReadyForProduction } from "@/lib/storage/bookings"
import type { Booking } from "@/types/booking"

const REFRESH_MS = 20000

export function useBookings(businessId: string, enabled: boolean, live = false) {
  const [bookings, setBookings] = useState<Booking[]>([])
  const busy = useRef(false)
  const load = useCallback(async () => {
    if (busy.current) return
    try {
      const data = await fetchBookingsForProduction(businessId)
      if (!busy.current) setBookings(data.bookings)
    } catch (error) {
      console.error("[encargos] No se pudo leer:", error)
    }
  }, [businessId])
  useEffect(() => {
    if (!enabled) return setBookings([])
    void load()
    if (!live) return
    const id = setInterval(() => document.visibilityState === "visible" && void load(), REFRESH_MS)
    return () => clearInterval(id)
  }, [enabled, live, load])

  /** Cocina terminó: el encargo pasa a «Listo». */
  const markReady = useCallback(async (b: Booking) => {
    busy.current = true
    try {
      await markBookingReadyForProduction(b.id, businessId)
      setBookings((prev) => prev.filter((x) => x.id !== b.id))
    } finally {
      busy.current = false
    }
  }, [businessId])
  return { bookings, markReady }
}
