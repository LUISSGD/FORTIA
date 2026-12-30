# Contexto del proyecto FORTIA (para continuar el trabajo)

Estado al 16/10/2026: PRs #1 a #33 de LUISSGD/FORTIA, todas mergeadas en `main`.
Léelo completo antes de cambiar algo. Si cambias una regla o agregas un módulo, actualiza este archivo en el mismo PR.

## Quién lo usa y cómo se trabaja
- Luis, coach y dueño del gimnasio FORTIA (Lima, ~45 clientes). No es técnico y habla español:
  explicarle todo paso a paso, en español latinoamericano con "tú", sin jerga.
- Flujo **siempre**: rama nueva desde `main` actualizado → commit → push → Luis abre el PR con el enlace
  `https://github.com/LUISSGD/FORTIA/compare/main...<rama>?expand=1` ("Create pull request" → "Merge pull
  request" → "Confirm merge") → Vercel publica producción (https://fortia-ten.vercel.app).
  No hay `gh` CLI. Luis suele olvidar un paso: tras su "ya hice el merge", verificar con
  `git fetch && git merge-base --is-ancestor origin/<rama> origin/main`.
- Comprobar el build sin el panel de Vercel: `curl https://api.github.com/repos/LUISSGD/FORTIA/commits/<sha>/status`
  (estado `success` = compiló y, en `main`, quedó publicado).
- Antes de publicar: `npx tsc --noEmit` (ignorar los errores previos de `nutrition/[id]/consulta`,
  `NutritionEditForm`, `nutrition/new`). El build local choca con el dev server que bloquea `.next`.
- **Nunca** pegar contraseñas ni secretos en el chat ni en el repo (van en `.env.local` y en Vercel).
  No iniciar sesión con contraseñas reales en la app publicada.
- Los archivos usan CRLF: en scripts de reemplazo normalizar `\r\n`.
- **Dos sesiones de Claude a la vez:** cada una en su propia rama y, de preferencia, en su propia copia
  del repo. Si comparten la misma carpeta (OneDrive), cambiar de rama en una cambia los archivos de la
  otra: coordinar y no trabajar en paralelo sobre la misma carpeta.

## Stack
- Next.js 16 (App Router, `proxy.ts` en lugar de middleware, tipos globales `PageProps<"/ruta">`).
  Leer `node_modules/next/dist/docs/` antes de usar APIs de Next (ver AGENTS.md).
- React 19, Tailwind 4, shadcn/base-ui, recharts, sonner 2, exceljs (también en el navegador), date-fns.
- Prisma 7.8 con `@prisma/adapter-pg`, cliente en `src/generated/prisma` (`npx prisma generate`). PostgreSQL en Supabase.
- NextAuth v5. Roles: `ADMIN` (Luis, todo), `USER` (staff), `CLIENT` (app del cliente), `NUTRITIONIST`,
  `TRAINER` (panel `/trainer`; `coach@fortia.pe`). Rutas permitidas por rol en `src/lib/auth.config.ts`
  (`TRAINER_ALLOWED_PREFIXES`). Guards en `src/lib/coaching/auth.ts` (`requireCoach`, `requireTrainer`,
  `requireCoachOrTrainer`, `requireTrainerPage`, `requireClient`).
- Scripts contra producción: `npx tsx --env-file=.env.local scripts/<script>.ts` (con modo reporte y `--apply`).

## Fechas (regla única, `src/lib/calendar.ts`)
- Las fechas de calendario se guardan al **mediodía UTC** y se leen con `calendarYmd()`.
  `CALENDAR_FIELDS` (scheduledDate, currentPackStart, membershipStart/End, birthDate, periodStart/End,
  prevMembershipStart/End, trialDate) se normaliza solo al escribir (extensión de Prisma en `src/lib/prisma.ts`).
- La fecha de una clase EP es siempre su `scheduledDate`. En el navegador no usar `toISOString()` para "hoy"
  (después de las 7 p. m. da el día siguiente): usar `calendarYmd(new Date())`.
- Los registros diarios del coaching guardan `"YYYY-MM-DD"` (`src/lib/coaching/dates.ts`).

## Base de datos y migraciones
- Corren **en el build de Vercel** (`scripts/migrate-production.mjs`, solo producción): `prisma migrate deploy`;
  si falla, aplica solo cambios aditivos. **Las migraciones deben ser aditivas** (escribir el SQL a mano o con
  `prisma migrate diff --from-schema <viejo> --to-schema prisma/schema.prisma --script` y quitar la línea
  "Loaded Prisma config"). Hay drift previo en producción: no arrastrarlo.
- Previews de Vercel usan la base demo (`PREVIEW_DATABASE_URL`): ahí no existen tablas nuevas hasta migrar.

## Módulos y reglas clave
- **Coaching** es la vista principal de los clientes: panel `src/app/(dashboard)/coaching/**`,
  app del cliente `src/app/(client)/app/**` (PWA), panel del entrenador `src/app/trainer/**`,
  APIs `src/app/api/{coaching,app,trainer}/**`, lógica `src/lib/coaching/*`.
- **Clientes ↔ Coaching** (`lifecycle.ts`): cliente inactivo = perfil STANDBY y viceversa (`setCoachingStatus`).
  Eliminar clientes (solo ADMIN): Coaching → Clientes → seleccionar → Eliminar, escribiendo ELIMINAR (`/api/coaching/clients/delete`). Borra todo salvo los ingresos de Finanzas, que quedan sin cliente.
- **Coaching → Clientes** (`/coaching/clients`) abre en **Lista** (`ClientsDirectory.tsx`): la misma pantalla "👥 Clientes" de Fortia Chats (pedido de Luis, 22/12/2026), con totales,
  grupos (Activos, Sin WhatsApp, Stand-by, Todos), entrenador, búsqueda y registro del WhatsApp (`/api/coaching/clients/phone`). Los datos y el guardado son los mismos de
  `/api/integrations/clients` (`getClientsDirectory()` y `saveClientPhone()` en `src/lib/clients-directory.ts`). La tabla de seguimiento (filtros por columna, Excel, stand-by, eliminar, dar acceso) sigue en `?vista=tabla`.
- **Pagos ↔ Finanzas ↔ Membresía** (`src/lib/finance-sync.ts`). `Payment.paidAt` = fecha del pago
  (define el mes en Finanzas; editable) = `Income.date`. Período del pago: membresía cubre del…al;
  clases EP y nutrición, un solo día.
- **Entrenamiento personal (EP)**: `ClientTrainingPlan` + `TrainingSession`.
  - La membresía vence el día de la **última clase** del paquete activo: `syncMembershipWithTraining()`
    (`personal-training.ts`) se llama al crear/renovar paquete, cambiar horario, mover clases o reprogramar;
    un paquete nuevo reactiva al cliente en stand-by.
  - Hora de cada clase: `TrainingSession.startTime` propia o la del horario semanal; si el día no está en el
    horario, la hora estándar del plan (`src/lib/session-time.ts`).
  - **Reprogramó** (admin, ficha del entrenador, Hoy y agenda del entrenador): mueve la clase a otra fecha/hora,
    sigue pendiente y anota en `notes` "🔁 Reprogramó: era vie 16/10 08:30" (`reprogramNotes`/`reprogramFrom`).
  - **Regla de Luis: una falta ("no asistió") descuenta la clase igual que una asistencia.** `ptCounts()` (`personal-training.ts`):
    total = contratadas + clases de reposición agregadas (`isRescheduled`); usadas = asistió + no asistió. `sessionsCompleted` guarda
    las usadas y lo recalcula `recountPlan()` al marcar, deshacer o agregar clases (también pasa el paquete a COMPLETED o lo reactiva).
    Las comisiones siguen contando solo las clases dadas.
  - Paquete completado (todas las clases marcadas): sigue visible. Agendas y Hoy usan `VISIBLE_SESSIONS`
    (vigentes + clases marcadas de paquetes completados); fichas admin y entrenador muestran el último completado
    si no hay uno vigente (admin: con Renovar) y los anteriores con sus clases.
  - **Clases del mes por entrenador** (comisiones): `/trainer/clases` y `/coaching/agenda/clases` (`getTrainerMonth`,
    `src/lib/coaching/trainer-month.ts`): dadas, no asistió, sin marcar, por dar y pruebas. Al marcar asistencia se guarda
    `TrainingSession.trainer` (`planTrainer()`), así reasignar al cliente no mueve las clases ya dadas.
  - **Panel de clases personalizadas** (`/training-plans`, "Entrena. Personal"; `getPtPanel()` en `src/lib/coaching/pt-panel.ts`): un paquete
    por alumno (el vigente o el último terminado hace ≤45 días), quedan = total − clases marcadas, filtro por entrenador
    (`?entrenador=`). Estados (`ptState()`): terminó sin renovar, por renovar (≤2 clases o última clase en ≤7 días), revisar (su última
    clase agendada ya pasó y le quedan más), renovó (≤14 días), al día. El admin ve monto de renovación y lo hecho en Cobranza; el staff no.
  - Entrenador asignado: `Client.trainer` ∈ `TRAINERS` (Julio, Piero, Prissila) con colores en `src/lib/trainers.ts`;
    se ve en las agendas y en Hoy.
- **Parejas**: la 2ª persona tiene su propia ficha con `Client.partnerOfId` → ficha principal, que conserva
  membresía, plan EP y pagos compartidos (`sharedOwnerId()`); no se duplica en la lista de Clientes.
  Separar parejas nuevas: `scripts/split-couples.ts`.
- **Entrenador (TRAINER)**: Hoy (`/trainer/hoy`), agenda, clientes (rutinas, check-ins, chat), rutinas y ejercicios.
  **Solo consulta** lo que hacen los clientes: no registra entrenamientos por ellos (decisión de Luis).
- **Clases de prueba**: `TrialClass` (interesado, día, hora, entrenador, estado). Admin y entrenador las agendan
  (`/api/trainer/trials`); solo el admin las convierte en cliente (`/api/coaching/trials/[id]/convert`).
  **¿Se inscribió?** (`TrialClass.enrolled` sí / no / null = todavía no se sabe, y `lostReason`): se marca en el detalle de la clase después de "Asistió".
  "Sí" enlaza la ficha si ya existe (`matchTrialClient()`), "No" pide el motivo y pasa al interesado a Perdido. De ahí sale la conversión en Objetivos de ventas.
  **Captación** (`src/lib/coaching/trial-capture.ts`, sección `#captacion` de `/ventas`): plazo de 3 días de calendario (`CAPTURE_DAYS`) desde la clase hasta el **primer pago** del plan; en plazo / en total, días promedio, por mes, por entrenador y a quién falta cerrar. El aviso del plazo sale también en Interesados (`leadAlert()`).
  También se puede desde Fortia Chats (`PATCH /api/integrations/agenda/trials/[id]` con `enrolled` y `lostReason`).
- **Interesados** (`/coaching/interesados`, solo ADMIN): embudo `Lead` Nuevo → Contactado → Clase de prueba → Alumno/Perdido.
  Reglas puras en `src/lib/coaching/lead-rules.ts`; `syncLeadFromTrial()` (`leads.ts`) enlaza y mueve de etapa desde las clases
  de prueba (agendarla desde la agenda crea el interesado). Formulario web: `POST /api/public/leads`, única ruta abierta que
  escribe (origen en `LEADS_ORIGINS`, consentimiento, campo trampa, 5 envíos por hora por conexión). La web todavía **no** lo
  usa: falta completar su Política de privacidad. Avisos de ventas con `notifyAdmin()` (no llegan a los entrenadores).
- **Duración del programa** (`src/lib/coaching/program-dates.ts`): la define el coach (4, 6, 8 semanas…),
  **no depende del pago**. `Program.startDate` + `Program.programEnd` (fecha de calendario; vacío = inicio +
  semanas × 7 − 1). Se edita en el editor de la rutina del cliente; se ve en los Resúmenes, en la lista de
  clientes del entrenador, en las alertas (≤7 días / terminado) y en Vencimientos → pestaña Programas.
  **Vencimientos → Programas** muestra solo clientes con **membresía vigente** (`membership.daysLeft >= 0`) y agrupa "Sin rutina vigente" (terminó o sin programa) / 7 días / 8 a 30 / más de 30, con la fecha de la membresía en cada fila. Las dos pestañas filtran por entrenador (`?entrenador=Julio|Piero|Sin entrenador`, o `-Piero` = ocultar los de Piero; `ClientOverview.trainer`).
- **Planes de nutrición** (`NutritionPlan`: tipo MENSUAL/TRIMESTRAL/SEMESTRAL, `nutritionStart`, `nutritionEnd`; fechas de calendario en `CALENDAR_FIELDS`):
  se registran en la ficha → Plan y membresía → "🥗 Plan de nutrición" (`/api/clients/[id]/nutrition-plan`, sin fin = inicio + duración) y se ven en
  **Vencimientos → Nutrición** (`getNutritionPlans()`: el último de cada cliente, vigente o vencido hace ≤60 días, con filtro por entrenador).
- **Reproductor de entrenamiento** (`WorkoutPlayer.tsx`): bloques y superseries a partir de las notas
  (`exercise-format.ts`), series por tiempo, sugerencia de peso (doble progresión), casillas vacías con lo
  sugerido en gris, ejercicio completo = todas sus series marcadas.
- **Flujo de obligaciones** (`/finances/obligaciones`, reemplaza a "Acumulados"): cuadro anual concepto × mes sobre
  `MonthlyExpense` (una celda = un registro; `category` agrupa con subtotal, p. ej. SUNAT; `sortOrder` = orden;
  USD con `exchangeRate`, totales en soles). Importa el Excel de Luis (fila de meses, "Total X" = grupo,
  `C6*3.45` en la fórmula del total = fila en dólares). API `/api/finances/obligations` (acciones).
- **Plan del mes** (`/finances/plan`): `CashPlan` (caja S/ y US$ + T.C. por mes), `CashPlanItem` (obligación
  `MonthlyExpense` con prioridad y fecha límite `payBy`) y `CashPlanSale` (ventas extra proyectadas). Cálculo puro en
  `src/lib/finance/cash-plan.ts` (3 escenarios: caja / + renovaciones / + ventas; línea de tiempo; US$ primero del saldo
  en dólares). Renovaciones: `getRenewalProjection()` en `src/lib/finance/renewals.ts` (compartida con Proyección).
  `getRenewalProjection()` también devuelve los **saldos por cobrar** (pagos parciales que vencen en el mes; en el mes
  actual, también los vencidos): se suman al Proyectado y entran como ingreso en el Plan del mes.
- **Renovaciones** (`/finances/renovaciones`; reemplaza a Proyección, que redirige aquí; módulo de staff `projection`): cada plan pagado es un
  **ciclo** (membresía = pago con su período; personalizado = paquete del inicio a su última clase agendada; sin saldos ni pagos de paquetes ya contados).
  Renovar = la siguiente compra del mismo cliente; demora = días entre el fin del plan y ese pago. `getRenewalCycles()` (`src/lib/finance/renewal-cycles.ts`)
  y reglas puras en `renewal-rules.ts`: estados `renewalStatus()` (renovó antes / a tiempo ≤3 días / tarde; por vencer; vencido sin pagar ≤30 días;
  no renovó = >30 días, stand-by o marcado "no renueva" con `RenewalProjectionSkip`) e indicadores `renewalSummary()` (tasa = renovaron ÷ resueltos,
  mediana de días, días sin plan, tramos de demora, sube/baja de plan). Montos en su moneda; totales en soles con `monthRate()`. Filtros: mes de
  vencimiento, tipo, entrenador, estado y búsqueda; tabla mes a mes. Avisa fechas dudosas (pago en el futuro, renovó >2 meses antes).
  `getRenewalProjection()` sigue existiendo para el Plan del mes.
- **Renovaciones del mes** (pestaña principal de `/finances/renovaciones`, `RenewalsMonth.tsx`; el historial quedó en `?ver=analisis`): cada plan que vence va en un grupo
  (`monthGroup()`): falta su respuesta, renueva después (fecha), no renueva (motivo, `NO_RENEW_REASONS`) o ya renovó. **Solo un pago registrado cuenta como renovado.**
  Proyección en `monthRenewals()`: renovó = completo; renueva después = 80 % (`PROMISE_RATE`, supuesto) en el mes prometido; sin respuesta = `renewalOdds()`, medida
  según los días vencido; no renueva = 0. Ventas (`OpenPlan.first`) y el Plan del mes usan las mismas probabilidades. Se guarda con `POST /api/finances/renewals` en los
  mismos registros de Cobranza (`FollowUp` PROMISED/SENT/DISMISSED y `RenewalProjectionSkip.reason`), enlazados por `RenewalCycle.track`. Una promesa vigente
  mantiene abierto el plan aunque pasen 30 días o esté en stand-by. En la última membresía manda `Client.membershipEnd` si es posterior (extensiones).
- **Avance del mes** (`RenewalProgress.tsx`, arriba en Renovaciones; cálculo puro `renewalProgress()`): renovados ÷ todos los que vencen en el mes (incluye los que faltan; no es la tasa de
  `renewalSummary()`, que solo cuenta los resueltos), contra la meta, cierre probable, meses anteriores con lo que llevaban al mismo día y por entrenador. Compara desde `FIRST_FULL_MONTH`.
- **Hablar antes de que venzan** (bloque de Hoy, `RenewalTalks.tsx`; reglas en `renewalTalks()`, datos en `getRenewalTalks()`): a mitad del plan (planes de 20 días o más) se pregunta
  cómo le va: contento, o algo por corregir con nota, que sigue saliendo hasta marcarlo resuelto. Con 10 días o menos, si continúa: sí (fecha), lo está pensando (vuelve a
  los 3 días, igual que si ya se le escribió) o no (motivo). Se guarda en `FollowUp` con `step` MID (GOOD/ISSUE, `note`) y TEN (TALKED), que Cobranza y el bot no toman en cuenta.
  Mensajes `RENEWAL_MID` y `RENEWAL_TEN`, editables en Cobranza. También cuenta en la notificación de la mañana.
- **KPIs** (`/finances/kpis`, solo ADMIN; `buildKpis()` puro en `src/lib/finance/kpis.ts` sobre `getSalesBoard()`): 12 indicadores (dinero, captación, retención, alumnos) con meta, estado y evolución mensual; cada tarjeta lleva a su detalle. Lo acumulado del mes se compara con la fecha (`pace()`), lo demás con la meta (`level()`).
- **Panel del negocio** (`/finances/panel`, solo ADMIN: muestra el detalle de las obligaciones; `getBusinessPanel()` en `src/lib/finance/business-panel.ts`): lo revisa el directorio para decidir, así que cada bloque responde una
  pregunta y no debe haber dos respuestas distintas a lo mismo. **Tono profesional** (pedido de Luis): términos financieros precisos en tercera persona, cada escenario con sus supuestos en
  cifras y cada proyección con su cálculo; nada de frases como "lo de siempre". Primero `BoardSummary.tsx` (situación, 4 indicadores con nivel y decisiones calculadas), luego **Cómo va el mes** (`MonthStatus.tsx`, este mes y el siguiente): pagos del mes contra lo que entró; cuadro azul con lo atrasado = pendiente en Obligaciones − caja;  renovaciones que
  debían entrar = ya renovaron + faltan + pagan otro mes + no renuevan (`monthRenewals()`), saldos y lo que falta vender aunque se cobre todo. El resto usa los mismos
  cálculos de Objetivos de ventas (`projectTargets()`) y Renovaciones. **Venta nueva requerida (sin contar renovaciones)** separa las dos metas del mes: Meta 1, cobrar en renovaciones, y Meta 2, vender en altas, según la tasa de renovación y los meses para pagar la deuda; escenarios según la renovación y **según las altas** (10, 16 y 20 por mes, `JOINS`: deuda y mes en que se salda, `projectPayoff()`, 3 años; tras los meses cargados repite el promedio de obligaciones); **flujo de caja** por concepto (`CashFlowBlock.tsx`, cálculo puro `buildCashFlow()` en `src/lib/finance/cash-flow.ts`: mismos totales que `projectTargets()`, saldos pagados por prioridad `payRank()`; llega a diciembre; los meses sin obligaciones cargadas repiten las de tres meses antes, `estimateBills()`, también en la proyección de 7 meses, sin guardar nada; el mes en curso va aparte, en la tarjeta "Cómo cierra …" (tengo hoy, me falta cobrar, debo hoy, quedo debiendo), y la tabla empieza el mes siguiente; se puede fijar el **ingreso total al mes** en soles (`fixedIncome`, `ProjectionInput.income`): las renovaciones siguen la tasa elegida y las altas son las que falten para ese monto; en Fortia Chats los sueldos van sumados aquí y en Composición de la deuda, `hidePayroll`); simulador (renovación, alumnos nuevos, recorte de gastos),
  quién entró (primer pago de plan) y quién se fue (último plan perdido y ninguno abierto; una vez por persona, fichas repetidas se unen por nombre o, si el nombre es distinto, con `AppSetting` `same_person` = `{ficha antigua: ficha actual}`, `getSamePerson()`, que también usa Objetivos de ventas), ingresos contra pagos, qué se debe y en qué se gasta (`GROUPS`, por nombre del concepto).
- **Objetivos de ventas** (`/ventas`; módulo de staff `sales`, apagado por defecto): meta de venta nueva por mes = obligaciones × (1 + colchón) − renovaciones
  a la tasa **real** (`realRenewalRate()`: vencimientos de hace 30 a 120 días) − otros ingresos; de ahí alumnos nuevos (ticket promedio) y clases de prueba
  (conversión y asistencia). Cálculo puro en `src/lib/finance/sales-rules.ts` (`projectTargets()`, 7 meses; la deuda proyectada suma el IGV de lo que se cobre por encima de un mes promedio, `extraVat`, pagado el mes siguiente: lo cargado en Obligaciones solo cubre el nivel de `usualIncome`), datos en `sales-goals.ts` (`getSalesBoard()`).
  Tres escenarios: tasa real, meta de retención y "Si renuevan todos" (tope para comparar; el mensaje de WhatsApp al equipo usa entonces la meta).
  Desde el 20 de diciembre (`isHolidayClose()`) no se cuenta con alumnos nuevos: diciembre muestra solo el cierre (cobrar) y la pantalla abre en enero (`focusMonth()`).
  "De dónde sale la meta": renovaciones y alumnos nuevos. **Un ex alumno que vuelve cuenta como alumno nuevo** (decisión de Luis, 22/12/2026): no se separa en la meta, y si paga tras >30 días sin plan suma al avance del mes (`backPen`, `backClients`).
  Abre con la meta de retención, no con la tasa real. Dos metas de venta: mínimo (`newSales`: cubre el mes, la deuda no crece) y con lo atrasado (`+ catchUp`; `goalDebt` = deuda si se cumple).
  Metas (retención 75, conversión 40, colchón 10, meses para lo atrasado 6) en `AppSetting` `sales_goals`, solo las cambia el admin. **No muestra el detalle de
  Obligaciones** (hay sueldos), solo totales. Cliente nuevo = mes de su primer pago de plan. Prueba vendida = enlazada a un cliente o ficha creada esos días con
  el mismo nombre/celular. El **Plan del mes** también cuenta las renovaciones a la tasa real (`price` ya multiplicado, `fullPrice` completo).
  Obligaciones de ene-jun 2027 cargadas como proyección (nota "Proyectado: …"): fijas = dic 2026, variables = promedio oct-dic.
  La deuda proyectada parte de lo que falta pagar hoy menos la caja del Plan del mes (`CashPlan.bankPen/bankUsd`). **Tarifa nueva de Head Coach en pausa**
  (nunca se usó, 21/12/2026): sus 12 planes están inactivos y `PAUSED` en `training-pricing.ts` la oculta al registrar; el precio normal es "tarifa anterior".
- En Renovaciones, un paquete Elite cobrado como membresía y creado también como paquete EP cuenta **una sola vez** (se une por fecha ≤14 días).
- **Cobranza** (`/finances/cobranza`, solo ADMIN): a quién escribir hoy por renovación o saldo, con el WhatsApp ya escrito
  (lo envía Luis, salvo lo que envía el bot de WhatsApp: ver abajo). Reglas puras en `src/lib/finance/collection-rules.ts`: activo vencido = se cobra cada
  7 días; "reactivar" solo para stand-by o "no renueva" (7 a 60 días). Cada paso queda en `FollowUp` (ciclo = fecha de
  vencimiento o id del pago con saldo); mensajes editados en `MessageTemplate`. Un personalizado que prometió pagar sigue en la lista hasta que pague, aunque tenga clases sin marcar (estado `check`). **Nada queda escondido:** `getCollections()` devuelve `items` (escribir hoy), `waiting`
  (prometieron pagar más adelante, como tarjetas completas con "Cambiar fecha": se reescribe la misma promesa) y `contacted` (ya se les escribió y no
  pagan ni prometieron); la pantalla los muestra en la misma lista con un resumen de los tres arriba. Celulares: `normalizePhone()` (`src/lib/phone.ts`)
  y `whatsappUrl()` (`src/lib/utils.ts`). Precio: `renewalPrice()`, compartido con Proyección.
  **Moneda:** algunos clientes pagan en dólares (`Income.currency` = USD). `renewalPrice()` devuelve `currency` (la del último pago); Cobranza, Hoy y el
  panel EP muestran US$ y no suman soles con dólares; Proyección y el Plan del mes suman en soles con `pricePen` (US$ × tipo de cambio del
  Plan del mes, `monthRate()`, 3.45 por defecto). El bot no recibe a los que pagan en dólares (su link de Culqi cobra en soles).
  **Dos vías que no se mezclan** (pestañas Membresías / Personalizados, `?vista=personalizados`): si `renewalPrice().isTraining`
  (su último plan es un paquete EP), no entra por fecha de membresía; va por clases con `ptStep()` sobre las filas de `getPtPanel()`:
  PRE = estado renew, DUE = terminó hace <7 días, LATE = 7 a 60 días (semanal). Cliente en stand-by: solo REACTIVATE (7 a 60 días).
  Fin de un paquete terminado = su última clase agendada que ya pasó (dada, falta o cerrada sin marcar), no solo la última asistencia. `FollowUp` kind "PT", ciclo = id del paquete;
  mensajes `PT_PRE/PT_DUE/PT_LATE` con `{clases}`. Saldos: área PT si el ingreso es PERSONAL_TRAINING. El bot solo toma kind RENEWAL
  (membresías), así que nunca escribe a personalizados.
- **Hoy / Resumen de la mañana** (`/coaching/hoy`, solo ADMIN): `buildDigest()` y `sendDigest()` en `src/lib/coaching/digest.ts`.
  Sale una vez al día (`DailyDigest`) desde el cron de automatizaciones (13:00 UTC ≈ 8 a. m. en Lima) con `notifyAdmin()`: solo
  cantidades, sin nombres ni montos. "En riesgo" **no** usa las alertas rojas (casi nadie registra entrenamientos y saldrían
  todos): faltó a 2 clases EP en 14 días, o entrenaba en la app y lleva 10 días o más sin registrar.
- **Asistencia y riesgo de no renovar** (pedido de Luis, 29/12/2026). Los entrenadores marcan con un toque a quien vieron (`/trainer/asistencia`; el admin en `/coaching/asistencia?ver=marcar`; `GymVisit`, una por alumno y día, hoy o hasta 7 días atrás).
  **Solo se marca a quien vino; las faltas se deducen.** También cuentan como visita las clases EP y grupales con "asistió" y los entrenamientos de la app. Marcar aquí **no** marca la clase EP (esa descuenta del paquete).
  `/coaching/asistencia` (solo ADMIN): riesgo por alumno, visitas por semana y a quién escribir ("Ya le escribí" = `AttendanceContact`, vuelve a salir a los 7 días si no regresa). Reglas puras en `src/lib/coaching/attendance-rules.ts`:
  un día cuenta como registrado con ≥3 marcas y sin registro no hay falta; hacen falta 6 días registrados para opinar. Por vigilar = ≥6 días sin venir, la mitad de visitas que antes o <1 por semana; alto = ≥10 días, o cualquiera de esas con el plan por vencer en ≤15 días.
  Vencidos van a Cobranza y los alumnos en pausa no se evalúan. Umbrales iniciales sin validar: revisarlos con datos de renovaciones. El riesgo alto sale también en Hoy ("Alumnos en riesgo") y como contador en Inicio.
  **También en Fortia Chats** ("🙋 Asistencia", pedido de Luis, 29/12/2026), sobre los mismos registros: `GET/POST /api/integrations/attendance` (lista de un día y marcar) y
  `GET/POST /api/integrations/attendance/risk` (riesgo, "Ya le escribí" y deshacer). Allí marcan todos los usuarios; "Quién deja de venir" no lo ven los de solo consulta (`INBOX_LIMITED`).
- **Bot de WhatsApp** (servidor propio en Google Cloud, repo aparte `fortia-whatsapp`): usa las rutas `src/app/api/integrations/**`,
  abiertas en `auth.config.ts` y protegidas con la clave `INTEGRATION_API_KEY` (Vercel) = `RENEWALS_API_KEY` (bot), guard `botGuard()`
  en `src/lib/integrations/bot.ts`. `members` (¿el celular es de un alumno?), `renewals` (vencen entre hoy+from y hoy+to; marca
  `personalTraining`), `payments` (renovación pagada con Culqi: registra pago + ingreso + membresía como el registro manual,
  idempotente por "Culqi <id>"), `busy` (EP, clases de prueba, coaching presencial y clases grupales con su entrenador: el bot no
  ofrece pruebas encima) y `trials` (crea/mueve/cancela clases de prueba con `createdByName` "Bot WhatsApp" y el interesado con su origen).
  `collections`: el bot pide a quién escribir hoy por su renovación con `getCollections()` (pasos PRE, DUE, LATE y REACTIVATE; PROMISE y
  saldos siguen siendo de Luis), envía el mensaje con su link de pago Culqi (EP y sin plan: sin link) y lo registra con POST como
  `FollowUp` SENT de "Bot WhatsApp", así Cobranza no lo vuelve a proponer. `members` también devuelve `renewalPrice`/`personalTraining`
  (`renewalInfo()`, mismas reglas que `renewalPrice()`). `week-renewals?days=7`: para el comando "renovaciones" que Luis le escribe al bot (solo números en `BOT_ADMINS` del bot):
  membresías activas que vencen en los próximos días o vencieron hace ≤7 (sin las que van por clases) + personalizados por renovar o que terminaron hace ≤7 días, separados en `elite` (plan Elite Athlete) y `membresia`; incluye a quienes no tienen celular.
  `programs?days=30`: rutinas (programas) sin rutina vigente o que terminan en ≤`days` días, mismas reglas que Vencimientos → Programas (membresía vigente, sin stand-by), con `updatedAt` = último cambio de una rutina de cliente; lo muestra Fortia Chats en "📋 Programas por vencer".
  `nutrition`: los planes de nutrición de `getNutritionPlans()` (mismos que Vencimientos → Nutrición) con el celular de cada cliente; Fortia Chats los muestra en la pestaña "🥗 Nutrición" de "📋 Programas por vencer". POST registra un plan (`{ clientId, type, start?, end?, by }`) o cambia tipo y fechas de uno (`{ planId, … }`), con la nota "Registrado por / Fechas cambiadas por <nombre> (Fortia Chats)".
  `clients`: todos los clientes con datos básicos (celular, DNI, cumpleaños, entrenador, estado, plan y fin de membresía —en parejas la de la ficha principal—, rutina vigente, pareja), sin montos, para "👥 Clientes" de Fortia Chats; POST `{ clientId, phone, by }` guarda el celular con `normalizePhone()` (409 si ya está en otra ficha, salvo `force: true`).
  `agenda?from=&to=`: agenda coaching para Fortia Chats ("🗓️ Agenda" y "📅 Clases de prueba"): clases EP (`VISIBLE_SESSIONS`, hora con `sessionTime()`, número/total, asistencia, de qué fecha se reprogramó, clientes con celular) y clases de prueba. `agenda/sessions/[id]` PATCH marca asistió/no asistió/deshacer o reprograma con `updateTrainingSession()` (`src/lib/coaching/session-update.ts`, la misma función del panel del entrenador). `agenda/trials` POST agenda una prueba (`createdByName` "<nombre> (Fortia Chats)", crea el interesado) y `agenda/trials/[id]` PATCH la marca (asistió, no vino, cancelada) o la mueve, como en la app.
  `cobranza`: la Cobranza de hoy para Fortia Chats (pantalla "💰 Cobranza", solo para los nombres en `INBOX_ADMINS` del bot, por defecto Luis): GET = `items`/`waiting`/`contacted` de `getCollections()` con `message`; POST registra "Ya le escribí", "Prometió pagar" (`record`) y "No renueva" (`noRenew`) con `createdByName` "<nombre> (Fortia Chats)". Registrar pagos sigue siendo solo en la app.
  **Panel del negocio en Fortia Chats** (`/embed/panel?t=`): la misma pantalla `BusinessPanel` (con `embedded`, sin enlaces) en un iframe, sin sesión de la app. Entra con un enlace de ≤5 min firmado por el bot (HMAC con `INTEGRATION_API_KEY`, `validEmbedToken()` en `src/lib/integrations/embed.ts`); el bot solo se lo da a los usuarios de `INBOX_PANEL` (Luis, Piero y André, decisión de Luis, 22/12/2026). `next.config.ts` solo permite mostrarla dentro de Fortia Chats.
  **Avisos del bot** (`/finances/cobranza/bot`, botón "🤖 Avisos del bot" en Cobranza, solo ADMIN): la app pide al bot
  `GET <BOT_URL>/integrations/renewals-preview` (header `x-api-key` = `INTEGRATION_API_KEY`; `BOT_URL` opcional, por defecto el
  servidor sslip.io) y muestra a quién le escribiría en su próxima corrida, con el texto exacto, y a quién no y por qué. Solo consulta:
  no envía nada. Helper `fetchBotPreview()` en `src/lib/integrations/bot-preview.ts`. Debajo, la **revisión por persona** (`botAudit()` en `src/lib/integrations/bot-audit.ts`, mismas reglas que `getCollections()`): cada alumno que venció hace ≤60 días o vence en ≤5 con "hoy", "más adelante (fecha)" o "nunca" y el motivo (sin celular, personalizado, Elite, stand-by, ya se le escribió, no renueva, sin plan). El bot solo escribe a quien tiene celular válido en su ficha. En el bot, Elite Athlete no recibe avisos (`RENEWALS_SKIP_PLANS`).
- **Chat**: canales COACHING y NUTRITION con autor (`CoachMessage.authorName`).
- **Mensualidades de coaching: quitadas** (27/11/2026). Generaban cobros de S/ 600 inventados y los alumnos los veían en su app.
  Los cobros del gimnasio van solo por Pagos/Cobranza. `/coaching/payments` redirige a Cobranza; la tabla `CoachingPayment` queda vacía y sin uso.
- **Inicio en el celular** (`/inicio`, `/trainer/inicio`; catálogo y reglas en `src/lib/hub.ts`, pantalla `components/hub/ModuleHub.tsx`): todos los módulos como tarjetas grandes de dos columnas (emoji, título, descripción y contador), agrupadas por lo que se quiere hacer: **Cada día** (Hoy, Agenda, Cobranza de hoy, Interesados), **Alumnos**, **Dinero**, **Biblioteca** y **Equipo y ajustes** (las dos últimas empiezan plegadas; cada persona recuerda lo suyo en su celular). Los contadores (clases de hoy, a quién cobrar, por vencer, interesados nuevos) los da `GET /api/hub/badges`, que solo calcula los de las tarjetas que la persona tiene y omite el que falle. En el celular, `/` manda al Inicio al administrador y al staff (`isMobileAgent`, por el navegador; la computadora sigue con `/dashboard`); el login pasa siempre por `/`. El menú inferior es corto: Inicio · Hoy · Agenda · Clientes · Perfil (administrador); Inicio + sus 3 primeras pantallas (staff); Inicio · Hoy · Asistencia · Agenda · Clases (entrenador). **Pantalla nueva en el menú: agregarla a `hub.ts`**; la del staff, además, a `staff-access.ts`. El staff solo ve las tarjetas de sus módulos y `/inicio` y los contadores están en `ALWAYS` de `staff-access.ts`. La app instalada abre en `/` (`manifest.ts`, `start_url`) y cada rol cae donde le toca.
- **Accesos del staff** (rol USER): `src/lib/staff-access.ts` es el catálogo de módulos con sus páginas **y** APIs (todo lo que no esté
  activo queda cerrado); se valida en `authorized` de `src/lib/auth.ts` leyendo `StaffAccess` en cada pedido (vale al instante; si la
  base falla, no abre nada). El admin los cambia en Usuarios → Accesos. **Pantalla o API nueva para el staff: agregarla al catálogo**;
  si no, el staff no la ve. Cobranza, Interesados, Coaching y Usuarios son solo ADMIN. Sin `StaffAccess` = accesos por defecto.
  El staff tiene su propio Hoy (`/hoy`, `buildStaffToday()`): clases de hoy, sin marcar (7 días) y rutinas por renovar; nada de dinero.
- Otras piezas: Web Push (VAPID), Mercado Pago (pendiente de credenciales), cron diario (`vercel.json`),
  importador Excel/CSV, exportación de clientes a .xlsx.

## Harbiz (los alumnos todavía ven su rutina ahí)
- Cada día 11 a. m. una tarea programada de Claude en la PC de Luis (`fortia-control-rutinas-harbiz`) lee Harbiz (solo lectura,
  `scripts/harbiz-known.ts` + `scripts/harbiz-extract.js` en Chrome), copia a Fortia los programas nuevos (`scripts/harbiz-sync.ts --apply`)
  y deja un reporte en `CLAUDE/fortia-rutinas/`. Al leer Harbiz bien, corre `scripts/harbiz-mark.ts`, que guarda la hora en `AppSetting`
  (`harbiz_sync_at`, `src/lib/app-settings.ts`): Vencimientos → Programas la muestra y el botón **"Enviar al grupo de WhatsApp"** (solo admin) abre
  WhatsApp (`wa.me/?text=`) con el mensaje para el grupo del equipo "Fortia Ventas": sin rutina y a quién se le acaba en 7 días, por entrenador,
  respetando los filtros. Luis elige el grupo y lo envía: no se manda solo. Los alumnos de Piero pueden estar en otra cuenta de Harbiz (la de Piero), que no se lee.
- Rutinas y videos de los 42 clientes de Harbiz están en Fortia (1.017/1.022 ejercicios idénticos).
  Harbiz solo se usa como fuente de datos: **no modificar nada en Harbiz**. Los scripts de migración
  (`scripts/migrate-harbiz*.ts`) no se suben al repo porque tienen nombres de clientes.

## Pendientes
1. Mercado Pago: Luis debe cargar `MP_ACCESS_TOKEN` y `MP_WEBHOOK_SECRET` en Vercel.
2. Dar acceso a la app a los clientes (Ajustes → Acceso → Generar → Enviar por WhatsApp).
3. Rutinas para los clientes activos sin rutina (no están en Harbiz) y para André Miranda.
4. 16 ejercicios sin video (esperando los enlaces de Luis).
