/** «La tabla no existe»: código subido antes de correr su migración (Postgres 42P01 o PostgREST PGRST205). */
export function isMissingTable(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code
  return code === "42P01" || code === "PGRST205"
}
