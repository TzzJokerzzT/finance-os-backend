# Seguridad — slice de autenticación

Alcance: autenticación, aislamiento por espacio de trabajo (tenencia), autorización RBAC (`OWNER`, `ADMIN`, `MEMBER`), preferencias base, auditoría, motor financiero de partida doble (cuentas, categorías, transacciones, ajustes, tarjetas y saldos), módulo de planificación (presupuestos, rollover, deudas, amortización, simulación, metas de ahorro y reglas recurrentes), módulo de analítica/dashboard (KPIs, series temporales, comparación de periodos, tendencias y detección de gastos inusuales) y centro de alertas/notificaciones.
El asistente en lenguaje natural (`KAN-193`) y el resto de módulos de reportes y sincronización offline (`E5`-`E6`) quedan pendientes.

## Superficie expuesta

| Ruta | Autenticación / Permiso | Perfil de rate limiting |
| --- | --- | --- |
| `POST /api/v1/auth/register` | ninguna | `register` (5/min por defecto) |
| `POST /api/v1/auth/login` | ninguna | `auth` (10/min por defecto) |
| `POST /api/v1/auth/logout` | cookie de sesión | `auth` |
| `GET /api/v1/auth/me` | cookie de sesión | `global` (100/min por defecto) |
| `GET /api/v1/users/me` | cookie de sesión | `global` |
| `PATCH /api/v1/users/me` | cookie de sesión | `global` |
| `PATCH /api/v1/users/me/password` | cookie de sesión | `auth` |
| `POST /api/v1/users/me/avatar/upload-intent` | cookie de sesión | `global` |
| `POST /api/v1/users/me/avatar/confirm` | cookie de sesión | `global` |
| `DELETE /api/v1/users/me/avatar` | cookie de sesión | `global` |
| `GET /api/v1/workspaces/current` | sesión + `workspace:read` | `global` |
| `GET /api/v1/workspaces/:workspaceId` | sesión + membresía + `workspace:read` | `global` |
| `PATCH /api/v1/workspaces/:workspaceId` | sesión + membresía + `workspace:update` | `global` |
| `GET /api/v1/workspaces/:workspaceId/members` | sesión + membresía + `workspace:manage_members` | `global` |
| `GET /api/v1/workspaces/:workspaceId/permissions` | sesión + membresía + `workspace:read` | `global` |
| `GET /api/v1/preferences` | sesión + `preferences:read` | `global` |
| `PATCH /api/v1/preferences` | sesión + `preferences:update` | `global` |
| `GET /api/v1/accounts` | sesión + `accounts:read` | `global` |
| `POST /api/v1/accounts` | sesión + `accounts:write` | `global` |
| `GET /api/v1/accounts/:id` | sesión + `accounts:read` | `global` |
| `PATCH /api/v1/accounts/:id` | sesión + `accounts:write` | `global` |
| `POST /api/v1/accounts/:id/adjust` | sesión + `accounts:write` | `global` |
| `POST /api/v1/accounts/:id/credit-card/purchase` | sesión + `transactions:write` | `global` |
| `POST /api/v1/accounts/:id/credit-card/payment` | sesión + `transactions:write` | `global` |
| `GET /api/v1/categories` | sesión + `categories:read` | `global` |
| `POST /api/v1/categories` | sesión + `categories:write` | `global` |
| `PATCH /api/v1/categories/:id` | sesión + `categories:write` | `global` |
| `GET /api/v1/transactions` | sesión + `transactions:read` | `global` |
| `GET /api/v1/transactions/:id` | sesión + `transactions:read` | `global` |
| `POST /api/v1/transactions` | sesión + `transactions:write` | `global` |
| `PATCH /api/v1/transactions/:id` | sesión + `transactions:write` | `global` |
| `DELETE /api/v1/transactions/:id` | sesión + `transactions:write` | `global` |
| `POST /api/v1/transactions/:id/publish` | sesión + `transactions:write` | `global` |
| `POST /api/v1/transactions/:id/reverse` | sesión + `transactions:reverse` | `global` |
| `POST /api/v1/transactions/:id/attachments/upload-intent` | sesión + `transactions:write` | `global` |
| `POST /api/v1/transactions/:id/attachments/:attachmentId/confirm` | sesión + `transactions:write` | `global` |
| `GET /api/v1/transactions/:id/attachments` | sesión + `transactions:read` | `global` |
| `GET /api/v1/transactions/:id/attachments/:attachmentId/download` | sesión + `transactions:read` | `global` |
| `DELETE /api/v1/transactions/:id/attachments/:attachmentId` | sesión + `transactions:write` | `global` |
| `GET /api/v1/balances` | sesión + `accounts:read` | `global` |
| `GET /api/v1/net-worth` | sesión + `accounts:read` | `global` |
| `GET /api/v1/budgets` | sesión + `budgets:read` | `global` |
| `POST /api/v1/budgets` | sesión + `budgets:write` | `global` |
| `GET /api/v1/budgets/progress` | sesión + `budgets:read` | `global` |
| `POST /api/v1/budgets/close-expired-periods` | sesión + `budgets:write` | `global` |
| `GET /api/v1/budgets/:id` | sesión + `budgets:read` | `global` |
| `PATCH /api/v1/budgets/:id` | sesión + `budgets:write` | `global` |
| `GET /api/v1/budgets/:id/progress` | sesión + `budgets:read` | `global` |
| `POST /api/v1/budgets/:id/close-period` | sesión + `budgets:write` | `global` |
| `GET /api/v1/notifications` | sesión + `notifications:read` | `global` |
| `GET /api/v1/notifications/unread-count` | sesión + `notifications:read` | `global` |
| `POST /api/v1/notifications` | sesión + `notifications:write` | `global` |
| `POST /api/v1/notifications/evaluate` | sesión + `notifications:write` | `global` |
| `PATCH /api/v1/notifications/read-all` | sesión + `notifications:read` | `global` |
| `PATCH /api/v1/notifications/:id/read` | sesión + `notifications:read` | `global` |
| `GET /api/v1/debts` | sesión + `debts:read` | `global` |
| `POST /api/v1/debts` | sesión + `debts:write` | `global` |
| `GET /api/v1/debts/:id` | sesión + `debts:read` | `global` |
| `PATCH /api/v1/debts/:id` | sesión + `debts:write` | `global` |
| `GET /api/v1/debts/:id/payments` | sesión + `debts:read` | `global` |
| `POST /api/v1/debts/:id/payments` | sesión + `debts:write` | `global` |
| `GET /api/v1/debts/:id/amortization` | sesión + `debts:read` | `global` |
| `POST /api/v1/debts/:id/simulate` | sesión + `debts:read` | `global` |
| `GET /api/v1/savings-goals` | sesión + `goals:read` | `global` |
| `POST /api/v1/savings-goals` | sesión + `goals:write` | `global` |
| `GET /api/v1/savings-goals/:id` | sesión + `goals:read` | `global` |
| `PATCH /api/v1/savings-goals/:id` | sesión + `goals:write` | `global` |
| `GET /api/v1/savings-goals/:id/contributions` | sesión + `goals:read` | `global` |
| `POST /api/v1/savings-goals/:id/contributions` | sesión + `goals:write` | `global` |
| `POST /api/v1/savings-goals/:id/withdrawals` | sesión + `goals:write` | `global` |
| `GET /api/v1/recurring-rules` | sesión + `transactions:read` | `global` |
| `POST /api/v1/recurring-rules` | sesión + `transactions:write` | `global` |
| `POST /api/v1/recurring-rules/generate-pending` | sesión + `transactions:write` | `global` |
| `GET /api/v1/recurring-rules/:id` | sesión + `transactions:read` | `global` |
| `PATCH /api/v1/recurring-rules/:id` | sesión + `transactions:write` | `global` |
| `GET /api/v1/recurring-executions` | sesión + `transactions:read` | `global` |
| `POST /api/v1/recurring-executions/:id/confirm` | sesión + `transactions:write` | `global` |
| `POST /api/v1/recurring-executions/:id/discard` | sesión + `transactions:write` | `global` |
| `GET /api/v1/analytics/overview` | sesión + `analytics:read` | `global` |
| `GET /api/v1/analytics/series/monthly-flow` | sesión + `analytics:read` | `global` |
| `GET /api/v1/analytics/series/category-distribution` | sesión + `analytics:read` | `global` |
| `GET /api/v1/analytics/series/net-worth-evolution` | sesión + `analytics:read` | `global` |
| `GET /api/v1/analytics/series/savings-progress` | sesión + `analytics:read` | `global` |
| `GET /api/v1/analytics/compare` | sesión + `analytics:read` | `global` |
| `GET /api/v1/analytics/anomalies` | sesión + `analytics:read` | `global` |
| `GET /api/v1/reports/catalog` | sesión + `reports:export` | `global` |
| `POST /api/v1/reports/preview` | sesión + `reports:export` | `global` |
| `POST /api/v1/reports/export` | sesión + `reports:export` | `global` |
| `POST /api/v1/reports/annual/export` | sesión + `reports:export` | `global` |
| `GET /api/v1/reports/exports` | sesión + `reports:export` | `global` |
| `GET /api/v1/reports/exports/:id/download` | sesión + `reports:export` | `global` |
| `POST /api/v1/reports/exports/:id/regenerate` | sesión + `reports:export` | `global` |

Las rutas sin perfil propio consumen el límite `global`.

## Modelo de amenazas

### 1. Enumeración de cuentas

Un atacante prueba correos para saber quién tiene cuenta. Se filtra por dos vías: el mensaje
de error y el tiempo de respuesta (comparar un hash bcrypt tarda cientos de milisegundos;
responder de inmediato delata que el correo no existe).

- Mitigación: `AuthService.login` responde `INVALID_CREDENTIALS` con el mismo cuerpo en los
  dos casos y compara siempre contra un hash: el real si la cuenta existe, un hash señuelo
  generado con el mismo coste si no. La respuesta y el tiempo quedan igualados.
- Verificado por el test «responde igual para un correo inexistente».

### 2. Fuerza bruta y credential stuffing

- Mitigación: una guarda propia (`RateLimitGuard`) lee el perfil de la ruta y el cupo de la
  configuración: `register` es más estricto que `auth`, y las rutas sin perfil consumen el
  global. `trust proxy` está configurado para que detrás de un proxy el conteo use la IP real
  del cliente y no la del proxy.
- Los contadores viven en **Upstash Redis**, no en memoria del proceso. En Vercel cada
  instancia tendría su propio contador y los cold starts lo reiniciarían: el límite pasaría a
  ser «por instancia», que no es un límite. Con `NODE_ENV=production` el arranque falla si
  faltan `UPSTASH_REDIS_REST_URL` y `UPSTASH_REDIS_REST_TOKEN`, para que nadie despliegue sin
  protección por un olvido.
- Los incrementos usan `INCR` (atómico) y la expiración se fija solo en el primer impacto, de
  modo que dos instancias simultáneas no pueden perder cuentas por una carrera de lectura y
  escritura.
- **Falla abierta si Redis no responde**: ante un error o un timeout de 1,5 s, la petición se
  deja pasar y se registra un aviso (como máximo uno por minuto). Es una decisión explícita a
  favor de la disponibilidad: la alternativa sería devolver `500` a todo el tráfico de
  autenticación. El efecto es que, durante una caída de Redis, los límites no se aplican.
- Pendiente: el límite es por IP, no por cuenta. Un ataque distribuido contra un correo
  concreto no se frena con esto. Falta bloqueo progresivo por cuenta y alerta al usuario.

### 3. Robo o falsificación de la cookie de sesión

- Mitigación: la cookie es `HttpOnly` (JavaScript no la lee), `SameSite=Lax` (bloquea envíos
  cruzados por POST), `Secure` en producción, `Path=/` y con `Max-Age`/`Expires` alineados al
  TTL deslizante de inactividad (`SESSION_IDLE_TIMEOUT_SECONDS`, 1800 s = 30 min por defecto,
  con techo absoluto de `SESSION_TTL_DAYS` = 30 días). El token son 32 bytes aleatorios; no se
  acepta ningún identificador de sesión provisto por el cliente.
- Cada petición autenticada válida actualiza `last_used_at`, extiende `expires_at` a
  `ahora + 30 min` y refresca la cookie sin rotar el token (así las peticiones concurrentes
  legítimas del dashboard no disparan `SESSION_REUSED`).
- Una sesión sin actividad durante 30 minutos responde `401 SESSION_EXPIRED` sin rotar cookie
  ni revocar otras sesiones. `POST /api/v1/auth/logout` es idempotente (`204`) incluso sin
  cookie o con sesión ya expirada.
- Un token inventado no autentica porque la búsqueda es por hash exacto y solo considera
  sesiones no revocadas y no expiradas.

### 3.1 Rotación de token y detección de reuso

Un token que vive para siempre vale para siempre, incluso en manos de quien lo robó. Por eso
la sesión se rota: al volver a autenticarse (registro o login llevando una cookie viva), la
sesión anterior se revoca con motivo `rotated` y queda enlazada con la nueva
(`rotated_to_id`). El token anterior deja de autenticar en el mismo instante.

La rotación habilita la detección de reuso, que es su verdadero valor: si llega un token que
ya fue reemplazado, quien lo envía conserva una copia. En ese caso se revocan **todas** las
sesiones del usuario con motivo `reuse` y se responde `401 SESSION_REUSED`.

La ventana `SESSION_ROTATION_GRACE_SECONDS` (60 s por defecto) existe para no castigar al
usuario por una carrera legítima: dos pestañas que disparan peticiones en el mismo instante
de la rotación. Dentro de esa ventana el token viejo recibe `401` sin revocar la familia.

Pendiente: el mismo mecanismo debe dispararse al cambiar la contraseña. El servicio de
rotación ya lo permite; falta el endpoint que lo invoque.

### 4. Filtración de la tabla de sesiones

- Mitigación: la base guarda `sha256(token)`, nunca el token. Quien lea la tabla no puede
  reutilizar las sesiones.
- Pendiente: cifrado en reposo y rotación de secretos a nivel de infraestructura.

### 5. Truncamiento de bcrypt

bcrypt solo considera los primeros 72 bytes de la contraseña. Aceptar entradas más largas
haría que dos contraseñas distintas con los mismos primeros 72 bytes fueran equivalentes, en
silencio.

- Mitigación: el esquema valibot rechaza contraseñas de más de 72 bytes contados en UTF-8
  (`v.maxBytes`), no en caracteres, así que un texto multibyte no se cuela. El registro
  devuelve `400` con el detalle en `fields.password`.
- Verificado por los tests de 73 bytes rechazados y 72 aceptados.

### 6. Inyección SQL

- Mitigación: todas las consultas usan el query builder de Drizzle con parámetros. No hay
  interpolación de texto SQL con entrada del usuario. `DATABASE_URL` se valida al arrancar.

### 7. Fuga de datos en errores y logs

- Mitigación: `ApiExceptionFilter` normaliza todo error a `{ statusCode, error, message,
  fields? }`. Un error no controlado responde un mensaje genérico y deja el detalle solo en
  el log del servidor. Las respuestas nunca incluyen `password_hash`, tokens ni datos de
  otra cuenta: las proyecciones públicas son explícitas (`toPublicUser`).
- Pendiente: la política de retención de logs y la redacción automática no están definidas.

### 8. Registro parcial o duplicado

- Mitigación: usuario, workspace y membresía se crean en una transacción; el índice único
  sobre `users.email` es la garantía real ante condiciones de carrera, y la violación de
  unicidad se traduce a `409 EMAIL_TAKEN` sin dejar registros huérfanos.

### 9. Configuración insegura

- Mitigación: el entorno se valida con valibot al arrancar y el proceso no inicia con valores
  fuera de rango; el mensaje de error nombra la variable concreta, que es lo que se lee en un
  log de cold start. Un valor con `<...>` sin reemplazar se rechaza: copiar la plantilla de
  entorno ya no puede arrancar la aplicación con una configuración falsa. `BCRYPT_COST` admite
  10–15, con 12 por defecto. `Secure` en la cookie está atado a `NODE_ENV=production`.
- Pendiente: gestión de secretos por entorno (nada de `.env` en servidores) y comprobación de
  despliegue sobre HTTPS obligatorio.

### 9.1 Separación de bases por entorno

Producción y desarrollo no comparten base de datos, y la elección no depende de una variable
que alguien pueda olvidar: se resuelve por `NODE_ENV` en un único módulo usado por la
aplicación y por las migraciones.

- Fuera de producción la aplicación ignora `DATABASE_URL`, así que un desarrollador con las
  credenciales de producción en el entorno no puede escribir en ella ejecutando `bun run dev`.
- En producción el arranque falla si falta `DATABASE_URL`; fuera de producción falla si falta
  `TEST_DATABASE_URL`. El fallo es preferible a apuntar en silencio a la base equivocada.
- Migrar producción exige declararlo: `NODE_ENV=production bun run db:migrate`.

### 9.2 Despliegue serverless (Vercel + Supabase)

- **Cadena de conexión**: la aplicación usa la cadena *pooled* (Supavisor, puerto 6543) y
  `DB_POOL_MAX=1`. Sin pooler, cada instancia de función abre su propio pool y agota
  `max_connections` de la base con poco tráfico, lo que se convierte en una denegación de
  servicio involuntaria.
- **Prepared statements**: `prepare: false` es obligatorio con el pooler en modo transacción.
  Sin eso aparecen fallos intermitentes de `prepared statement already exists` que parecen
  errores aleatorios de autenticación.
- **Migraciones**: se ejecutan fuera de la función, contra `DIRECT_DATABASE_URL`. Ninguna ruta
  HTTP aplica migraciones, así que un atacante no puede provocar cambios de esquema.
- **Logs**: en Vercel los logs de la función son consultables desde el dashboard; no se
  registran contraseñas, tokens ni el cuerpo de las peticiones.

### 10. Fijación de sesión y CSRF

- Un atacante no puede fijar la cookie de sesión: el único camino que la emite es `register`
  y `login`, y siempre genera un token nuevo. No se acepta un token propuesto por el cliente.
- CSRF: `SameSite=Lax` protege los POST de origen cruzado. No hay endpoints de escritura con
  efecto financiero todavía. Cuando existan, se añadirá verificación de origen y, si hace
  falta, token CSRF por sesión.

### 11. Tenencia, RBAC y auditoría de accesos denegados

- **Resolución server-side (`requireWorkspace`)**: el espacio activo y el rol se obtienen
  siempre desde la base de datos a partir de `request.identity.user.id`. Los encabezados
  (`x-workspace-id`), query params o cuerpos enviados por el cliente se ignoran; cuando una ruta
  declara `:workspaceId`, se valida formato UUID y pertenencia explícita en `workspace_members`.
- **Matriz declarativa RBAC (`src/shared/authz/permissions.ts`)**: define los permisos por rol
  (`OWNER`, `ADMIN`, `MEMBER`) en un único punto y se aplica mediante `@Authorize(...)` y
  `AuthorizationGuard`.
- **Respuesta `403 FORBIDDEN` uniforme**: un espacio ajeno, un UUID inexistente, un parámetro
  malformado o un rol insuficiente responden exactamente el mismo cuerpo (`403 FORBIDDEN`), sin
  revelar existencia de otros workspaces ni su membresía.
- **Auditoría (`audit_logs`)**: todo rechazo de `AuthorizationGuard` persiste un registro
  append-only (`actor_user_id`, `workspace_id` solo cuando existe membresía verificada, `action`,
  `resource`, `reason`, `ip_address`, `user_agent` truncado) sin correos, contraseñas, tokens ni
  datos financieros.

### 12. Exportaciones financieras en Cloudflare R2 y URLs prefirmadas

- **Aislamiento por espacio de trabajo**: las claves de objetos siguen el prefijo
  `reports/history/{workspaceId}/{exportId}.{ext}` y toda consulta de historial, descarga o
  regeneración filtra obligatoriamente por el `workspaceId` resuelto desde la sesión.
- **URLs prefirmadas efímeras**: nunca se persisten enlaces públicos ni permanentes. Cada
  descarga (`GET /api/v1/reports/exports/:id/download`) revalida sesión, membresía, permiso
  `reports:export` y vigencia del archivo (`expiresAt`, retención por defecto de 90 días), y
  genera una URL prefirmada S3/R2 de corta duración (`REPORTS_PRESIGNED_URL_TTL_SECONDS`,
  600 s por defecto).
- **Límites defensivos**: cada exportación valida `REPORTS_MAX_RANGE_DAYS` (366 días) y
  `REPORTS_MAX_ROWS` (50 000 filas), devolviendo `422` antes de generar archivos desmedidos en
  entornos serverless. Cada generación y regeneración queda registrada en `audit_logs`.

### 13. Subida segura en cuarentena (`staging/`) para adjuntos y foto de perfil

- **Flujo en 2 pasos (cuarentena + confirmación)**: los navegadores suben el archivo directo a
  Cloudflare R2 bajo el prefijo no confiable `staging/` usando una URL prefirmada `PUT`
  temporal (`UPLOAD_PRESIGNED_URL_TTL_SECONDS`, 300 s por defecto) con `Content-Length` y
  `Content-Type` firmados. Esto evita el límite de 4.5 MB de Vercel y garantiza que ningún byte
  no validado quede expuesto en rutas finales.
- **Validación y sanitización estricta en `/confirm` (`FileSecurityValidatorService`)**:
  - Nunca se confía en la extensión ni en el `Content-Type` declarado.
  - Se inspeccionan *magic bytes* reales; se rechazan con `422 MALICIOUS_FILE_DETECTED` SVG,
    HTML, scripts, ejecutables (`MZ`, `ELF`, Mach-O, shebang) y contenedores `ZIP`/`OLE`.
  - **Imágenes (`JPEG`, `PNG`, `WebP`)**: se decodifican y **re-codifican** con `sharp`
    (`limitInputPixels: 25_000_000` anti *pixel bomb*), eliminando EXIF, GPS, comentarios y
    payloads *polyglot*. Los avatares se convierten a `WebP` cuadrado (`512x512`, máx. 5 MB);
    las evidencias se redimensionan a máx. `2400px` conservando su formato limpio (máx. 10 MB).
  - **Documentos PDF (solo evidencias, nunca avatares)**: se valida firma `%PDF-` y se escanea
    el contenido crudo, nombres hex-codificados (`#XX`) y flujos `FlateDecode` acotados para
    bloquear acciones activas y scripts (`/JavaScript`, `/JS`, `/Launch`, `/SubmitForm`,
    `/ImportData`, `/RichMedia`, `/XFA`, `/EmbeddedFile`, `/EmbeddedFiles`, `/OpenAction`,
    `/AA`, `/GoToE`, `/GoToR`, `/Sound`, `/Movie`, `/Rendition`).
  - Ante cualquier fallo de validación, el objeto en `staging/` se elimina inmediatamente y la
    descarga posterior de evidencias se sirve siempre con `Content-Disposition: attachment`.
- **Cambio de contraseña (`PATCH /api/v1/users/me/password`)**: valida la contraseña actual,
  revoca todas las sesiones activas con motivo `password_changed`, emite una nueva cookie
  rotada para el dispositivo actual y registra el evento en `audit_logs`.
- **Configuración operativa en Cloudflare R2**:
  - Regla CORS en el bucket permitiendo `PUT` desde el origen del frontend con cabeceras
    `Content-Type` y `Content-Length`.
  - Regla de ciclo de vida (*Lifecycle Rule*) en el prefijo `staging/` con expiración de 1 día
    para limpiar subidas abandonadas si el cliente cierra la pestaña antes de confirmar.

## Pendientes conocidos

1. Rotación del token de sesión al iniciar sesión de nuevo y al cambiar contraseña.
2. Bloqueo progresivo por cuenta, no solo por IP.
3. Verificación de correo antes de operar.
4. Recuperación de contraseña con token de un solo uso y caducidad corta.
5. Listado y cierre remoto de sesiones activas.
6. Autenticación de segundo factor.
7. Registro de auditoría (`audit_logs`, §7 de la especificación) para eventos de acceso.
8. Revisión de dependencias automatizada en CI.

## Verificación

```bash
bun run typecheck
bun run lint
export TEST_DATABASE_URL="..." DB_SSL=require
bun run test
bun run build
```

Los tests de integración cubren los escenarios de las secciones 1, 3, 5, 7 y 8 contra
PostgreSQL real. La prueba de carga y el análisis de dependencias todavía no están
automatizados.
