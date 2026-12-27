/**
 * Versión de la última novedad, sola (docs/359). Lo que se monta en todas las pantallas (por
 * ejemplo components/subrecipe-intro.tsx) solo necesita este número: importar lib/changelog.ts
 * sumaba ~143 KB comprimidos (todo el historial en 6 idiomas) al paquete de cada página.
 *
 * Al agregar una novedad en lib/changelog.ts, cambiar también este valor a su versión;
 * lib/changelog.test.ts falla si no coinciden.
 */
export const GUIDANCE_RELEASE_VERSION="2026-12-31f"
export const KITCHEN_RELEASE_VERSION="2026-12-31g"
export const PAX_LAYOUT_RELEASE_VERSION="2026-12-31h"
export const LATEST_CHANGELOG_VERSION=PAX_LAYOUT_RELEASE_VERSION
