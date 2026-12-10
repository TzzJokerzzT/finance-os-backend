# FinanceOS Backend — slice de autenticación

Backend standalone para FinanceOS. Este slice cubre solo registro e inicio de sesión sobre un esqueleto NestJS con Drizzle y PostgreSQL.
Rama: `feat/auth-slice`. Spec de producto: `../financesOS.md` (§3, §7, §8, §9, §11, §13).

## Specs

S1. Stack confirmado por el usuario, literal:
> "Framework: Nest.js, Hash de contraseña: bcrypt, Validación: Valibot, todo lo relacionado fasitify cambialo por nest.js. Y antes de iniciar muestrame la nueva lista de stack tecnologico. Lo reviso y te doy confirmación para que inicies"

S2. Alcance funcional, literal:
> "implementemos el backend por el momento solo necesito register y login"

S3. Entrega y documentación, literal:
> "Quedo excelente implemetalo luego de que termines, actuliza el readme y crea el readme para este proyecto"

S5. Destino de despliegue y entorno, literal:
> "Así esta bien. Este backend va ser montado en vercel no voy a usar docker"

S6. Entregables derivados de S5, con las decisiones del usuario:
- La aplicación se despliega en Vercel como una única Vercel Function sobre Fluid compute; `src/main.ts` es el entrypoint detectado, sin `vercel.json` ni wrapper `api/`.
- PostgreSQL en Supabase: cadena *pooled* (puerto 6543) para la aplicación, cadena directa (puerto 5432) solo para migraciones.
- Rate limiting con contadores compartidos en Upstash Redis. En producción el arranque falla si faltan las credenciales.
- `DB_POOL_MAX=1` por instancia y `prepare: false` por el pooler en modo transacción.
- Se eliminan `docker-compose.yml`, `docker/init-test-db.sql` y los scripts `db:up` / `db:down`.

S4. Entregables técnicos derivados de S1 + spec §8/§11, sin agregar requisitos:
- `POST /api/v1/auth/register` crea usuario y su workspace privado con rol `OWNER` en una sola transacción.
- `POST /api/v1/auth/login` verifica bcrypt y emite cookie de sesión `HttpOnly`, `SameSite=Lax`, `Secure` en producción.
- `POST /api/v1/auth/logout` revoca la sesión y limpia la cookie.
- `GET /api/v1/auth/me` devuelve el usuario de la sesión actual.
- Contraseñas con bcrypt coste 12 y rechazo de contraseñas de más de 72 bytes (truncamiento de bcrypt).
- Email normalizado a minúsculas y único; duplicado responde 409 sin crear nada.
- Fallo de login genérico: no distingue email inexistente de contraseña incorrecta.
- Validación server-side con valibot; throttling en rutas de auth.

## Tasks

| ID | Spec | Ruta | Commit |
| --- | --- | --- | --- |
| T1 | S1 | inline | `3da304f` — Scaffold: NestJS 12, TS strict, Biome, Compose, env con valibot |
| T2 | S1, S4 | inline | `3da304f` — Esquema Drizzle + migración `0000_init_auth_tables` |
| T3 | S2, S4 | inline | `3da304f` — 13 tests de integración escritos primero (RED observado: 404) |
| T4 | S2, S4 | inline | `3da304f` — Módulo auth: controller, service, sesiones, guard, pipe valibot |
| T5 | S3 | inline | `eb45018` — README, `docs/SECURITY.md` y este documento |
| T6 | S1 | gentle-ai-verify / revisión nativa | Verificación independiente por riesgo alto (seguridad) |
| T7 | S5, S6 | inline | Adaptación a Vercel: Supabase pooled/directa, throttler en Upstash, sin Docker |

## Log

L1 (usuario, literal):
> "@.././financesOS.md implementemos el backend por el momento solo necesito register y login. Pero antes de empezar hazme la lista del stack tecnologico para este backend y yo te doy aprobado para empezar"

L2 (usuario, literal):
> "Preguntame nuevamente ya que no pude responder"

L3 (usuario, literal, respuesta al stack propuesto):
> "Framework: Nest.js, Hash de contraseña: bcrypt, Validación: Valibot, todo lo relacionado fasitify cambialo por nest.js. Y antes de iniciar muestrame la nueva lista de stack tecnologico. Lo reviso y te doy confirmación para que inicies"

L4 (usuario, literal):
> "Quedo excelente implemetalo luego de que termines, actuliza el readme y crea el readme para este proyecto"

L5 (agente, decisión técnica registrada): bcrypt contradice spec §11 (Argon2id). Se implementa bcrypt por decisión del usuario con mitigaciones: coste 12, rechazo de contraseñas > 72 bytes, nota de desviación en README y `docs/SECURITY.md`. Volver a Argon2id es reemplazar un provider.

L6 (agente, decisión técnica registrada): NestJS exige `class-validator` por defecto; con valibot se implementa `ValibotValidationPipe` propio y los DTO son esquemas, no clases.

L7 (entorno verificado): Node 26.5.0, Bun 1.4.5, Docker 29.10.1, Compose 5.8.1, puerto 5432 libre. Repo `finance-os-backend` estaba vacío y sin git; se inicializa en rama `feat/auth-slice`.

L8 (agente, evidencia de verificación): suite 13/13 verde, `tsc --noEmit` sin errores, `biome check` sin hallazgos, `nest build` correcto y ciclo HTTP real sobre `dist/main.js` verificado con curl (201 en registro, 200 en me, 409 duplicado, 401 en login fallido, 204 en logout, 401 tras logout, 400 con `fields`).

L9 (agente, incidente resuelto): Docker no es accesible para el usuario (sin grupo `docker`); se usó Podman rootless con la misma configuración. El build compilado falló al arrancar porque Biome convirtió a `import type` las clases inyectadas y `tsc` emitía `Function` como metadata; se corrigió con tokens `@Inject(...)` explícitos en las cinco clases con dependencias.

L10 (agente, límite del harness): los subagentes `gentle-ai-worker` y `gentle-ai-verify` no admiten trabajo en este repositorio durante la sesión («Session Git identity changed»), porque el directorio pasó a ser un repositorio Git después de iniciar la sesión. La documentación y la verificación se hicieron en línea; la revisión nativa del proveedor queda como vista externa independiente.

L11 (agente, auditoría adversarial en línea): dos cuentas con cookies propias solo ven su propia identidad; la tabla `sessions` no contiene el token literal (solo SHA-256 de 64 hex); una sesión con `expires_at` en el pasado deja de autenticar; el intento de inyección SQL en el correo responde 401 sin error 500; el límite de registro devuelve 429; ninguna respuesta de error incluye hash, stack ni SQL. Un séptimo intento de registro desde la misma IP fue bloqueado como se esperaba.

L12 (agente, corrección de una falsa alarma): la auditoría marcó como fallo una contraseña de 30 caracteres acentuados, pero son 60 bytes UTF-8, no 120: el esquema ya la aceptaba correctamente. Se verificó que `v.maxBytes` cuenta bytes y no caracteres (40 acentuados = 80 bytes se rechazan) y se fijó ese caso en la suite como T-suite adicional; el total pasa a 14 tests.

L13 (agente, revisión externa no disponible): `gentle_review_run` también falló con «Session Git authority or lifecycle changed», por la misma causa que los subagentes: el directorio pasó a ser un repositorio Git durante la sesión. La evaluación del candidato quedó registrada con `nativeReviewOutcome: unavailable`. Para tener la vista externa hace falta abrir una sesión nueva en este repositorio.

Estado final: 14/14 tests, `tsc --noEmit` limpio, `biome check` limpio, `nest build` correcto, ciclo HTTP real verificado y árbol limpio en la rama `feat/auth-slice` con commits `3da304f`, `b66dc86` y `7b13c16`.

L14 (usuario, literal):
> "Así esta bien. Este backend va ser montado en vercel no voy a usar docker"

L15 (usuario, decisiones de despliegue): PostgreSQL en **Supabase**; rate limiting con **Upstash Redis**; **eliminar** los archivos de Docker.

L16 (agente, hallazgos de la investigación): Vercel soporta NestJS sin configuración y detecta `src/main.ts` como entrypoint, inyectando `PORT`; así el entrypoint no cambia. Tres supuestos del backend se rompen en serverless y quedaron corregidos: pool de conexiones por instancia (`DB_POOL_MAX=1` + cadena pooled), prepared statements incompatibles con el pooler en modo transacción (`prepare: false`) y contadores del throttler en memoria del proceso, que en Vercel son «por instancia» y se reinician en cada cold start.

L17 (agente, decisión registrada): si Redis no responde, el almacenamiento falla **abierto** (deja pasar la petición y avisa en el log como máximo una vez por minuto) para no devolver 500 a todo el tráfico de autenticación. En producción, en cambio, el arranque falla si faltan las credenciales de Upstash: el caso aceptado es una caída de Redis en caliente, no desplegar sin contadores compartidos.

L18 (agente, evidencia): 25 tests en tres archivos (14 de API, 6 de entorno, 5 del almacenamiento del throttler) en verde; `tsc --noEmit` y `biome check` limpios; `nest build` correcto. Verificado sobre `dist/` en modo producción: sin Upstash el proceso sale con código 1 y nombra las dos variables que faltan; con Upstash configurado arranca, registra y hace login, deja el aviso de falla abierta al no resolver el host falso, y emite la cookie con `HttpOnly; Secure; SameSite=Lax; Path=/`. El preflight de CORS devuelve el origen exacto con credenciales.
