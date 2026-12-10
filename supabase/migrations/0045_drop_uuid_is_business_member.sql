-- docs/381: la ruta /api/team/data (y su prueba e2e) llama a is_business_member por nombre.
-- Desde 0001 seguía existiendo la versión (uuid) además de la (text) de 0005; con las dos,
-- la base no sabe cuál usar y la llamada falla (el invitado sin costos se quedaba sin datos).
-- Ninguna política usa ya la versión uuid (0005 rehízo todas con text). Sin cascade: si algo
-- dependiera de ella, la base se niega y no cambia nada.
drop function if exists public.is_business_member(uuid);
