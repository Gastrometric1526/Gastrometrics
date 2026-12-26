# Matriz de guía contextual y tutorial focal (candidato, 25/12/2026)

169 temas en ayuda; 70 condiciones con productor registrado (69 contextuales + referido), 99 accesibles solo bajo demanda. 119 destinos focales mapeados a controles reales; si el control no se renderiza, se muestra la sección del manual. Un productor registrado **no equivale a aprobación de publicación**: aún necesita pruebas de navegador y CI.

| ID | Evento propuesto | Estado y evidencia | Control focal |
|---|---|---|---|
| bienvenida-01 | help.opened | MANUAL — originalmente bajo demanda | texto exacto |
| bienvenida-02 | help.discover | MANUAL — originalmente bajo demanda | texto exacto |
| bienvenida-03 | recipe.first_cost_saved | AUTOMÁTICO CANDIDATO — Loaded scoped first real recipe with a positive cost | texto exacto |
| bienvenida-04 | onboarding.closed_empty | AUTOMÁTICO CANDIDATO — Explicit welcome skip at least 72 hours ago; verified empty own scoped data and no business | texto exacto |
| bienvenida-05 | help.manual_requested | MANUAL — originalmente bajo demanda | texto exacto |
| cuenta-01 | help.account_opened | MANUAL — originalmente bajo demanda | texto exacto |
| cuenta-02 | help.signup_requested | MANUAL — originalmente bajo demanda | texto exacto |
| cuenta-03 | business.single_active | AUTOMÁTICO CANDIDATO — Loaded owner business list, one active business, actual spare business capacity and genuine recipes, seasoned usage | `/negocios [data-tour="negocios-new"]` |
| cuenta-04 | business.second_created | AUTOMÁTICO CANDIDATO — Successful second business creation, no observed navigation since on this device | `/negocios [data-tour="negocios-header"]` |
| cuenta-05 | help.dashboard_requested | MANUAL — originalmente bajo demanda | `/dashboard [data-tour="dash-header"]` |
| cuenta-06 | help.navigation_requested | MANUAL — originalmente bajo demanda | `/dashboard [data-tour="sidebar"]` |
| cuenta-07 | account.offline_value_ready | AUTOMÁTICO CANDIDATO — Verified owner offline snapshot availability, no current encrypted copy and no configuration intent on device, three hours active; target Settings shortcut | `/dashboard [data-offline-settings-link]` |
| ingredientes-01 | help.ingredients_requested | MANUAL — originalmente bajo demanda | `/ingredientes [data-tour="ing-header"]` |
| ingredientes-02 | ingredient.first_saved | AUTOMÁTICO CANDIDATO — Confirmed first ingredient save, optional field empty | `/ingredientes [data-tour="ing-new"]` |
| ingredientes-03 | ingredient.units_mixed | MANUAL — Requiere una revisión explícita o intención confirmada; no inferir alérgenos, contenido, sustitución o códigos no asociados. | `/ingredientes [data-tour="ing-unit-switch"]` |
| ingredientes-04 | ingredient.package_needed | MANUAL — Requiere una revisión explícita o intención confirmada; no inferir alérgenos, contenido, sustitución o códigos no asociados. | `/ingredientes [data-tour="ing-new"]` |
| ingredientes-05 | ingredient.catalog_empty | AUTOMÁTICO CANDIDATO — Loaded empty real ingredient catalogue alongside genuine recipes | `/ingredientes [data-tour="ing-import"]` |
| ingredientes-06 | ingredient.three_saved | AUTOMÁTICO CANDIDATO — At least three scoped real ingredients, no enabled waste | `/ingredientes [data-tour="ingredientes-merma-button"]` |
| ingredientes-07 | merma.cut_candidate | AUTOMÁTICO CANDIDATO — Explicit configured quantity waste without yield test | `/ingredientes [data-tour="ingredientes-merma-button"]` |
| ingredientes-08 | ingredient.allergens_pending | AUTOMÁTICO CANDIDATO — Actual newly saved ingredient without allergen review value (not allergen-free) | `/ingredientes [data-tour="ing-new"]` |
| ingredientes-09 | ingredient.allergen_suggestions_pending | AUTOMÁTICO CANDIDATO — Actual pending allergen suggestions from existing engine | `/ingredientes [data-tour="ing-allergen-review"]` |
| ingredientes-10 | ingredient.diet_unknown | MANUAL — Requiere una revisión explícita o intención confirmada; no inferir alérgenos, contenido, sustitución o códigos no asociados. | `/ingredientes [data-tour="ing-new"]` |
| ingredientes-11 | recipe.allergen_unreviewed | MANUAL — Requiere una revisión explícita o intención confirmada; no inferir alérgenos, contenido, sustitución o códigos no asociados. | `/ficha-tecnica [data-tour="ficha-dish-labels"]` |
| ingredientes-12 | recipe.diet_filter_unused | AUTOMÁTICO CANDIDATO — Two genuine recipes with validated explicit diet claims; filter unused on device | `/mis-recetas [data-tour="recetas-diet-filter"]` |
| ingredientes-13 | recipe.pdf_allergen_format_unused | MANUAL — Requiere una revisión explícita o intención confirmada; no inferir alérgenos, contenido, sustitución o códigos no asociados. | texto exacto |
| ingredientes-14 | help.ingredient_delete_requested | MANUAL — originalmente bajo demanda | `/ingredientes [data-ingredient-row]` |
| ingredientes-15 | ingredient.replacement_review | MANUAL — Requiere una revisión explícita o intención confirmada; no inferir alérgenos, contenido, sustitución o códigos no asociados. | `/ingredientes [data-ingredient-row]` |
| ingredientes-16 | ingredient.barcode_unlinked | AUTOMÁTICO CANDIDATO — Successful scoped catalogue read confirmed no alias; no later mapping evidence on device | `/ingredientes [data-testid="scanner-open-catalog"]` |
| ingredientes-17 | ingredient.scan_unknown | AUTOMÁTICO CANDIDATO — Explicit close of confirmed unknown-code quick form before any write, no later mapping | `/ingredientes [data-testid="scanner-open-catalog"]` |
| ficha-01 | help.recipe_sheet_requested | MANUAL — originalmente bajo demanda | `/ficha-tecnica [data-tour="ficha-header"]` |
| ficha-02 | recipe.first_saved_incomplete | MANUAL — La pantalla de edición permanece libre de consejos automáticos; falta acreditar el evento de guardado y la función aún no usada. | `/ficha-tecnica [data-tour="ficha-name-classification"]` |
| ficha-03 | help.recipe_draft_requested | MANUAL — originalmente bajo demanda | texto exacto |
| ficha-04 | recipe.first_cost_saved | AUTOMÁTICO CANDIDATO — Returned from saving a real recipe with confirmed cost | `/mis-recetas [data-recipe-card]` |
| ficha-05 | recipe.pricing_idle | AUTOMÁTICO CANDIDATO — Returned from saving a costed real recipe without selected pricing method or manually set price | `/ficha-tecnica [data-tour="ficha-pricing"]` |
| ficha-06 | recipe.foodcost_not_set | MANUAL — La pantalla de edición permanece libre de consejos automáticos; falta acreditar el evento de guardado y la función aún no usada. | `/ficha-tecnica [data-tour="ficha-pricing"]` |
| ficha-07 | recipe.delivery_channel_detected | MANUAL — La pantalla de edición permanece libre de consejos automáticos; falta acreditar el evento de guardado y la función aún no usada. | `/ficha-tecnica [data-tour="ficha-pricing"]` |
| ficha-08 | recipe.tax_missing_review | MANUAL — La pantalla de edición permanece libre de consejos automáticos; falta acreditar el evento de guardado y la función aún no usada. | `/ficha-tecnica [data-tour="ficha-price-tax"]` |
| ficha-09 | recipe.own_price_saved | AUTOMÁTICO CANDIDATO — Returned from saving a real recipe with explicit manual sale price and cost | `/mis-recetas [data-recipe-card]` |
| ficha-10 | recipe.portion_scale_unused | AUTOMÁTICO CANDIDATO — Real successfully saved recipe with known yield, ingredients and no scaling event or original snapshot | `/ficha-tecnica [data-tour="ficha-pax"]` |
| ficha-11 | recipe.library_seed_incomplete | AUTOMÁTICO CANDIDATO — Loaded own ingredients, no real recipes | `/mis-recetas [data-tour="recetas-import"]` |
| ficha-12 | recipe.list_return_after_save | AUTOMÁTICO CANDIDATO — Actual saved recipe shown in scoped library | `/mis-recetas [data-recipe-card]` |
| subrecetas-01 | help.subrecipes_requested | MANUAL — originalmente bajo demanda | `/mis-recetas [data-tour="recetas-stats"]` |
| subrecetas-02 | recipe.repeated_preparation_intent | MANUAL — La intención de preparar o vender una base no se infiere de nombres ni de una visita. | `/ficha-tecnica [data-tour="ficha-name-classification"]` |
| subrecetas-03 | subrecipe.first_saved | AUTOMÁTICO CANDIDATO — Returned from saving first real subrecipe | `/mis-recetas [data-recipe-card]` |
| subrecetas-04 | subrecipe.linked_first | AUTOMÁTICO CANDIDATO — Returned from saving recipe with actual linked subrecipe and cost | `/mis-recetas [data-recipe-card]` |
| subrecetas-05 | subrecipe.sale_intent | AUTOMÁTICO CANDIDATO — Returned from saving actual subrecipe with explicit sale price and real cost | `/ficha-tecnica [data-tour="ficha-pricing"]` |
| barra-01 | help.bar_requested | MANUAL — originalmente bajo demanda | `/ficha-tecnica [data-tour="ficha-kind"]` |
| barra-02 | beverage.first_saved | AUTOMÁTICO CANDIDATO — First actual ingredient save in beverage category, confirmed content | `/ingredientes [data-tour="ing-new"]` |
| barra-03 | beverage.recipe_available | AUTOMÁTICO CANDIDATO — Loaded real beverage ingredient and recipe library, no genuine beverage recipe | `/ficha-tecnica [data-tour="ficha-kind"]` |
| barra-04 | beverage.cocktail_intent | MANUAL — No inferir formas de venta o presentación sin dato explícito y contexto de bebida. | `/ficha-tecnica [data-tour="ficha-kind"]` |
| barra-05 | beverage.portion_pricing_needed | MANUAL — No inferir formas de venta o presentación sin dato explícito y contexto de bebida. | `/ficha-tecnica [data-tour="ficha-pricing"]` |
| barra-06 | beverage.stock_ready | MANUAL — No inferir formas de venta o presentación sin dato explícito y contexto de bebida. | `/inventario [data-tour="inv-register"]` |
| barra-07 | beverage.reports_available | AUTOMÁTICO CANDIDATO — Genuine sale linked to real beverage recipe, authorized finance/cost views, no finance visit on device | `/estadisticas #stats-tab-finanzas` |
| inventario-01 | help.inventory_requested | MANUAL — originalmente bajo demanda | `/inventario [data-tour="inv-header"]` |
| inventario-02 | inventory.statuses_ready | AUTOMÁTICO CANDIDATO — Counted real stock and a configured positive minimum, unused filter on device | `/inventario [data-testid="inventory-status-filter"]` |
| inventario-03 | inventory.first_count_pending | AUTOMÁTICO CANDIDATO — Loaded own ingredient, stock and count history; no physical count | `/inventario [data-tour="inv-register"]` |
| inventario-04 | inventory.count_import_intent | MANUAL — No inferir pérdidas, intención de importar/contar, ausencia histórica ni estado del conteo a partir de una pantalla. | `/inventario [data-tour="inv-register"]` |
| inventario-05 | inventory.stations_ready | AUTOMÁTICO CANDIDATO — Real stock count, configured stations, no station snapshot | `/inventario [data-tour="inv-stations-tab"]` |
| inventario-06 | inventory.value_available | AUTOMÁTICO CANDIDATO — Counted stock with positive package cost and known contents, cost permission | `/inventario [data-tour="inv-value"]` |
| inventario-07 | inventory.theory_available | AUTOMÁTICO CANDIDATO — Real count and nonzero consumption or receipt in existing theoretical-stock calculation | `/inventario [data-tour="inv-table"]` |
| inventario-08 | inventory.loss_review_available | AUTOMÁTICO CANDIDATO — Negative unexplained variance from real count calculation, no inferred cause; loss tab not opened on device | `/inventario [data-tour="inv-control-tab"]` |
| inventario-09 | inventory.desktop_count_done | MANUAL — No inferir pérdidas, intención de importar/contar, ausencia histórica ni estado del conteo a partir de una pantalla. | `/inventario [data-tour="inv-register"]` |
| inventario-10 | inventory.paper_count_intent | MANUAL — No inferir pérdidas, intención de importar/contar, ausencia histórica ni estado del conteo a partir de una pantalla. | `/inventario [data-tour="inv-actions"]` |
| inventario-11 | inventory.qr_sheet_exported | AUTOMÁTICO CANDIDATO — Successful generated QR sheet; no successful binding on this device | `/inventario [data-tour="inv-register"]` |
| inventario-12 | inventory.barcode_count_eligible | AUTOMÁTICO CANDIDATO — Confirmed barcode with active positive presentation, no successful barcode count on this device | `/inventario [data-tour="inv-register"]` |
| menus-01 | help.menus_requested | MANUAL — originalmente bajo demanda | `/menus [data-tour="menus-header"]` |
| menus-02 | recipe.menu_ready | AUTOMÁTICO CANDIDATO — Loaded real recipes, no saved menu | `/menus [data-tour="menus-new"]` |
| menus-03 | menu.first_saved | AUTOMÁTICO CANDIDATO — Successful first real menu creation; no menu PDF generated on device | `/menus [data-menu-card]` |
| menus-04 | menu.mep_not_used | AUTOMÁTICO CANDIDATO — Loaded real menu and successful scoped MEP document query; no prior planned data | `/menus [data-tour="menus-mep"]` |
| menus-05 | mep.first_open_no_day | AUTOMÁTICO CANDIDATO — Verified scoped MEP read, real planned items, no day assignments | `/mep [data-tour="mep-days"]` |
| menus-06 | mep.grouping_unused | AUTOMÁTICO CANDIDATO — Verified scoped MEP read, real preparations and multiple areas, grouping not used on device | `/mep [data-tour="mep-areas"]` |
| menus-07 | mep.menu_edit_intent | MANUAL — No inferir una intención de editar/compartir ni falta de planificación de un estado aún no cargado. | `/mep [data-tour="mep-menu"]` |
| menus-08 | menu.service_card_eligible | AUTOMÁTICO CANDIDATO — Successful first real dated menu save with PDF permission, no service card generated on device | `/menus [data-menu-card]` |
| compras-01 | help.orders_requested | MANUAL — originalmente bajo demanda | `/ordenes-compra [data-tour="ordenes-header"]` |
| compras-02 | purchase.first_order_pending | AUTOMÁTICO CANDIDATO — Loaded own purchase history and available real ingredients | `/ordenes-compra [data-tour="ordenes-new"]` |
| compras-03 | purchase.tax_review_pending | MANUAL — No inferir intención fiscal ni de recepción/exportación; falta evento confirmado de uso en el ámbito. | texto exacto |
| compras-04 | purchase.pending_order | AUTOMÁTICO CANDIDATO — Loaded pending, non-cancelled order; no receipt dialog | `/ordenes-compra [data-order-row]` |
| compras-05 | purchase.receipt_review_unused | AUTOMÁTICO CANDIDATO — Loaded pending order with exact own ingredient links and positive quantities; atomic receiving permitted, no reviewed receipt on device | `/ordenes-compra [data-order-row]` |
| compras-06 | help.purchase_return_requested | MANUAL — originalmente bajo demanda | `/ordenes-compra [data-order-row]` |
| compras-07 | purchase.order_saved_not_shared | MANUAL — No inferir intención fiscal ni de recepción/exportación; falta evento confirmado de uso en el ámbito. | `/ordenes-compra [data-order-row]` |
| compras-08 | purchase.scanner_eligible | AUTOMÁTICO CANDIDATO — Verified provider list, confirmed eligible barcode presentation and atomic receipt access; no completed package receipt on device | `/ordenes-compra [data-testid="receipt-review-open"]` |
| compras-09 | purchase.multipage_intent | MANUAL — No inferir intención fiscal ni de recepción/exportación; falta evento confirmado de uso en el ámbito. | `/ordenes-compra [data-testid="receipt-review-open"]` |
| ventas-01 | help.sales_requested | MANUAL — originalmente bajo demanda | `/ventas [data-tour="ventas-header"]` |
| ventas-02 | sales.first_registration_pending | AUTOMÁTICO CANDIDATO — Loaded sales registration, no sales, real recipe with explicit sellable price | `/ventas [data-tour="ventas-register-button"]` |
| ventas-03 | pos.table_setup_eligible | MANUAL — No interrumpir una venta, factura ni un cierre; falta evidencia específica de uso/permiso. | `/ventas [data-tour="ventas-register-card"]` |
| ventas-04 | sales.cashup_pending | AUTOMÁTICO CANDIDATO — Actual sales with a valid period end before today and no cash-up, permitted | `/ventas [data-tour="ventas-cashup"]` |
| ventas-05 | invoice.first_sale_eligible | MANUAL — una factura independiente puede registrar otra venta; no aconsejarla desde una venta previa sin vinculación exacta que impida duplicarla. | texto exacto |
| ventas-06 | sales.product_without_recipe_intent | MANUAL — No interrumpir una venta, factura ni un cierre; falta evidencia específica de uso/permiso. | `/ventas #ventas-tab-productos` |
| ventas-07 | help.invoice_tax_requested | MANUAL — originalmente bajo demanda | texto exacto |
| ventas-08 | sales.explicit_channels_exist | AUTOMÁTICO CANDIDATO — Loaded genuine positive sales in at least two recorded ticket channels with history access | `/ventas [data-tour="ventas-tables-card"]` |
| ventas-09 | sales.history_ready | AUTOMÁTICO CANDIDATO — Loaded positive historical sales period before current day, date filter not used on device | `/ventas [data-tour="ventas-history-range"]` |
| ventas-10 | sales.accounting_export_eligible | AUTOMÁTICO CANDIDATO — Loaded prior period and actual administrative PDF access; no completed history export on device | `/ventas [data-tour="ventas-history-export"]` |
| ventas-11 | sales.scanner_eligible | MANUAL — No interrumpir una venta, factura ni un cierre; falta evidencia específica de uso/permiso. | texto exacto |
| salon-01 | help.pos_requested | MANUAL — originalmente bajo demanda | `/salon [data-tour="salon-header"]` |
| salon-02 | pos.no_business_selected | MANUAL — no hay evidencia de este evento específico, ni debe interrumpir servicio, caja, cocina o pedidos; los consejos POS automáticos solo se reservan fuera del salón después de venta previa reconocida y consulta de cero órdenes pendientes. | `/salon [data-tour="salon-header"]` |
| salon-03 | pos.layout_empty | MANUAL — no hay evidencia de este evento específico, ni debe interrumpir servicio, caja, cocina o pedidos; los consejos POS automáticos solo se reservan fuera del salón después de venta previa reconocida y consulta de cero órdenes pendientes. | `/salon [data-tour="salon-settings"]` |
| salon-04 | pos.base_layout_saved | MANUAL — no hay evidencia de este evento específico, ni debe interrumpir servicio, caja, cocina o pedidos; los consejos POS automáticos solo se reservan fuera del salón después de venta previa reconocida y consulta de cero órdenes pendientes. | `/salon [data-tour="salon-floor-base"]` |
| salon-05 | pos.first_ticket_closed | AUTOMÁTICO CANDIDATO — One genuine previous-day paid POS ticket, fresh owner-scoped zero outstanding order count, no tip in POS | `/salon [data-tour="salon-map"]` |
| salon-06 | pos.kitchen_not_used | AUTOMÁTICO CANDIDATO — One genuine previous-day POS sale and professional kitchen access, no observed kitchen action on device, fresh idle count | `/salon [data-tour="salon-kitchen-tab"]` |
| salon-07 | booking.future_order_intent | MANUAL — no hay evidencia de este evento específico, ni debe interrumpir servicio, caja, cocina o pedidos; los consejos POS automáticos solo se reservan fuera del salón después de venta previa reconocida y consulta de cero órdenes pendientes. | `/salon [data-tour="salon-bookings"]` |
| salon-08 | booking.quote_intent | MANUAL — no hay evidencia de este evento específico, ni debe interrumpir servicio, caja, cocina o pedidos; los consejos POS automáticos solo se reservan fuera del salón después de venta previa reconocida y consulta de cero órdenes pendientes. | `/salon [data-tour="salon-bookings"]` |
| salon-09 | pos.extras_eligible | MANUAL — no hay evidencia de este evento específico, ni debe interrumpir servicio, caja, cocina o pedidos; los consejos POS automáticos solo se reservan fuera del salón después de venta previa reconocida y consulta de cero órdenes pendientes. | `/salon [data-tour="salon-extras"]` |
| salon-10 | help.pos_correction_requested | MANUAL — originalmente bajo demanda | texto exacto |
| salon-11 | help.pos_payment_requested | MANUAL — originalmente bajo demanda | texto exacto |
| salon-12 | pos.receipt_available | AUTOMÁTICO CANDIDATO — One genuine previous-day paid POS ticket, receipt permission, fresh owner idle check | texto exacto |
| salon-13 | pos.team_eligible | MANUAL — no hay evidencia de este evento específico, ni debe interrumpir servicio, caja, cocina o pedidos; los consejos POS automáticos solo se reservan fuera del salón después de venta previa reconocida y consulta de cero órdenes pendientes. | `/salon [data-tour="salon-map"]` |
| salon-14 | staff.schedule_available | MANUAL — no hay evidencia de este evento específico, ni debe interrumpir servicio, caja, cocina o pedidos; los consejos POS automáticos solo se reservan fuera del salón después de venta previa reconocida y consulta de cero órdenes pendientes. | `/salon [data-tour="salon-schedule"]` |
| salon-15 | pos.live_service_discovery | AUTOMÁTICO CANDIDATO — Genuine previous-day POS sale, live-service feature permission, fresh idle count; no service card generated on device | `/salon [data-tour="salon-service-card"]` |
| salon-16 | pos.scan_eligible | MANUAL — no hay evidencia de este evento específico, ni debe interrumpir servicio, caja, cocina o pedidos; los consejos POS automáticos solo se reservan fuera del salón después de venta previa reconocida y consulta de cero órdenes pendientes. | texto exacto |
| reportes-01 | help.reports_requested | MANUAL — originalmente bajo demanda | `/estadisticas [data-tour="stats-header"]` |
| reportes-02 | reports.overview_ready | AUTOMÁTICO CANDIDATO — Loaded genuine recipes and sales | `/estadisticas [data-tour="stats-overview-cards"]` |
| reportes-03 | reports.financial_ready | AUTOMÁTICO CANDIDATO — Recorded sale linked to real recipe, positive recorded cost, finance and cost permission | `/estadisticas #stats-tab-finanzas` |
| reportes-04 | reports.dish_sales_ready | AUTOMÁTICO CANDIDATO — Genuine recorded sales linked to at least two own recipes, authorized finance and cost access | `/estadisticas #stats-tab-finanzas` |
| reportes-05 | reports.forecast_ready | AUTOMÁTICO CANDIDATO — Existing forecast engine returns at least two historical observations | `/estadisticas #stats-tab-planear` |
| reportes-06 | reports.month_budget_intent | MANUAL — Requiere datos suficientes del período y prueba de intención/permisos específicos; no sugerir información incompleta. | `/estadisticas [data-testid="budget-edit"]` |
| reportes-07 | reports.staff_data_ready | MANUAL — Requiere datos suficientes del período y prueba de intención/permisos específicos; no sugerir información incompleta. | `/estadisticas [data-tour="stats-personal"]` |
| reportes-08 | reports.suppliers_ready | AUTOMÁTICO CANDIDATO — Multiple own ingredients with explicit supplier and price, cost permission | `/estadisticas #stats-tab-proveedores` |
| reportes-09 | reports.waste_ready | AUTOMÁTICO CANDIDATO — Own ingredient with configured waste and positive purchase price, cost permission | `/estadisticas #stats-tab-merma` |
| reportes-10 | reports.export_ready | AUTOMÁTICO CANDIDATO — Real sale and recipe evidence, reports authorized, no successful report PDF on device | `/estadisticas [data-tour="stats-export"]` |
| pdfs-01 | help.pdf_requested | MANUAL — originalmente bajo demanda | texto exacto |
| pdfs-02 | pdf.first_export_completed | AUTOMÁTICO CANDIDATO — Successful menu PDF generation in current scope, permitted documents available | texto exacto |
| equipo-01 | help.team_requested | MANUAL — originalmente bajo demanda | `/equipo [data-tour="equipo-header"]` |
| equipo-02 | team.owner_first_setup | AUTOMÁTICO CANDIDATO — Successful team load, no members, available seat, three own recipes, aggregate active time and no invitation intent on device | `/equipo [data-tour="equipo-invite"]` |
| equipo-03 | team.permissions_ready | MANUAL — No inferir necesidad de invitar ni inspeccionar actividad privada: se mantiene bajo demanda hasta validar cupo, permisos y evento. | `/equipo [data-tour="equipo-invite"]` |
| equipo-04 | team.activity_ready | AUTOMÁTICO CANDIDATO — Successful own team load with actual activity records, owner permission | `/equipo [data-tour="equipo-members"]` |
| planes-01 | help.plan_requested | MANUAL — originalmente bajo demanda | `/mi-plan [data-tour="miplan-grid"]` |
| planes-02 | help.billing_interval_requested | MANUAL — originalmente bajo demanda | `/mi-plan [data-tour="miplan-grid"]` |
| planes-03 | help.trial_requested | MANUAL — originalmente bajo demanda | texto exacto |
| planes-04 | help.refund_guarantee_requested | MANUAL — originalmente bajo demanda | texto exacto |
| planes-05 | help.subscription_changes_requested | MANUAL — originalmente bajo demanda | `/mi-plan [data-tour="miplan-manage"]` |
| invita-01 | referral.eligible_after_value | AUTOMÁTICO CANDIDATO — Existing referral rule, actual recipe and server-confirmed active time | texto exacto |
| invita-02 | help.referral_copy_requested | MANUAL — originalmente bajo demanda | `/invita [data-tour="invita-link"]` |
| invita-03 | help.referral_rewards_requested | MANUAL — originalmente bajo demanda | `/invita [data-tour="invita-rules"]` |
| invita-04 | help.referral_invited_requested | MANUAL — originalmente bajo demanda | `/invita [data-tour="invita-rules"]` |
| config-01 | help.settings_requested | MANUAL — originalmente bajo demanda | texto exacto |
| config-02 | help.settings_tabs_requested | MANUAL — originalmente bajo demanda | texto exacto |
| config-03 | help.language_currency_requested | MANUAL — originalmente bajo demanda | texto exacto |
| config-04 | help.email_preferences_requested | MANUAL — originalmente bajo demanda | texto exacto |
| config-05 | help.personal_data_requested | MANUAL — originalmente bajo demanda | texto exacto |
| invitado-01 | help.member_requested | MANUAL — originalmente bajo demanda | texto exacto |
| invitado-02 | help.member_login_requested | MANUAL — originalmente bajo demanda | texto exacto |
| invitado-03 | member.first_authorized_session | MANUAL — No inferir primera sesión de un invitado previamente creado sin marca durable de aceptación. | texto exacto |
| invitado-04 | help.member_templates_requested | MANUAL — originalmente bajo demanda | texto exacto |
| invitado-05 | help.member_costs_requested | MANUAL — originalmente bajo demanda | texto exacto |
| invitado-06 | help.member_issue_requested | MANUAL — originalmente bajo demanda | texto exacto |
| invitado-07 | help.member_scope_requested | MANUAL — originalmente bajo demanda | texto exacto |
| formulas-01 | help.formulas_requested | MANUAL — originalmente bajo demanda | texto exacto |
| problemas-01 | help.faq_requested | MANUAL — originalmente bajo demanda | texto exacto |
| problemas-02 | help.support_requested | MANUAL — originalmente bajo demanda | texto exacto |
| extra-01 | ingredient.price_import_intent | MANUAL — Requiere una revisión explícita o intención confirmada; no inferir alérgenos, contenido, sustitución o códigos no asociados. | `/ingredientes [data-tour="ing-import"]` |
| extra-02 | help.scanner_permission_requested | MANUAL — originalmente bajo demanda | `/ingredientes [data-testid="scanner-open-catalog"]` |
| extra-03 | ingredient.internal_code_ready | AUTOMÁTICO CANDIDATO — Internal code successfully created, label preview not used on device | `/ingredientes [data-ingredient-row]` |
| extra-04 | ingredient.catalog_codes_ready | AUTOMÁTICO CANDIDATO — Successful scoped read of multiple aliases, owner, no successful workbook export on device | `/ingredientes [data-tour="ing-more-actions"]` |
| extra-05 | inventory.package_count_ready | AUTOMÁTICO CANDIDATO — Actual metric count history, saved package content, no presentation count recorded | `/inventario [data-tour="inv-register"]` |
| extra-06 | help.pos_offline_requested | MANUAL — originalmente bajo demanda | texto exacto |
| extra-07 | pdf.branding_available | AUTOMÁTICO CANDIDATO — Successful menu PDF generation, current scope owner with verified branding entitlement | texto exacto |
| extra-08 | reports.custom_export_eligible | AUTOMÁTICO CANDIDATO — Successful full report PDF for a validated period, no generated custom report on device | `/estadisticas [data-tour="stats-export"]` |
| extra-09 | team.pdf_activity_ready | AUTOMÁTICO CANDIDATO — Owner-only verified team activity endpoint returned an actual PDF export record from a member | `/dashboard [data-testid="team-activity-feed"]` |
| extra-10 | help.theme_requested | MANUAL — originalmente bajo demanda | texto exacto |
| extra-11 | admin.help.center_requested | MANUAL — originalmente bajo demanda | texto exacto |
| extra-12 | admin.help.health_requested | MANUAL — originalmente bajo demanda | texto exacto |
| extra-13 | admin.help.accounts_requested | MANUAL — originalmente bajo demanda | texto exacto |
| extra-14 | admin.help.support_requested | MANUAL — originalmente bajo demanda | texto exacto |
| extra-15 | admin.help.announcements_requested | MANUAL — originalmente bajo demanda | texto exacto |
| extra-16 | admin.help.references_requested | MANUAL — originalmente bajo demanda | texto exacto |
| extra-17 | admin.help.audit_requested | MANUAL — originalmente bajo demanda | texto exacto |
| extra-18 | admin.help.sensitive_requested | MANUAL — originalmente bajo demanda | texto exacto |
| problemas-03 | help.guidance_requested | MANUAL — originalmente bajo demanda | texto exacto |
| config-06 | help.guidance_requested | MANUAL — originalmente bajo demanda | texto exacto |
