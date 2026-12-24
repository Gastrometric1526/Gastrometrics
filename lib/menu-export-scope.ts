/**
 * El PDF se construye con recetas que pertenecen a la cuenta/negocio que abrió
 * la ventana, no con los datos que haya en la sesión al terminar una descarga.
 * `isActive` también se comprueba después de consultar la sesión: esa consulta
 * es asíncrona y la pantalla puede haberse desmontado entretanto.
 */
export async function isMenuExportScopeCurrent(
  accountId: string | null,
  businessId: string,
  menuBusinessId: string,
  isActive: () => boolean,
  sessionAccountId: () => Promise<string | null>,
): Promise<boolean> {
  if (!accountId || menuBusinessId !== businessId || !isActive()) return false
  try {
    const currentAccountId = await sessionAccountId()
    return currentAccountId === accountId && isActive()
  } catch {
    // Ante una sesión incierta, no se descarga información del negocio anterior.
    return false
  }
}
