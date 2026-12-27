# Multiplicador por pax — revisión de interfaz

Base de esta revisión: `440a59636e2bf9295ac89b829fd9ea7bbc6533d8`.

- La Ficha Técnica muestra **Multiplicador por pax** al lado de Margen de contribución en pantalla ancha; en móvil los controles se apilan. El botón de ayuda accesible explica el rendimiento objetivo en la unidad original (10 → 12 = ×1.2, no ×12). Los dos campos conservan los permisos y las reglas originales.
- La vista previa, las cantidades ajustadas, los redondeos y el guardado como copia independiente no cambian. Las bebidas preparadas usan el mismo control; las bebidas por medida/envase conservan el rendimiento de servicio.
- Durante la exportación de una vista previa, el PDF administrativo y de cocina muestra el factor real y el rendimiento final. El rendimiento base se entrega solo como contexto de exportación, sin cambiar el esquema ni guardar un campo nuevo. Una receta guardada no recibe un factor por su nombre. La copia de cocina continúa sin datos monetarios.
- La misma denominación se encuentra en los seis idiomas de la interfaz, el tutorial, el diálogo de cálculo, las novedades y la sección correspondiente del manual y la ayuda. Se conservó el índice completo de 153 secciones por idioma.

## Comprobaciones antes de publicación

- TypeScript sin errores.
- Suite general: 418 archivos, 2,848 pruebas aprobadas; suite final de PDFs con privacidad de copia de cocina: 18/18.
- Chromium: componente real de Ficha Técnica con datos ficticios, seis idiomas × 1280/360 px. Se comprobó alineación, ayuda, objetivo 10→12, cantidad 200→240, factor ×1.2 y restablecimiento. También se comprobó bebida preparada y ocultación del control por envase. No se usaron cuentas ni datos reales.
- Se extendió la prueba E2E de la pantalla autenticada (`e2e/local/01b-escalado-copia.spec.ts`) para comprobar escritorio/móvil, ayuda, exportación y persistencia de copia. Su ejecución requiere el Supabase desechable local de CI, no disponible durante la revisión aislada.
- Las capturas históricas de Ficha Técnica y borrador siguen siendo orientativas; muestran una distribución anterior. No se sustituyeron por imágenes simuladas. El texto y las instrucciones corresponden al control actualizado.
