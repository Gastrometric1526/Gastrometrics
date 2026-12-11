-- GastroMetrics — invitaciones viejas cerradas (docs/387).
-- business_invites es de antes de docs/55 (las invitaciones reales van por correo y
-- team_members) y la app ya no la usa. Su política «business_invites_authenticated_select»
-- dejaba a cualquier persona con sesión leer todas las filas (token y negocio). Se quita esa
-- política; el dueño del negocio conserva la suya (business_invites_owner_manage) y la tabla
-- sigue en «Descargar todo» de /admin, sin el token.
--
-- Cómo aplicar: pegar en el SQL Editor de Supabase y correr. Re-corrible.

drop policy if exists "business_invites_authenticated_select" on public.business_invites;
