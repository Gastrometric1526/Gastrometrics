/**
 * Guardado de una importación de ingredientes (docs/414). `saveIngredients` pone la lista en la
 * caché al instante y después la manda al servidor; si el servidor la rechaza, la caché vuelve a
 * leer lo guardado y se avisa (`gm:save-failed`). Por eso, sin precios que recalcular, la ventana
 * no tiene que esperar la respuesta: se cierra en cuanto la lista está en pantalla.
 * Con precios que actualizar sí se espera: el recálculo en cascada parte de lo guardado.
 */
export async function saveImported(save: () => Promise<void>, priceUpdates: number): Promise<void> {
  if (priceUpdates > 0) {
    await save()
    return
  }
  void save().catch((error) => console.error("[ingredientes] Guardado de la importación:", error))
}
