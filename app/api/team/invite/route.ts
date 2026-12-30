/**
 * Manda la invitación de equipo real (plantilla 04-invitacion-equipo.html, ver
 * lib/email-templates/LEEME.md) cuando alguien invita desde /equipo. Antes,
 * inviteTeamMember() (lib/storage/team.ts) solo guardaba la configuración en
 * localStorage — nunca mandaba correo ni le daba a la persona invitada su propia
 * cuenta. Igual que signup/forgot-password (ver docs/53), se usa
 * admin.generateLink() para crear/enlazar la cuenta real de la persona invitada SIN
 * pasar por el correo genérico de Supabase, y esta ruta manda el correo de marca con
 * Resend.
 *
 * type:"invite" crea la cuenta si el correo es nuevo. Si el correo ya tiene cuenta en
 * Supabase (por ejemplo, alguien que ya se registró por su cuenta o ya es tester),
 * generateLink con "invite" falla — en ese caso se cae a type:"magiclink", que sí
 * funciona contra una cuenta existente y la lleva directo a /dashboard sin pedirle
 * que ponga contraseña de nuevo.
 *
 * Desde docs/60: además de crear la cuenta y mandar el correo, esta ruta otorga acceso
 * real de LECTURA (tabla business_members, activa políticas RLS `_member_select` que
 * ya existían desde 0001_init.sql) — se hace acá, con el service role, porque es el
 * único lugar donde se conoce el user_id real de la cuenta recién creada/enlazada en
 * el mismo momento de generar el link (admin.generateLink lo devuelve directo). Ver el
 * comentario de cabecera de lib/storage/team.ts para los límites reales de este
 * acceso (lectura, no filtrada por herramienta/PDF, sin escritura).
 */
import { NextResponse } from "next/server"
import { Resend } from "resend"
import { sendWithRetry } from "@/lib/services/send-email"
import { sendOwnerNotification, hondurasTime } from "@/lib/services/notify-owner"
import { getSupabaseServerClient } from "@/lib/supabase/server"
import { getSupabaseAdminClient } from "@/lib/supabase/admin"
import { renderEmailTemplate, escapeHtml } from "@/lib/services/email-templates"
import { getEmailLabels, fillLabel, normalizeEmailLang } from "@/lib/i18n/email-labels"
import { checkRateLimit } from "@/lib/rate-limit"
import { getPlanBySlug, getTeamInviteLimit } from "@/lib/plans"
import { resolveTeamOwnerId } from "@/lib/team/resolve-owner"
import { adminAccountUrl } from "@/lib/admin/open-account"
import { emailFrom } from "@/lib/services/email-from"
import { currentChangelogBaseline } from "@/lib/changelog-visibility"

export async function POST(request: Request) {
  const body = await request.json().catch(() => null)
  const email = typeof body?.email === "string" ? body.email.trim() : ""
  const invitedName = typeof body?.name === "string" ? body.name.trim() : ""
  const scope = typeof body?.scope === "string" && body.scope ? body.scope : "dashboard"
  const scopeLabel = typeof body?.scopeLabel === "string" ? body.scopeLabel : ""
  const toolsLabel = typeof body?.toolsLabel === "string" ? body.toolsLabel : ""
  const pdfAccessLabel = typeof body?.pdfAccessLabel === "string" ? body.pdfAccessLabel : ""

  if (!email || !email.includes("@")) {
    return NextResponse.json({ error: "Correo inválido." }, { status: 400 })
  }

  const supabase = getSupabaseServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return NextResponse.json({ error: "No autenticado." }, { status: 401 })
  }

  // Límite de intentos (ver docs/61) — más allá del tope de invitaciones del plan (abajo),
  // protege contra alguien llamando esta ruta directo (sin pasar por /equipo) para
  // hacer que se creen cuentas y se manden correos reales en bucle.
  const rateLimit = checkRateLimit(`team-invite:${user.id}`, {
    maxAttempts: 10,
    windowMs: 10 * 60 * 1000,
    lockoutMs: 15 * 60 * 1000,
  })
  if (!rateLimit.allowed) {
    return NextResponse.json({ error: "Demasiadas invitaciones seguidas. Espera unos minutos e intenta de nuevo." }, { status: 429 })
  }

  const admin = getSupabaseAdminClient()

  // Quien llama puede ser el dueño real de la cuenta, o un miembro delegado con la
  // función 'team' habilitada (ver docs/75 y supabase/migrations/
  // 0015_team_delegate_management.sql) — de acá en adelante, "el dueño" siempre es
  // este id resuelto, nunca user.id a secas, o las invitaciones de un delegado
  // quedarían mal atribuidas a su propia cuenta en vez de a la que lo delegó.
  const ownerAccountId = await resolveTeamOwnerId(admin, user.id)

  // El tope de invitaciones ya se revisaba en lib/storage/team.ts (inviteTeamMember), pero
  // eso corre DESPUÉS de esta ruta en app/equipo/page.tsx y solo del lado del cliente
  // — alguien llamando esta ruta directo podía saltárselo por completo y crear más
  // cuentas/otorgar más accesos reales de los que el plan permite. Se revisa también
  // aquí, contra el conteo real en Supabase, antes de crear nada.
  //
  // extra_team_seats (ver supabase/migrations/0019_account_overrides.sql) es lo que
  // /admin le haya cedido de más a ESTA cuenta por encima del tope base — el cliente
  // no puede mandarlo él mismo (leído de la fila real, no del body de la request).
  // Tolera que esa columna todavía no exista (mismo patrón que el resto de este
  // proyecto para migraciones nuevas): sin fila o sin columna, extra = 0.
  // Desde docs/133 el tope sale del PLAN real de la cuenta dueña (usuarios del plan −
  // el dueño, ver getTeamInviteLimit), no de una constante fija. Fallback por etapas
  // (memoria del proyecto / docs/94): si extra_team_seats (0019) no existe, se reintenta
  // sin esa columna en vez de perder también plan_slug/plan_expires_at.
  let ownerPlanRow: { plan_slug?: string | null; plan_expires_at?: string | null; extra_team_seats?: number | null } | null = null
  {
    const full = await admin
      .from("account_plans")
      .select("plan_slug, plan_expires_at, extra_team_seats")
      .eq("account_id", ownerAccountId)
      .maybeSingle()
    if (!full.error) {
      ownerPlanRow = full.data
    } else {
      const base = await admin
        .from("account_plans")
        .select("plan_slug, plan_expires_at")
        .eq("account_id", ownerAccountId)
        .maybeSingle()
      ownerPlanRow = base.data
    }
  }
  const planExpired = !!ownerPlanRow?.plan_expires_at && new Date(ownerPlanRow.plan_expires_at).getTime() < Date.now()
  const ownerPlan = getPlanBySlug(planExpired ? "foodie" : ownerPlanRow?.plan_slug)
  const effectiveMaxTeamMembers = getTeamInviteLimit(ownerPlan, ownerPlanRow?.extra_team_seats || 0)
  if (effectiveMaxTeamMembers <= 0) {
    return NextResponse.json({ error: "Tu plan no incluye invitar personas a tu equipo." }, { status: 403 })
  }

  const { count: currentMemberCount } = await admin
    .from("team_members")
    .select("id", { count: "exact", head: true })
    .eq("owner_id", ownerAccountId)
  if ((currentMemberCount || 0) >= effectiveMaxTeamMembers) {
    return NextResponse.json({ error: `Ya invitaste al máximo de ${effectiveMaxTeamMembers} personas.` }, { status: 400 })
  }

  // docs/154: un alcance de negocio concreto tiene que ser un negocio de la cuenta dueña.
  // Antes se usaba tal cual con service role: quien conociera el id de un negocio ajeno
  // podía invitarse a sí mismo (con otro correo) y obtener acceso a esos datos.
  if (scope !== "dashboard") {
    const { data: ownedBusiness } = await admin
      .from("businesses")
      .select("id")
      .eq("id", scope)
      .eq("owner_id", ownerAccountId)
      .maybeSingle()
    if (!ownedBusiness) {
      return NextResponse.json({ error: "Ese negocio no pertenece a tu cuenta." }, { status: 403 })
    }
  }

  const { data: profileRow } = await supabase
    .from("profiles")
    .select("full_name, preferred_language")
    .eq("id", user.id)
    .maybeSingle()
  const ownerName = profileRow?.full_name || user.email || "Un usuario de GastroMetrics"
  const labels = getEmailLabels(profileRow?.preferred_language)

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"

  let actionLink: string | null = null
  let invitedUserId: string | null = null

  // full_name solo se manda en la invitación de cuenta NUEVA (type:"invite") — el
  // trigger handle_new_user() (0003_profile_signup_trigger.sql) lo copia a profiles al
  // crear la fila, así que el dashboard de esa persona la saluda por su nombre real
  // desde el primer login, no por su correo (ver docs/75). Nunca se manda en el
  // fallback de magiclink de abajo: ese correo YA tiene cuenta y perfil propios: pisar
  // su nombre real con lo que el dueño haya escrito acá sería el bug al revés.
  const inviteAttempt = await admin.auth.admin.generateLink({
    type: "invite",
    email,
    options: {
      redirectTo: `${siteUrl}/reset-password`,
      data: { invited_by: user.id, invited_by_name: ownerName, full_name: invitedName, ...currentChangelogBaseline() },
    },
  })

  if (inviteAttempt.data?.properties?.action_link) {
    actionLink = inviteAttempt.data.properties.action_link
    invitedUserId = inviteAttempt.data.user?.id ?? null
  } else {
    const message = inviteAttempt.error?.message?.toLowerCase() || ""
    const alreadyHasAccount = message.includes("already") || message.includes("registrad")
    if (!alreadyHasAccount) {
      return NextResponse.json({ error: "No se pudo generar la invitación." }, { status: 400 })
    }

    const magicLinkAttempt = await admin.auth.admin.generateLink({
      type: "magiclink",
      email,
      options: { redirectTo: `${siteUrl}/dashboard` },
    })
    if (!magicLinkAttempt.data?.properties?.action_link) {
      return NextResponse.json(
        { error: "No se pudo generar la invitación." },
        { status: 400 },
      )
    }
    actionLink = magicLinkAttempt.data.properties.action_link
    invitedUserId = magicLinkAttempt.data.user?.id ?? null
  }

  // Otorga acceso real de lectura (business_members) — "dashboard" cubre todos los
  // negocios que el dueño tenga HOY; uno agregado después no se retro-otorga solo,
  // requeriría volver a invitar o un mecanismo de sincronización aparte (no
  // construido en este pase, ver docs/60).
  if (invitedUserId) {
    const targetBusinessIds =
      scope === "dashboard"
        ? ((await admin.from("businesses").select("id").eq("owner_id", ownerAccountId)).data || []).map((b) => b.id)
        : [scope]
    if (targetBusinessIds.length > 0) {
      const { error: memberError } = await admin
        .from("business_members")
        .upsert(targetBusinessIds.map((business_id) => ({ business_id, user_id: invitedUserId, role: "member" })))
      if (memberError) console.error("[api/team/invite] Error otorgando acceso real al negocio:", memberError)
    }
  }

  if (!process.env.RESEND_API_KEY) {
    console.error("[api/team/invite] RESEND_API_KEY no configurada — no se pudo mandar el correo.")
    return NextResponse.json({ error: "El correo no está configurado en el servidor." }, { status: 500 })
  }

  try {
    const resend = new Resend(process.env.RESEND_API_KEY)
    const safeOwnerName = escapeHtml(ownerName)
    const safeBusinessName = escapeHtml(scopeLabel || "GastroMetrics")
    const html = renderEmailTemplate("04-invitacion-equipo.html", {
      htmlLang: normalizeEmailLang(profileRow?.preferred_language),
      title: labels.e04_title,
      preheader: fillLabel(labels.e04_preheader, { ownerName: safeOwnerName, businessName: safeBusinessName }),
      heading: fillLabel(labels.e04_heading, { businessName: safeBusinessName }),
      body: fillLabel(labels.e04_body, { ownerName: safeOwnerName }),
      accessLabel: labels.e04_access_label,
      labelScope: labels.e04_label_scope,
      labelModules: labels.e04_label_modules,
      labelPdfs: labels.e04_label_pdfs,
      cta: labels.e04_cta,
      footnote: fillLabel(labels.e04_footnote, { ownerName: safeOwnerName }),
      footerAddress: labels.footer_address,
      footer2: labels.e04_footer2,
      scope: escapeHtml(scopeLabel),
      tools: escapeHtml(toolsLabel || "—"),
      pdfAccess: escapeHtml(pdfAccessLabel || "—"),
      inviteUrl: actionLink,
    })

    const { error: sendError } = await sendWithRetry(resend, {
      from: emailFrom(),
      to: [email],
      subject: fillLabel(labels.e04_subject, { ownerName }),
      html,
    })
    if (sendError) {
      console.error("[api/team/invite] Resend rechazó el envío:", sendError)
      return NextResponse.json({ error: "No se pudo enviar el correo de invitación." }, { status: 502 })
    }

    // Aviso al dueño del proyecto (docs/143). Se espera (Vercel corta lo que queda
    // pendiente al responder); si falla, la invitación igual sigue y el resumen diario
    // la lista.
    await sendOwnerNotification({
      topic: "businesses",
      subject: `Invitación a un equipo: ${user.email ?? ownerName} invitó a ${email}`,
      rows: [
        ["Invitó", `${ownerName}${user.email ? ` (${user.email})` : ""}`],
        ["Persona invitada", `${invitedName ? `${invitedName} — ` : ""}${email}`],
        ["Acceso", scopeLabel],
        ["Funciones", toolsLabel],
        ["PDF", pdfAccessLabel],
      ],
      footnote: `Invitación enviada el ${hondurasTime()}.`,
      label: "aviso de invitación a equipo",
      url: adminAccountUrl({ userId: user.id }),
    }).catch((notifyError) => console.error("[api/team/invite] Error avisando al dueño:", notifyError))

    return NextResponse.json({ ok: true, invitedUserId })
  } catch (error) {
    console.error("[api/team/invite] Error inesperado:", error)
    return NextResponse.json({ error: "Error inesperado al mandar la invitación." }, { status: 500 })
  }
}
