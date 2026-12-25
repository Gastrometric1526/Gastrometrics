"use client"

import { effectiveMemberFeatures, toggleTeamFeature } from "@/lib/team-access"
import { COST_MODULES, defaultParts, INFO_PARTS, memberHasPart, partsToStore, POS_PARTS, rolePreset, storedParts, TEAM_PDF_KINDS, type TeamPart, type TeamRolePreset } from "@/lib/team-parts"
import { hasFeatureAccess as ownerPlanHas } from "@/lib/plan-access"
import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import {
  ArrowLeft,
  Users,
  Mail,
  Trash2,
  Pencil,
  Clock,
  LayoutDashboard,
  Building2,
  FileText,
  Info,
} from "lucide-react"
import { GmTeam } from "@/components/icons/gm-icons" // ícono propio del módulo (docs/307)
import { InfoHint } from "@/components/info-hint"
import { Button } from "@/components/ui/button"
import { EquipoTour } from "@/components/page-tours"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Sidebar } from "@/components/sidebar"
import { AuthGuard } from "@/components/auth-guard"
import { FeatureLockedPage } from "@/components/feature-locked"
import { AdminRestrictedPage } from "@/components/admin-restricted"
import { useFeatureAccess, getAccessBlockReason } from "@/lib/plan-access"
import { startTeamPreview } from "@/lib/storage/team-preview"
import { useRouter } from "next/navigation"
import { Eye } from "lucide-react"
import { useToast } from "@/hooks/use-toast"
import { useLanguage } from "@/contexts/language-context"
import { AdviceSignal,hasGuidanceFact,markGuidanceFact } from "@/lib/contextual-guidance/client"
import { countOwnRecipesAllBusinesses } from "@/lib/storage/recipes"
import { useAuth } from "@/contexts/auth-context"
import { logActivity } from "@/lib/services/activity-log"
import { getAllBusinesses } from "@/lib/storage/businesses"
import {
  getTeamMembers,
  inviteTeamMember,
  updateTeamMember,
  removeTeamMember,
  ensureTeamMembersLoaded,
  getEffectiveMaxTeamMembers,
} from "@/lib/storage/team"
import type { TeamMember, TeamMemberPdfAccess } from "@/types/team"
import type { FeatureKey } from "@/lib/plans"
import type { Business } from "@/types/business"
import { formatDateTime } from "@/lib/date-format"

// Herramientas asignables — se deja "team" fuera a propósito: una persona invitada no
// puede a su vez invitar/gestionar el equipo, sin importar qué más se le habilite.
// "recipes"/"ingredients" son las únicas dos que NO limitan el plan real de la cuenta
// (Ficha Técnica/Mis Recetas/Ingredientes están en todos los planes, incluido Foodie)
// — existen como FeatureKey solo para poder restringirlas por persona acá mismo (ver
// lib/plan-access.ts, DEFAULT_ALWAYS_ON_FEATURES).
const ASSIGNABLE_FEATURE_DEFS: { key: FeatureKey; labelKey: "equipo_feature_recipes" | "equipo_feature_ingredients" | "equipo_feature_merma" | "equipo_feature_invoices" | "equipo_feature_purchase_orders_manual" | "equipo_feature_purchase_orders_auto" | "equipo_feature_inventory" | "equipo_feature_menus" | "equipo_feature_mep" | "equipo_feature_stats_panorama" | "equipo_feature_manual_sales" | "equipo_feature_sales_history" | "equipo_feature_cash_up" | "equipo_feature_pos" | "equipo_feature_stats_finance" | "equipo_feature_team" }[] = [
  { key: "recipes", labelKey: "equipo_feature_recipes" },
  { key: "ingredients", labelKey: "equipo_feature_ingredients" },
  { key: "merma", labelKey: "equipo_feature_merma" },
  { key: "invoices", labelKey: "equipo_feature_invoices" },
  { key: "purchase_orders_manual", labelKey: "equipo_feature_purchase_orders_manual" },
  { key: "purchase_orders_auto", labelKey: "equipo_feature_purchase_orders_auto" },
  { key: "inventory", labelKey: "equipo_feature_inventory" },
  { key: "menus", labelKey: "equipo_feature_menus" },
  // Permisos propios desde docs/216 (antes iban con Menús y con las ventas).
  { key: "mep", labelKey: "equipo_feature_mep" },
  { key: "stats_panorama", labelKey: "equipo_feature_stats_panorama" },
  { key: "manual_sales", labelKey: "equipo_feature_manual_sales" },
  { key: "sales_history", labelKey: "equipo_feature_sales_history" },
  // Cuadre de caja (docs/217); marcarlo marca también «Registro manual de ventas».
  { key: "cash_up", labelKey: "equipo_feature_cash_up" },
  // POS propio (docs/268); marcarlo marca también «Registro manual de ventas» (al cobrar se guarda ahí).
  { key: "pos", labelKey: "equipo_feature_pos" },
  { key: "stats_finance", labelKey: "equipo_feature_stats_finance" },
  // Delegable desde docs/75: quien reciba esta función puede invitar/editar/quitar
  // gente del equipo, igual que el dueño — ver supabase/migrations/
  // 0015_team_delegate_management.sql para cómo queda atribuido correctamente a la
  // cuenta real (no a la del delegado).
  { key: "team", labelKey: "equipo_feature_team" },
]

interface MemberFormState {
  email: string
  name: string
  scope: string
  allowedFeatures: FeatureKey[]
  pdfAccess: TeamMemberPdfAccess
  /** Partes de cada módulo y PDF por tipo (docs/303, lib/team-parts.ts). */
  parts: TeamPart[]
}

const emptyForm = (): MemberFormState => ({
  email: "",
  name: "",
  scope: "dashboard",
  allowedFeatures: [],
  pdfAccess: "ninguno",
  parts: defaultParts([]),
})

// Módulos agrupados por área para que el dueño vea qué parte de cada uno da (docs/303).
const FEATURE_GROUPS: { titleKey: "equipo_group_kitchen" | "equipo_group_stock" | "equipo_group_sales" | "equipo_group_reports" | "equipo_group_team"; keys: FeatureKey[] }[] = [
  { titleKey: "equipo_group_kitchen", keys: ["recipes", "ingredients", "merma", "menus", "mep"] },
  { titleKey: "equipo_group_stock", keys: ["inventory", "purchase_orders_manual", "purchase_orders_auto"] },
  { titleKey: "equipo_group_sales", keys: ["manual_sales", "sales_history", "cash_up", "invoices", "pos"] },
  { titleKey: "equipo_group_reports", keys: ["stats_panorama", "stats_finance"] },
  { titleKey: "equipo_group_team", keys: ["team"] },
]
const ROLE_PRESETS: TeamRolePreset[] = ["waiter", "kitchen", "cashier", "manager"]
/** PDF que solo existen como administrativos (con costos): piden el nivel «administrativo». */
const ADMIN_ONLY_PDF = new Set(["inventory", "cash_up", "sales_history"])

export default function EquipoPage() {
  const canAccessTeam = useFeatureAccess("team")
  const { t } = useLanguage()

  if (canAccessTeam === null) return null

  if (!canAccessTeam) {
    return getAccessBlockReason("team") === "admin" ? (
      <AdminRestrictedPage sectionName={t("equipo_title")} />
    ) : (
      <FeatureLockedPage feature="team" title={t("equipo_locked_title")} description={t("equipo_locked_desc")} />
    )
  }

  return (
    <AuthGuard>
      <EquipoContent />
    </AuthGuard>
  )
}

function EquipoContent() {
  const { toast } = useToast()
  const { user } = useAuth()
  const { t, language } = useLanguage()
  const router = useRouter()

  const ASSIGNABLE_FEATURES = useMemo(
    () => ASSIGNABLE_FEATURE_DEFS.map((f) => ({ key: f.key, label: t(f.labelKey) })),
    [t],
  )
  const PDF_ACCESS_LABELS: Record<TeamMemberPdfAccess, string> = useMemo(
    () => ({
      ninguno: t("equipo_pdf_ninguno"),
      cliente: t("equipo_pdf_cliente"),
      administrativo: t("equipo_pdf_administrativo"),
    }),
    [t],
  )

  const [members, setMembers] = useState<TeamMember[]>([])
  const [businesses, setBusinesses] = useState<Business[]>([])
  const [dialogOpen, setDialogOpen] = useState(false)
  const [guideTeamReady,setGuideTeamReady]=useState(false)
  const [guideRecipes,setGuideRecipes]=useState(0)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<MemberFormState>(emptyForm())
  // Cola de personas por invitar en esta misma sesión del diálogo — permite armar
  // hasta MAX_TEAM_MEMBERS invitaciones, cada una con su propio acceso/herramientas/
  // PDFs, y enviarlas todas juntas en vez de abrir y cerrar el diálogo por persona.
  const [inviteQueue, setInviteQueue] = useState<MemberFormState[]>([])
  const [isSending, setIsSending] = useState(false)

  // Base fija (3) + lo que /admin le haya cedido de más a esta cuenta — ver
  // lib/storage/team.ts y lib/plan-overrides.ts.
  const MAX_TEAM_MEMBERS = getEffectiveMaxTeamMembers()

  const load = async () => {
    await ensureTeamMembersLoaded()
    setMembers(getTeamMembers())
    setBusinesses(getAllBusinesses())
  }

  useEffect(() => {
    let alive=true
    setGuideTeamReady(false);setGuideRecipes(0)
    void load().then(()=>{if(alive)setGuideTeamReady(true)}).catch(()=>{})
    if(user?.id)void countOwnRecipesAllBusinesses(user.id).then(n=>{if(alive&&n!==null)setGuideRecipes(n)}).catch(()=>{})
    return()=>{alive=false}
  }, [user?.id])

  const canInviteMore = members.length < MAX_TEAM_MEMBERS
  const slotsUsed = members.length + inviteQueue.length
  const hasRoomForForm = slotsUsed < MAX_TEAM_MEMBERS

  const businessNameById = useMemo(() => {
    const map = new Map<string, string>()
    businesses.forEach((b) => map.set(b.id, b.name))
    return map
  }, [businesses])

  const openInviteDialog = () => {
    if(user?.id)markGuidanceFact(user.id,null,"team-invite-opened")
    setEditingId(null)
    setForm(emptyForm())
    setInviteQueue([])
    setDialogOpen(true)
  }

  const isEmailTaken = (email: string) => {
    const normalized = email.trim().toLowerCase()
    return (
      members.some((m) => m.email.toLowerCase() === normalized) ||
      inviteQueue.some((q) => q.email.trim().toLowerCase() === normalized)
    )
  }

  const addCurrentToQueue = () => {
    if (!form.email.trim() || !form.email.includes("@")) {
      toast({ title: t("equipo_toast_invalid_email_title"), description: t("equipo_toast_invalid_email_add_desc"), variant: "destructive" })
      return
    }
    if (isEmailTaken(form.email)) {
      toast({ title: t("equipo_toast_duplicate_email_title"), description: t("equipo_toast_duplicate_email_desc"), variant: "destructive" })
      return
    }
    setInviteQueue((prev) => [...prev, form])
    setForm(emptyForm())
  }

  const removeFromQueue = (index: number) => {
    setInviteQueue((prev) => prev.filter((_, i) => i !== index))
  }

  const openEditDialog = (member: TeamMember) => {
    setEditingId(member.id)
    setForm({
      email: member.email,
      name: member.name || "",
      scope: member.scope,
      // Con las equivalencias de antes (docs/216): quien tenía Menús aparece con MEP marcada.
      allowedFeatures: effectiveMemberFeatures(member.allowedFeatures),
      pdfAccess: member.pdfAccess,
      // Quien es de antes de docs/303 aparece con lo que ya podía hacer.
      parts: storedParts(member.allowedFeatures) ?? defaultParts(effectiveMemberFeatures(member.allowedFeatures)),
    })
    setDialogOpen(true)
  }

  const togglePart = (part: TeamPart, checked: boolean) =>
    setForm((prev) => ({ ...prev, parts: checked ? [...new Set([...prev.parts, part])] : prev.parts.filter((x) => x !== part) }))

  const applyPreset = (role: TeamRolePreset) => {
    const preset = rolePreset(role, (m) => ownerPlanHas(m as FeatureKey))
    setForm((prev) => ({ ...prev, allowedFeatures: preset.modules as FeatureKey[], parts: preset.parts, pdfAccess: preset.pdfAccess }))
  }

  const toggleFeature = (key: FeatureKey, checked: boolean) => {
    setForm((prev) => ({
      ...prev,
      allowedFeatures: toggleTeamFeature(prev.allowedFeatures, key, checked),
      // Inventario, órdenes, reportes y merma necesitan precios: dan costos (docs/381).
      parts: checked && (COST_MODULES as readonly string[]).includes(key) ? [...new Set([...prev.parts, "info.costs" as TeamPart])] : prev.parts,
    }))
  }
  const costsByModule = form.allowedFeatures.some((f) => (COST_MODULES as readonly string[]).includes(f))

  // Etiquetas legibles para el correo de invitación real (ver app/api/team/invite/route.ts)
  // — se calculan acá porque ya están traducidas al idioma de quien invita, evitando
  // tener que volver a traducir del lado del servidor.
  const scopeLabelFor = (scope: string) =>
    scope === "dashboard"
      ? t("equipo_scope_dashboard_badge")
      : `${t("equipo_scope_business_prefix")} ${businessNameById.get(scope) || scope}`
  const toolsLabelFor = (features: FeatureKey[]) =>
    features.length > 0
      ? features.map((key) => ASSIGNABLE_FEATURES.find((f) => f.key === key)?.label || key).join(", ")
      : t("equipo_tools_none_label")

  const handleSubmit = async () => {
    if (editingId) {
      await updateTeamMember(editingId, {
        name: form.name.trim() || undefined,
        scope: form.scope,
        allowedFeatures: partsToStore(form.allowedFeatures, form.parts) as FeatureKey[],
        pdfAccess: form.pdfAccess,
      })
      if (user) {
        logActivity({ user, businessId: null, module: "equipo", action: "access_updated", entityLabel: form.email })
      }
      toast({ title: t("equipo_toast_access_updated_title"), description: t("equipo_toast_access_updated_desc").replace("{email}", form.email) })
      setDialogOpen(false)
      await load()
      return
    }

    // El formulario visible cuenta como "la última persona" de la tanda solo si
    // tiene un correo cargado — si el usuario ya armó su lista con "Agregar a la
    // lista" y deja el formulario en blanco, se ignora en vez de bloquear el envío.
    const formHasEmail = form.email.trim().length > 0
    if (inviteQueue.length === 0 && !formHasEmail) {
      toast({ title: t("equipo_toast_invalid_email_title"), description: t("equipo_toast_invalid_email_invite_desc"), variant: "destructive" })
      return
    }
    if (formHasEmail && !form.email.includes("@")) {
      toast({ title: t("equipo_toast_invalid_email_title"), description: t("equipo_toast_invalid_email_invite_desc"), variant: "destructive" })
      return
    }
    if (formHasEmail && isEmailTaken(form.email)) {
      toast({ title: t("equipo_toast_duplicate_email_title"), description: t("equipo_toast_duplicate_email_desc"), variant: "destructive" })
      return
    }

    const batch = formHasEmail ? [...inviteQueue, form] : inviteQueue
    const invited: string[] = []
    const emailFailed: string[] = []
    const failed: { email: string; message: string }[] = []

    setIsSending(true)
    for (const entry of batch) {
      // Manda primero la invitación real (crea/enlaza la cuenta real y otorga acceso
      // real de lectura al negocio — ver app/api/team/invite/route.ts) para conocer el
      // invitedUserId ANTES de guardar el roster, y así guardarlo junto con la fila —
      // es lo que permite revocar el acceso real después si se edita/quita a la persona.
      let invitedUserId: string | null = null
      try {
        const res = await fetch("/api/team/invite", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: entry.email,
            name: entry.name,
            scope: entry.scope,
            scopeLabel: scopeLabelFor(entry.scope),
            toolsLabel: toolsLabelFor(entry.allowedFeatures),
            pdfAccessLabel: PDF_ACCESS_LABELS[entry.pdfAccess],
          }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) {
          emailFailed.push(entry.email)
        } else {
          invitedUserId = data.invitedUserId || null
        }
      } catch {
        emailFailed.push(entry.email)
      }

      // El correo/cuenta real es best-effort: si falla, la persona sigue guardada en
      // el roster (Vista previa sigue funcionando) — no se revierte la invitación por
      // esto, solo se avisa aparte para que el dueño le comparta el acceso él mismo
      // mientras tanto.
      try {
        await inviteTeamMember({
          email: entry.email,
          name: entry.name,
          scope: entry.scope,
          allowedFeatures: partsToStore(entry.allowedFeatures, entry.parts) as FeatureKey[],
          pdfAccess: entry.pdfAccess,
          invitedUserId,
        })
        invited.push(entry.email)
      } catch (error) {
        failed.push({ email: entry.email, message: error instanceof Error ? error.message : t("equipo_error_generic") })
      }
    }
    setIsSending(false)

    await load()

    if (invited.length > 0) {
      if (user) {
        logActivity({ user, businessId: null, module: "equipo", action: "invited", entityLabel: invited.join(", ") })
      }
      toast({
        title: invited.length === 1 ? t("equipo_toast_invite_registered_title_singular") : t("equipo_toast_invite_registered_title_plural").replace("{count}", String(invited.length)),
        description: t("equipo_toast_invite_registered_desc").replace("{emails}", invited.join(", ")),
      })
    }
    if (emailFailed.length > 0) {
      toast({
        title: t("equipo_toast_email_failed_title"),
        description: t("equipo_toast_email_failed_desc").replace("{emails}", emailFailed.join(", ")),
        variant: "destructive",
      })
    }
    if (failed.length > 0) {
      toast({
        title: invited.length > 0 ? t("equipo_toast_some_failed_title") : t("equipo_toast_none_invited_title"),
        description: failed.map((f) => `${f.email}: ${f.message}`).join(" · "),
        variant: "destructive",
      })
    }

    if (failed.length === 0) {
      setDialogOpen(false)
    } else {
      // Deja en la lista solo a quienes fallaron, para que el usuario pueda corregir
      // (por ejemplo un correo duplicado) sin perder ni reescribir a los demás.
      setInviteQueue(batch.filter((entry) => failed.some((f) => f.email === entry.email)))
      setForm(emptyForm())
    }
  }

  const handleRemove = async (id: string, email: string) => {
    await removeTeamMember(id)
    if (user) {
      logActivity({ user, businessId: null, module: "equipo", action: "removed", entityLabel: email })
    }
    toast({ title: t("equipo_toast_removed_title"), description: t("equipo_toast_removed_desc").replace("{email}", email) })
    await load()
  }

  // Sin backend real no hay forma de darle a esta persona su propia sesión (ver
  // disclaimer del diálogo de invitar) — "Vista previa" es la manera de que el dueño
  // de la cuenta compruebe, en la app real, que la configuración de acceso que armó
  // realmente restringe lo que dice restringir: activa la simulación (ver
  // lib/storage/team-preview.ts) y aterriza exactamente donde esa persona aterrizaría
  // según su alcance (scope).
  const handlePreview = (member: TeamMember) => {
    startTeamPreview(member.id)
    router.push(member.scope === "dashboard" ? "/dashboard" : `/business/${member.scope}`)
  }

  return (
    <div className="flex min-h-screen bg-background">
      <Sidebar />
      <div className="flex-1 min-w-0 p-4 md:p-6 lg:p-8">
        <div className="max-w-5xl mx-auto space-y-6">
          <EquipoTour hasMembers={members.length > 0} />
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex flex-col items-start sm:flex-row sm:items-center gap-2 md:gap-4">
              <Link href="/dashboard">
                <Button variant="ghost" size="sm" className="gap-2">
                  <ArrowLeft className="h-4 w-4" />
                  <span className="hidden sm:inline">{t("mi_plan_back_to_dashboard")}</span>
                  <span className="sm:hidden">{t("common_back")}</span>
                </Button>
              </Link>
              <div data-tour="equipo-header">
                <AdviceSignal id="equipo-02" when={guideTeamReady&&guideRecipes>=3&&canInviteMore&&!members.length&&!dialogOpen&&!hasGuidanceFact(user?.id,null,"team-invite-opened")} selector='[data-tour="equipo-invite"]'/>
                <AdviceSignal id="equipo-04" when={guideTeamReady&&!!user?.id&&members.some(m=>m.ownerId===user.id&&m.activity.length>0)&&!dialogOpen} selector='[data-tour="equipo-members"]'/>
                <h1 className="text-2xl md:text-3xl font-bold text-foreground flex items-center gap-2">
                  <GmTeam className="h-6 w-6 text-primary" />
                  {t("equipo_title")}
                </h1>
                <p className="text-sm md:text-base text-muted-foreground">
                  {t("equipo_subtitle").replace("{max}", String(MAX_TEAM_MEMBERS))}
                </p>
              </div>
            </div>

            <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
              <DialogTrigger asChild>
                <Button data-tour="equipo-invite" onClick={openInviteDialog} disabled={!canInviteMore} className="gap-2">
                  <Mail className="h-4 w-4" />
                  {t("equipo_invite_button")}
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle>{editingId ? t("equipo_dialog_title_edit") : t("equipo_dialog_title_invite")}</DialogTitle>
                  <DialogDescription>
                    {editingId
                      ? t("equipo_dialog_desc_edit").replace("{email}", form.email)
                      : t("equipo_dialog_desc_invite").replace("{max}", String(MAX_TEAM_MEMBERS))}
                  </DialogDescription>
                </DialogHeader>

                <div className="space-y-5 py-2">
                  {!editingId && inviteQueue.length > 0 && (
                    <div className="space-y-2">
                      <Label>{t("equipo_queue_label").replace("{count}", String(inviteQueue.length))}</Label>
                      <div className="space-y-1.5">
                        {inviteQueue.map((entry, index) => (
                          <div
                            key={`${entry.email}-${index}`}
                            className="flex items-center justify-between gap-2 text-sm bg-muted/40 rounded-lg px-3 py-2"
                          >
                            <span className="truncate">{entry.name ? `${entry.name} · ${entry.email}` : entry.email}</span>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-6 w-6 p-0 shrink-0 text-muted-foreground hover:text-destructive"
                              onClick={() => removeFromQueue(index)}
                            >
                              ×
                            </Button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {(editingId || hasRoomForForm) && (
                    <>
                  <div className="space-y-2">
                    <Label htmlFor="team-email">{t("equipo_field_email_label")}</Label>
                    <Input
                      id="team-email"
                      type="email"
                      placeholder={t("equipo_field_email_placeholder")}
                      value={form.email}
                      disabled={!!editingId}
                      onChange={(e) => setForm((prev) => ({ ...prev, email: e.target.value }))}
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="team-name">{t("equipo_field_name_label")}</Label>
                    <Input
                      id="team-name"
                      placeholder={t("equipo_field_name_placeholder")}
                      value={form.name}
                      onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                    />
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center gap-1.5"><Label>{t("equipo_field_access_label")}</Label><InfoHint about={t("equipo_field_access_label")}>{t("equipo_scope_hint")}</InfoHint></div>
                    <Select value={form.scope} onValueChange={(value) => setForm((prev) => ({ ...prev, scope: value }))}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="dashboard">
                          <span className="flex items-center gap-2">
                            <LayoutDashboard className="h-4 w-4" />
                            {t("equipo_scope_dashboard_option")}
                          </span>
                        </SelectItem>
                        {businesses.map((b) => (
                          <SelectItem key={b.id} value={b.id}>
                            <span className="flex items-center gap-2">
                              <Building2 className="h-4 w-4" />
                              {t("equipo_scope_business_prefix")} {b.name}
                            </span>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center gap-1.5"><Label>{t("equipo_field_tools_label")}</Label><InfoHint about={t("equipo_field_tools_label")}>{t("equipo_presets_hint")}</InfoHint></div>
                    {/* Plantillas de un toque (docs/303): después se puede cambiar cada casilla. */}
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap gap-1.5" data-tour="equipo-presets">
                        {ROLE_PRESETS.map((role) => (
                          <Button key={role} type="button" size="sm" variant="outline" className="h-9" onClick={() => applyPreset(role)}>
                            {t(`equipo_preset_${role}` as "equipo_preset_waiter")}
                          </Button>
                        ))}
                      </div>
                    </div>
                    <div className="space-y-4 border border-border rounded-lg p-3">
                      {FEATURE_GROUPS.map((group) => {
                        const items = ASSIGNABLE_FEATURES.filter((f) => group.keys.includes(f.key))
                        if (items.length === 0) return null
                        return (
                          <div key={group.titleKey} className="space-y-2">
                            <p className="text-xs font-semibold text-muted-foreground">{t(group.titleKey)}</p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {items.map((feature) => (
                                <div key={feature.key} className="flex items-center gap-2">
                                  <Checkbox
                                    id={`feature-${feature.key}`}
                                    checked={form.allowedFeatures.includes(feature.key)}
                                    onCheckedChange={(checked) => toggleFeature(feature.key, checked === true)}
                                  />
                                  <Label htmlFor={`feature-${feature.key}`} className="text-sm font-normal cursor-pointer">
                                    {feature.label}
                                  </Label>
                                </div>
                              ))}
                            </div>
                            {/* Partes del POS (docs/303). */}
                            {group.keys.includes("pos") && form.allowedFeatures.includes("pos") && (
                              <div className="ml-6 space-y-2 rounded-md bg-muted/40 p-3">
                                <p className="text-xs font-medium">{t("equipo_pos_parts_label")}</p>
                                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                  {POS_PARTS.map((part) => (
                                    <div key={part} className="flex items-start gap-2">
                                      <Checkbox id={`part-${part}`} checked={form.parts.includes(part)} onCheckedChange={(c) => togglePart(part, c === true)} className="mt-0.5" />
                                      <Label htmlFor={`part-${part}`} className="text-sm font-normal cursor-pointer">
                                        {t(`equipo_part_${part.replace(".", "_")}` as "equipo_part_pos_orders")}
                                      </Label>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </div>

                  {/* Qué información ve (docs/304): costos, márgenes y precios de compra. */}
                  <div className="space-y-2" data-tour="equipo-info">
                    <Label>{t("equipo_info_label")}</Label>
                    {INFO_PARTS.map((part) => (
                      <div key={part} className="flex items-start gap-2 rounded-lg border border-border p-3">
                        <Checkbox
                          id={`part-${part}`}
                          checked={form.parts.includes(part) || costsByModule}
                          disabled={costsByModule}
                          onCheckedChange={(c) => togglePart(part, c === true)}
                          className="mt-0.5"
                        />
                        <Label htmlFor={`part-${part}`} className="cursor-pointer text-sm font-normal">
                          <span className="block font-medium">{t("equipo_part_info_costs")}</span>
                          <span className="block text-xs text-muted-foreground">{t("equipo_part_info_costs_desc")}</span>
                          {costsByModule && <span className="mt-1 block text-xs text-muted-foreground">{t("equipo_info_costs_by_module")}</span>}
                        </Label>
                      </div>
                    ))}
                  </div>

                  <div className="space-y-2">
                    <Label className="flex items-center gap-2">
                      {t("equipo_field_pdf_label")}
                    </Label>
                    <RadioGroup
                      value={form.pdfAccess}
                      onValueChange={(value) => setForm((prev) => ({ ...prev, pdfAccess: value as TeamMemberPdfAccess }))}
                    >
                      {(Object.keys(PDF_ACCESS_LABELS) as TeamMemberPdfAccess[]).map((level) => (
                        <div key={level} className="flex items-center gap-2">
                          <RadioGroupItem value={level} id={`pdf-${level}`} />
                          <Label htmlFor={`pdf-${level}`} className="text-sm font-normal cursor-pointer">
                            {PDF_ACCESS_LABELS[level]}
                          </Label>
                        </div>
                      ))}
                    </RadioGroup>
                    {/* PDF por tipo (docs/303). */}
                    {form.pdfAccess !== "ninguno" && (
                      <div className="space-y-2 rounded-md bg-muted/40 p-3">
                        <p className="text-xs font-medium">{t("equipo_pdf_kinds_label")}</p>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {TEAM_PDF_KINDS.map((kind) => {
                            const part = `pdf.${kind}` as TeamPart
                            const needsAdmin = ADMIN_ONLY_PDF.has(kind) && form.pdfAccess !== "administrativo"
                            return (
                              <div key={kind} className="flex items-start gap-2">
                                <Checkbox id={`pdfk-${kind}`} checked={!needsAdmin && form.parts.includes(part)} disabled={needsAdmin} onCheckedChange={(c) => togglePart(part, c === true)} className="mt-0.5" />
                                <Label htmlFor={`pdfk-${kind}`} className="text-sm font-normal cursor-pointer">
                                  {t(`equipo_pdf_kind_${kind}` as "equipo_pdf_kind_recipe")}
                                  {needsAdmin && <span className="block text-xs text-muted-foreground">{t("equipo_pdf_admin_only")}</span>}
                                </Label>
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  {!editingId && slotsUsed + 1 < MAX_TEAM_MEMBERS && (
                    <Button type="button" variant="outline" size="sm" className="h-auto min-h-9 w-full gap-2 whitespace-normal py-2 sm:w-auto" onClick={addCurrentToQueue}>
                      <Mail className="h-4 w-4" />
                      {t("equipo_add_to_queue_button")}
                    </Button>
                  )}
                    </>
                  )}

                  {!editingId && !hasRoomForForm && (
                    <p className="text-sm text-muted-foreground">
                      {t("equipo_queue_full_notice").replace("{max}", String(MAX_TEAM_MEMBERS))}
                    </p>
                  )}

                  {!editingId && (
                    <div className="flex items-start gap-2 p-3 rounded-lg bg-muted/50 border border-border text-xs text-muted-foreground">
                      <Info className="h-4 w-4 shrink-0 mt-0.5" />
                      <p>{t("equipo_no_backend_notice")}</p>
                    </div>
                  )}
                </div>

                <DialogFooter>
                  <Button variant="outline" onClick={() => setDialogOpen(false)}>
                    {t("common_cancel")}
                  </Button>
                  <Button onClick={handleSubmit} disabled={isSending}>
                    {(() => {
                      if (isSending) return t("equipo_sending_button")
                      if (editingId) return t("equipo_save_changes_button")
                      const totalToSend = inviteQueue.length + (form.email.trim() ? 1 : 0)
                      // BUG CORREGIDO: con 1 en la cola y el campo de correo vacío, el total
                      // es 1 pero siempre se usaba la plantilla plural ("Enviar 1 invitaciones")
                      // porque la condición solo miraba si la cola tenía algo, no el total real.
                      return totalToSend > 1
                        ? t("equipo_send_invitations_button").replace("{count}", String(totalToSend))
                        : t("equipo_send_invitation_button")
                    })()}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>

          <div className="text-sm text-muted-foreground">
            {t("equipo_members_count").replace("{count}", String(members.length)).replace("{max}", String(MAX_TEAM_MEMBERS))}
            {!canInviteMore && ` ${t("equipo_max_reached_suffix")}`}
          </div>

          {members.length === 0 ? (
            <Card className="border-dashed">
              <CardContent className="flex flex-col items-center justify-center py-16 text-center gap-3">
                <Users className="h-12 w-12 text-text-4/50" />
                <h3 className="text-lg font-semibold">{t("equipo_empty_title")}</h3>
                <p className="text-text-3 text-sm max-w-md">
                  {t("equipo_subtitle").replace("{max}", String(MAX_TEAM_MEMBERS))}
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-4" data-tour="equipo-members">
              {members.map((member) => (
                <Card key={member.id} className="border-hairline bg-card">
                  <CardHeader className="pb-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-primary-soft flex items-center justify-center shrink-0 text-sm font-medium text-primary">
                          {(member.name || member.email).charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <CardTitle className="text-base flex items-center gap-2 flex-wrap">
                            {member.name || member.email}
                            <span
                              className={`text-xs font-medium px-2 py-0.5 rounded-full ${
                                member.status === "activo"
                                  ? "bg-success-soft text-success"
                                  : "bg-secondary text-muted-foreground"
                              }`}
                            >
                              {member.status === "activo" ? t("equipo_status_active") : t("equipo_status_invited")}
                            </span>
                          </CardTitle>
                          {member.name && <CardDescription>{member.email}</CardDescription>}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <Button variant="ghost" size="sm" onClick={() => handlePreview(member)} className="gap-1.5">
                          <Eye className="h-3.5 w-3.5" />
                          <span className="hidden sm:inline">{t("equipo_preview_button")}</span>
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => openEditDialog(member)} className="gap-1.5">
                          <Pencil className="h-3.5 w-3.5" />
                          <span className="hidden sm:inline">{t("equipo_edit_button")}</span>
                        </Button>
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button variant="ghost" size="sm" className="gap-1.5 text-destructive hover:text-destructive">
                              <Trash2 className="h-3.5 w-3.5" />
                              <span className="hidden sm:inline">{t("equipo_remove_button")}</span>
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>{t("equipo_remove_confirm_title").replace("{name}", member.name || member.email)}</AlertDialogTitle>
                              <AlertDialogDescription>{t("equipo_remove_confirm_desc")}</AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>{t("common_cancel")}</AlertDialogCancel>
                              <AlertDialogAction onClick={() => handleRemove(member.id, member.email)}>
                                {t("equipo_remove_button")}
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="flex flex-wrap gap-2 text-sm">
                      <Badge variant="outline" className="gap-1.5">
                        {member.scope === "dashboard" ? (
                          <>
                            <LayoutDashboard className="h-3 w-3" />
                            {t("equipo_scope_dashboard_badge")}
                          </>
                        ) : (
                          <>
                            <Building2 className="h-3 w-3" />
                            {businessNameById.get(member.scope) || t("equipo_business_deleted")}
                          </>
                        )}
                      </Badge>
                      <Badge variant="outline" className="gap-1.5">
                        <FileText className="h-3 w-3" />
                        {t("equipo_pdf_badge_prefix")} {PDF_ACCESS_LABELS[member.pdfAccess]}
                      </Badge>
                    </div>

                    {effectiveMemberFeatures(member.allowedFeatures).length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {effectiveMemberFeatures(member.allowedFeatures).map((key) => (
                          <Badge key={key} variant="secondary" className="text-xs">
                            {ASSIGNABLE_FEATURES.find((f) => f.key === key)?.label || key}
                          </Badge>
                        ))}
                      </div>
                    )}
                    {!memberHasPart(member.allowedFeatures, "info.costs") && <p className="text-xs text-muted-foreground">{t("equipo_info_no_costs_badge")}</p>}
                    {effectiveMemberFeatures(member.allowedFeatures).includes("pos") && (
                      <p className="text-xs text-muted-foreground">
                        {t("equipo_pos_parts_badge").replace(
                          "{parts}",
                          POS_PARTS.filter((p) => memberHasPart(member.allowedFeatures, p))
                            .map((p) => t(`equipo_part_${p.replace(".", "_")}` as "equipo_part_pos_orders"))
                            .join(" · ") || t("equipo_tools_none_label"),
                        )}
                      </p>
                    )}

                    <div className="pt-3 border-t border-hairline">
                      <p className="text-[10.5px] font-semibold text-text-4 mb-1.5">
                        {t("equipo_activity_label")}
                      </p>
                      {member.activity.length === 0 ? (
                        <p className="text-xs text-text-4 flex items-center gap-1.5">
                          <Clock className="h-3 w-3" />
                          {t("equipo_activity_empty")}
                        </p>
                      ) : (
                        <ul className="space-y-1">
                          {member.activity.map((entry) => (
                            <li key={entry.id} className="text-xs text-text-4">
                              {entry.description} · {formatDateTime(entry.timestamp)}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
