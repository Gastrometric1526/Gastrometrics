/**
 * Tipos de la base de datos de Supabase — reflejan 1 a 1 el esquema real, resultado
 * de aplicar supabase/migrations/0001_init.sql en adelante, en orden (0001 → 0005 a la
 * fecha de este archivo). Ver docs/12-guia-backend.md y docs/52.
 *
 * businesses/ingredients/recipes/recipes_trash/inventory_items/inventory_snapshots/
 * menus/purchase_orders guardan solo un puñado de columnas reales (id, business_id,
 * owner_id, nombre, fechas — lo que hace falta para RLS/índices/orden) y el resto del
 * objeto completo (tal como lo define types/ingredient.ts, types/recipe.ts, etc.) en
 * una columna `data jsonb` — ver 0005_ids_as_text.sql para el porqué. `Data` de cada
 * tabla abajo es un `Record<string, unknown>` a propósito: el mapeo real hacia/desde el
 * tipo de dominio (Ingredient, Recipe, ...) vive en lib/storage/*.ts, no aquí.
 *
 * Escrito a mano en vez de generado con `supabase gen types` — cuando se quiera
 * regenerar contra el proyecto real:
 *   npx supabase gen types typescript --project-id <id> > types/database.ts
 * (había que fusionar a mano el resultado con los comentarios de este archivo).
 */

export interface Database {
  public: {
    Tables: {
      businesses: {
        Row: {
          id: string
          owner_id: string
          name: string
          created_at: string
          data: Record<string, unknown>
        }
        Insert: Omit<Database["public"]["Tables"]["businesses"]["Row"], "created_at" | "data"> & {
          created_at?: string
          data?: Record<string, unknown>
        }
        Update: Partial<Database["public"]["Tables"]["businesses"]["Row"]>
        Relationships: never[]
      }
      business_members: {
        Row: {
          business_id: string
          user_id: string
          role: string
          invited_at: string
        }
        Insert: Omit<Database["public"]["Tables"]["business_members"]["Row"], "invited_at"> & {
          invited_at?: string
        }
        Update: Partial<Database["public"]["Tables"]["business_members"]["Row"]>
        Relationships: never[]
      }
      business_invites: {
        Row: {
          token: string
          business_id: string
          role: string
          created_at: string
        }
        Insert: Omit<Database["public"]["Tables"]["business_invites"]["Row"], "created_at" | "token"> & {
          token?: string
          created_at?: string
        }
        Update: Partial<Database["public"]["Tables"]["business_invites"]["Row"]>
        Relationships: never[]
      }
      ingredients: {
        Row: {
          id: string
          business_id: string | null
          owner_id: string
          name: string
          category: string
          created_at: string
          updated_at: string
          data: Record<string, unknown>
        }
        Insert: Omit<Database["public"]["Tables"]["ingredients"]["Row"], "created_at" | "updated_at" | "data"> & {
          created_at?: string
          updated_at?: string
          data?: Record<string, unknown>
        }
        Update: Partial<Database["public"]["Tables"]["ingredients"]["Row"]>
        Relationships: never[]
      }
      recipes: {
        Row: {
          id: string
          business_id: string | null
          owner_id: string
          name: string
          classification: string
          is_sub_recipe: boolean
          created_at: string
          updated_at: string
          data: Record<string, unknown>
        }
        Insert: Omit<
          Database["public"]["Tables"]["recipes"]["Row"],
          "created_at" | "updated_at" | "data" | "is_sub_recipe"
        > & {
          created_at?: string
          updated_at?: string
          data?: Record<string, unknown>
          is_sub_recipe?: boolean
        }
        Update: Partial<Database["public"]["Tables"]["recipes"]["Row"]>
        Relationships: never[]
      }
      recipes_trash: {
        Row: {
          id: string
          recipe_id: string
          business_id: string | null
          owner_id: string
          deleted_at: string
          data: Record<string, unknown>
        }
        Insert: Omit<Database["public"]["Tables"]["recipes_trash"]["Row"], "deleted_at" | "data"> & {
          deleted_at?: string
          data?: Record<string, unknown>
        }
        Update: Partial<Database["public"]["Tables"]["recipes_trash"]["Row"]>
        Relationships: never[]
      }
      inventory_items: {
        Row: {
          id: string
          business_id: string | null
          owner_id: string
          updated_at: string
          data: Record<string, unknown>
        }
        Insert: Omit<Database["public"]["Tables"]["inventory_items"]["Row"], "updated_at" | "data"> & {
          updated_at?: string
          data?: Record<string, unknown>
        }
        Update: Partial<Database["public"]["Tables"]["inventory_items"]["Row"]>
        Relationships: never[]
      }
      inventory_snapshots: {
        Row: {
          id: string
          business_id: string | null
          owner_id: string
          date: string
          data: Record<string, unknown>
        }
        Insert: Omit<Database["public"]["Tables"]["inventory_snapshots"]["Row"], "date" | "data"> & {
          date?: string
          data?: Record<string, unknown>
        }
        Update: Partial<Database["public"]["Tables"]["inventory_snapshots"]["Row"]>
        Relationships: never[]
      }
      menus: {
        Row: {
          id: string
          business_id: string | null
          owner_id: string
          name: string
          created_at: string
          updated_at: string
          data: Record<string, unknown>
        }
        Insert: Omit<Database["public"]["Tables"]["menus"]["Row"], "created_at" | "updated_at" | "data"> & {
          created_at?: string
          updated_at?: string
          data?: Record<string, unknown>
        }
        Update: Partial<Database["public"]["Tables"]["menus"]["Row"]>
        Relationships: never[]
      }
      purchase_orders: {
        Row: {
          id: string
          business_id: string | null
          owner_id: string
          created_at: string
          data: Record<string, unknown>
        }
        Insert: Omit<Database["public"]["Tables"]["purchase_orders"]["Row"], "created_at" | "data"> & {
          created_at?: string
          data?: Record<string, unknown>
        }
        Update: Partial<Database["public"]["Tables"]["purchase_orders"]["Row"]>
        Relationships: never[]
      }
      sales_imports: {
        Row: {
          id: string
          business_id: string | null
          owner_id: string
          created_at: string
          data: Record<string, unknown>
        }
        Insert: Omit<Database["public"]["Tables"]["sales_imports"]["Row"], "created_at" | "data"> & {
          created_at?: string
          data?: Record<string, unknown>
        }
        Update: Partial<Database["public"]["Tables"]["sales_imports"]["Row"]>
        Relationships: never[]
      }
      // POS propio (docs/268, migración 0039): plano, extras y pedidos abiertos.
      // Solicitudes para recuperar una cuenta (0041, docs/285).
      account_recovery_requests: {
        Row: {
          id: string
          kind: "forgot_email" | "lost_email" | "restore_content"
          full_name: string | null
          business_name: string | null
          contact: string
          possible_emails: string | null
          details: string | null
          user_id: string | null
          user_email: string | null
          language: string | null
          status: "nuevo" | "resuelto"
          resolved_at: string | null
          created_at: string
        }
        Insert: Partial<Omit<Database["public"]["Tables"]["account_recovery_requests"]["Row"], "kind" | "contact">> & { kind: Database["public"]["Tables"]["account_recovery_requests"]["Row"]["kind"]; contact: string }
        Update: Partial<Database["public"]["Tables"]["account_recovery_requests"]["Row"]>
        Relationships: never[]
      }
      // Seguimiento de cada cuenta en /admin (0052, docs/451).
      admin_crm: {
        Row: {
          account_id: string
          stage: "new" | "to_contact" | "contacted" | "demo_scheduled" | "demo_done" | "trial" | "interested" | "paid" | "not_interested"
          notes: string
          next_at: string | null
          updated_by: string | null
          updated_at: string
        }
        Insert: Partial<Database["public"]["Tables"]["admin_crm"]["Row"]> & { account_id: string }
        Update: Partial<Database["public"]["Tables"]["admin_crm"]["Row"]>
        Relationships: never[]
      }
      // Personas con acceso a /admin (0040, docs/282).
      admin_members: {
        Row: {
          email: string
          role: "owner" | "admin"
          status: "pending" | "invited" | "active"
          invited_at: string | null
          invited_by: string | null
          accepted_at: string | null
          last_login_at: string | null
          created_at: string
          created_by: string | null
        }
        Insert: Partial<Omit<Database["public"]["Tables"]["admin_members"]["Row"], "email">> & { email: string }
        Update: Partial<Database["public"]["Tables"]["admin_members"]["Row"]>
        Relationships: never[]
      }
      pos_data: {
        Row: {
          id: string
          business_id: string | null
          owner_id: string
          kind: "floor" | "config" | "order"
          updated_at: string
          sync_attempt_id: string | null
          sync_epoch: string | null
          data: Record<string, unknown>
        }
        Insert: Omit<Database["public"]["Tables"]["pos_data"]["Row"], "updated_at" | "data" | "sync_attempt_id" | "sync_epoch"> & {
          sync_attempt_id?: string | null
          sync_epoch?: string | null
          updated_at?: string
          data?: Record<string, unknown>
        }
        Update: Partial<Database["public"]["Tables"]["pos_data"]["Row"]>
        Relationships: never[]
      }
      pos_sync_receipts: {
        Row: { actor_id: string; attempt_id: string; business_id: string | null; workspace_owner_id: string; order_id: string; revision: number; created_at: string }
        Insert: never
        Update: never
        Relationships: never[]
      }
      invoices: {
        Row: {
          id: string
          business_id: string | null
          owner_id: string
          number: string
          created_at: string
          data: Record<string, unknown>
        }
        Insert: Omit<Database["public"]["Tables"]["invoices"]["Row"], "created_at" | "data"> & {
          created_at?: string
          data?: Record<string, unknown>
        }
        Update: Partial<Database["public"]["Tables"]["invoices"]["Row"]>
        Relationships: never[]
      }
      pos_column_mappings: {
        Row: {
          id: string
          business_id: string | null
          owner_id: string
          updated_at: string
          data: Record<string, unknown>
        }
        Insert: Omit<Database["public"]["Tables"]["pos_column_mappings"]["Row"], "updated_at" | "data"> & {
          updated_at?: string
          data?: Record<string, unknown>
        }
        Update: Partial<Database["public"]["Tables"]["pos_column_mappings"]["Row"]>
        Relationships: never[]
      }
      dish_name_mappings: {
        Row: {
          id: string
          business_id: string | null
          owner_id: string
          updated_at: string
          data: Record<string, unknown>
        }
        Insert: Omit<Database["public"]["Tables"]["dish_name_mappings"]["Row"], "updated_at" | "data"> & {
          updated_at?: string
          data?: Record<string, unknown>
        }
        Update: Partial<Database["public"]["Tables"]["dish_name_mappings"]["Row"]>
        Relationships: never[]
      }
      team_members: {
        Row: {
          id: string
          owner_id: string
          email: string
          name: string | null
          status: string
          scope: string
          allowed_features: unknown
          pdf_access: string
          invited_user_id: string | null
          activity: unknown
          invited_at: string
          updated_at: string
        }
        Insert: Omit<
          Database["public"]["Tables"]["team_members"]["Row"],
          "status" | "scope" | "allowed_features" | "pdf_access" | "activity" | "invited_at" | "updated_at"
        > & {
          status?: string
          scope?: string
          allowed_features?: unknown
          pdf_access?: string
          activity?: unknown
          invited_at?: string
          updated_at?: string
        }
        Update: Partial<Database["public"]["Tables"]["team_members"]["Row"]>
        Relationships: never[]
      }
      feedback: {
        Row: {
          id: string
          type: string
          message: string
          user_name: string | null
          user_email: string | null
          page: string | null
          image_data_url: string | null
          status: string
          admin_reply: string | null
          replied_at: string | null
          created_at: string
          preferred_language: string
        }
        Insert: Omit<
          Database["public"]["Tables"]["feedback"]["Row"],
          "status" | "created_at" | "admin_reply" | "replied_at" | "preferred_language"
        > & {
          status?: string
          created_at?: string
          admin_reply?: string | null
          replied_at?: string | null
          preferred_language?: string
        }
        Update: Partial<Database["public"]["Tables"]["feedback"]["Row"]>
        Relationships: never[]
      }
      account_plans: {
        Row: {
          account_id: string
          plan_slug: string
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          plan_expires_at: string | null
          updated_at: string
          // Aviso de cambio de plan pendiente de mostrar (popup en dashboard), ver
          // supabase/migrations/0018_plan_change_notice.sql y docs/89.
          last_change_from_plan: string | null
          last_change_to_plan: string | null
          last_change_amount_cents: number | null
          last_change_next_charge_at: string | null
          last_change_expires_at: string | null
          last_change_source: string | null
          last_change_at: string | null
          last_change_acknowledged: boolean
          // Negocios/cupos de equipo extra otorgados a mano desde /admin, por encima
          // del límite base del plan — ver supabase/migrations/0019_account_overrides.sql.
          extra_businesses: number
          extra_team_seats: number
          // Cancelación en curso de una suscripción real (Portal de Cliente de Stripe) —
          // ver supabase/migrations/0023_plan_cancellation_status.sql.
          cancel_at_period_end: boolean
          current_period_end: string | null
          // Para qué valor de plan_expires_at ya se mandó el recordatorio de 3 días —
          // ver supabase/migrations/0025_plan_expiry_reminder.sql.
          expiry_reminder_sent_for: string | null
        }
        Insert: Omit<
          Database["public"]["Tables"]["account_plans"]["Row"],
          | "updated_at"
          | "stripe_customer_id"
          | "stripe_subscription_id"
          | "plan_expires_at"
          | "last_change_from_plan"
          | "last_change_to_plan"
          | "last_change_amount_cents"
          | "last_change_next_charge_at"
          | "last_change_expires_at"
          | "last_change_source"
          | "last_change_at"
          | "last_change_acknowledged"
          | "extra_businesses"
          | "extra_team_seats"
          | "cancel_at_period_end"
          | "current_period_end"
          | "expiry_reminder_sent_for"
        > & {
          updated_at?: string
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          plan_expires_at?: string | null
          last_change_from_plan?: string | null
          last_change_to_plan?: string | null
          last_change_amount_cents?: number | null
          last_change_next_charge_at?: string | null
          last_change_expires_at?: string | null
          last_change_source?: string | null
          last_change_at?: string | null
          last_change_acknowledged?: boolean
          extra_businesses?: number
          extra_team_seats?: number
          cancel_at_period_end?: boolean
          current_period_end?: string | null
          expiry_reminder_sent_for?: string | null
        }
        Update: Partial<Database["public"]["Tables"]["account_plans"]["Row"]>
        Relationships: never[]
      }
      profiles: {
        Row: {
          id: string
          full_name: string
          nationality: string
          currency: string
          business_type: string
          business_size: string
          industry_experience: string
          email_verified: boolean
          onboarding_completed: boolean
          preferred_language: string
          product_updates_opt_in: boolean
          terms_accepted_at: string | null
          terms_version: string | null
          deletion_requested_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: Omit<
          Database["public"]["Tables"]["profiles"]["Row"],
          | "created_at"
          | "updated_at"
          | "preferred_language"
          | "product_updates_opt_in"
          | "terms_accepted_at"
          | "terms_version"
          | "deletion_requested_at"
        > & {
          created_at?: string
          updated_at?: string
          preferred_language?: string
          product_updates_opt_in?: boolean
          terms_accepted_at?: string | null
          terms_version?: string | null
          deletion_requested_at?: string | null
        }
        Update: Partial<Database["public"]["Tables"]["profiles"]["Row"]>
        Relationships: never[]
      }
      activation_emails_sent: {
        Row: {
          id: number
          account_id: string
          email_type:
            | "first_recipe_reminder"
            | "day7_margin_checkin"
            | "first_sale_reinforcement"
            | "four_hour_experience"
            | "legal_update_notice"
          sent_at: string
        }
        Insert: Omit<Database["public"]["Tables"]["activation_emails_sent"]["Row"], "id" | "sent_at"> & {
          id?: number
          sent_at?: string
        }
        Update: Partial<Database["public"]["Tables"]["activation_emails_sent"]["Row"]>
        Relationships: never[]
      }
      recipe_drafts: {
        Row: {
          user_id: string
          business_key: string
          recipe_name: string
          data: Record<string, unknown>
          updated_at: string
        }
        Insert: Omit<Database["public"]["Tables"]["recipe_drafts"]["Row"], "updated_at" | "recipe_name" | "data"> & {
          recipe_name?: string
          data?: Record<string, unknown>
          updated_at?: string
        }
        Update: Partial<Database["public"]["Tables"]["recipe_drafts"]["Row"]>
        Relationships: never[]
      }
      reengagement_emails_sent: {
        Row: {
          id: number
          account_id: string
          email_type: "unfinished_recipe" | "inventory_count" | "review_reports" | "update_prices" | "we_miss_you"
          sent_at: string
        }
        Insert: Omit<Database["public"]["Tables"]["reengagement_emails_sent"]["Row"], "id" | "sent_at"> & {
          id?: number
          sent_at?: string
        }
        Update: Partial<Database["public"]["Tables"]["reengagement_emails_sent"]["Row"]>
        Relationships: never[]
      }
      page_views: {
        Row: {
          id: number
          path: string
          created_at: string
          language: string | null
          referrer: string | null
        }
        Insert: Omit<Database["public"]["Tables"]["page_views"]["Row"], "id" | "created_at"> & {
          id?: number
          created_at?: string
        }
        Update: Partial<Database["public"]["Tables"]["page_views"]["Row"]>
        Relationships: never[]
      }
      user_presence: {
        Row: {
          user_id: string
          last_seen_at: string
          total_active_seconds: number
        }
        Insert: Omit<Database["public"]["Tables"]["user_presence"]["Row"], "last_seen_at" | "total_active_seconds"> & {
          last_seen_at?: string
          total_active_seconds?: number
        }
        Update: Partial<Database["public"]["Tables"]["user_presence"]["Row"]>
        Relationships: never[]
      }
      activity_log: {
        Row: {
          id: number
          business_id: string | null
          user_id: string
          user_name: string
          module: string
          action: string
          entity_label: string | null
          metadata: unknown
          is_notification: boolean
          created_at: string
        }
        Insert: Omit<
          Database["public"]["Tables"]["activity_log"]["Row"],
          "id" | "business_id" | "entity_label" | "metadata" | "is_notification" | "created_at"
        > & {
          business_id?: string | null
          entity_label?: string | null
          metadata?: unknown
          is_notification?: boolean
          created_at?: string
        }
        Update: Partial<Database["public"]["Tables"]["activity_log"]["Row"]>
        Relationships: never[]
      }
    }
    Views: Record<string, never>
    Functions: {
      // ver supabase/migrations/0016_presence_time_tracking.sql — sin argumentos,
      // opera sobre auth.uid() del lado del servidor.
      bump_presence: {
        Args: Record<string, never>
        Returns: void
      }
    }
    Enums: Record<string, never>
    CompositeTypes: Record<string, never>
  }
}
