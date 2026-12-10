# FinanceOS Backend

API de FinanceOS, una plataforma de gestión financiera personal multi-usuario.

**Estado actual: solo autenticación.** Este repositorio implementa el primer slice del
producto (registro e inicio de sesión) sobre la fundación técnica completa. Los módulos
financieros —cuentas, transacciones, libro contable, presupuestos, deudas, metas de
ahorro, analítica y asistente— todavía no existen. La especificación de producto vive en
`../financesOS.md`.

Se despliega en **Vercel** como una única Vercel Function sobre Fluid compute, con
**Supabase** como PostgreSQL y **Upstash Redis** para el rate limiting compartido. No usa
Docker en ningún entorno.

## Stack

| Capa | Tecnología |
| --- | --- |
| Runtime | Node.js 22 (Vercel) |
| Gestor de paquetes | Bun |
| Lenguaje | TypeScript 5.9 en modo `strict`, con decoradores |
| Framework | NestJS 12 (adaptador Express) |
| Validación | valibot 1.6 |
| ORM | Drizzle ORM + drizzle-kit (Prisma está prohibido) |
| Base de datos | PostgreSQL en Supabase (pooler Supavisor) |
| Rate limiting | `@nestjs/throttler` con perfiles por ruta y contadores en Upstash Redis |
| Contraseñas | bcrypt (coste 12) |
| Sesiones | Token opaco en cookie `HttpOnly` + SHA-256 en base |
| Endurecimiento HTTP | `helmet`, `cookie-parser`, CORS con credenciales |
| Testing | Vitest + `@nestjs/testing` + supertest contra PostgreSQL real |
| Lint y formato | Biome |
| Despliegue | Vercel Functions (Fluid compute) |

## Requisitos

- Node.js 20 o superior en local.
- Bun 1.4 o superior.
- Un proyecto de **Supabase** (PostgreSQL).
- Una base de **Upstash Redis**.
- Vercel CLI para el despliegue: `bun add -g vercel`.

## Servicios externos

**Supabase** — crea el proyecto y toma dos cadenas de conexión del dashboard
(*Project Settings → Database → Connection string*):

| Uso | Cadena | Puerto |
| --- | --- | --- |
| Aplicación | *Transaction pooler* | `6543` |
| Migraciones | *Session pooler* o conexión directa | `5432` |

La aplicación **debe** usar la cadena *pooled*: en serverless cada instancia abre
conexiones propias y sin pooler agotas `max_connections` con poco tráfico. Las migraciones
usan la directa porque el pooler en modo transacción no mantiene la sesión que necesita
Drizzle.

**Upstash Redis** — crea la base y copia `UPSTASH_REDIS_REST_URL` y
`UPSTASH_REDIS_REST_TOKEN` desde *Console → Redis → REST API*. Se usa el cliente HTTP, no
un cliente TCP: en serverless no tiene sentido mantener conexiones persistentes.

## Puesta en marcha

```bash
# 1. Dependencias
bun install

# 2. Entorno
cp env.example .env
# Edita .env con las cadenas de conexión de Supabase y las credenciales de Upstash.

# 3. Migraciones (usa DIRECT_DATABASE_URL, la conexión directa)
bun run db:migrate

# 4. Servidor local con el runtime de Vercel
vercel dev
```

`vercel dev` levanta la aplicación como lo hará producción, con las variables de `.env` y
la misma detección de entrypoint. La API queda en `http://localhost:3000/api/v1` (Vercel
asigna el puerto; en local también puedes usar `bun run dev`, que arranca en el `PORT` de
`.env`).

La plantilla de entorno se llama `env.example`, sin punto inicial, y se copia a `.env`;
`.env` está en `.gitignore` y nunca se versiona.

## Despliegue en Vercel

Vercel detecta NestJS sin configuración: busca un entrypoint llamado `src/main.ts`,
empaqueta la aplicación como una sola Vercel Function y le inyecta `process.env.PORT`. Por
eso no hay `vercel.json` ni wrapper `api/index.ts`: `src/main.ts` es el entrypoint.

```bash
# 1. Variables de entorno en el proyecto de Vercel
#    Project Settings > Environment Variables:
#    DATABASE_URL, DIRECT_DATABASE_URL, DB_SSL=require, DB_POOL_MAX=1,
#    CORS_ORIGIN, SESSION_COOKIE_NAME, SESSION_TTL_DAYS, BCRYPT_COST,
#    THROTTLE_* , UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN

# 2. Migraciones antes de desplegar (desde tu máquina o CI, nunca desde la función)
DIRECT_DATABASE_URL="..." bun run db:migrate

# 3. Despliegue
vercel deploy --prod
```

`CORS_ORIGIN` debe ser el dominio exacto del frontend, sin barra final. La cookie se marca
`Secure` automáticamente cuando `NODE_ENV=production`, así que el dominio tiene que servirse
por HTTPS (Vercel lo hace).

### Qué cambia en serverless

| Tema | Decisión y motivo |
| --- | --- |
| Conexiones | `DB_POOL_MAX=1` por instancia y cadena *pooled*. El pooler multiplexa; el pool local solo cubre la concurrencia de una instancia. |
| Prepared statements | `prepare: false` obligatorio: los poolers en modo transacción rechazan los prepared statements de `postgres.js` con `prepared statement "s0" already exists`. |
| Rate limiting | `@nestjs/throttler` cuenta en memoria del proceso por defecto, y en Vercel eso significa un contador por instancia que se reinicia en cada cold start. Con Upstash los límites son compartidos. |
| Migraciones | Se ejecutan fuera de la función, contra la conexión directa. Drizzle necesita una sesión estable. |
| `bcrypt` | Es un módulo nativo. El binario precompilado para linux-x64 se carga en el primer despliegue; si un día falla, el reemplazo es `@node-rs/bcrypt` sin tocar el código de negocio. |
| Duración | Hobby permite 300 s por invocación; el registro y el login están muy por debajo. |

## Variables de entorno

Se validan al arrancar con valibot (`src/config/env.ts`): si falta una obligatoria o tiene
un valor fuera de rango, el proceso no inicia y muestra todos los errores juntos, con el
nombre de la variable.

| Variable | Obligatoria | Por defecto | Descripción |
| --- | --- | --- | --- |
| `NODE_ENV` | no | `development` | `development`, `test` o `production`. En producción la cookie se marca `Secure`. |
| `PORT` | no | `4000` | Puerto HTTP. En Vercel lo inyecta la plataforma. |
| `DATABASE_URL` | sí | — | Cadena *pooled* de Supabase (puerto 6543). |
| `DIRECT_DATABASE_URL` | recomendada | usa `DATABASE_URL` | Cadena directa solo para migraciones (puerto 5432). |
| `DB_SSL` | no | `require` | `require` para Supabase; `disable` solo si usas un PostgreSQL local sin TLS. |
| `DB_POOL_MAX` | no | `1` | Conexiones por instancia (1–20). |
| `TEST_DATABASE_URL` | solo tests | — | Base que usa la suite; `tests/setup.ts` la exige. Nunca apuntes a producción. |
| `CORS_ORIGIN` | no | `http://localhost:3000` | Origen exacto del frontend, con credenciales. |
| `SESSION_COOKIE_NAME` | no | `fos_session` | Nombre de la cookie de sesión. |
| `SESSION_TTL_DAYS` | no | `30` | Vida de la sesión, en días (1–365). |
| `BCRYPT_COST` | no | `12` | Coste de bcrypt (10–15). |
| `THROTTLE_TTL_SECONDS` | no | `60` | Ventana de conteo del rate limiting. |
| `THROTTLE_GLOBAL_LIMIT` | no | `100` | Peticiones por ventana en rutas sin perfil propio. |
| `THROTTLE_AUTH_LIMIT` | no | `10` | Peticiones por ventana en login, logout y me. |
| `THROTTLE_REGISTER_LIMIT` | no | `5` | Peticiones por ventana en registro. |
| `UPSTASH_REDIS_REST_URL` | en producción | — | Endpoint REST de Upstash. |
| `UPSTASH_REDIS_REST_TOKEN` | en producción | — | Token REST de Upstash. |

Con `NODE_ENV=production` el arranque **falla** si faltan las dos variables de Upstash: sin
contadores compartidos el rate limiting de `/auth` deja de proteger de verdad.

## Scripts

| Comando | Qué hace |
| --- | --- |
| `bun run dev` | Servidor en modo watch, en el `PORT` de `.env`. |
| `bun run build` | Compila a `dist/` con `tsc`. |
| `bun run start:prod` | Ejecuta `dist/main.js`. |
| `bun run typecheck` | `tsc --noEmit`. |
| `bun run lint` | `biome check`. |
| `bun run format` | `biome check --write`. |
| `bun run test` | Suite completa de Vitest. |
| `bun run test:watch` | Vitest en watch. |
| `bun run db:generate` | Genera una migración desde el esquema Drizzle. |
| `bun run db:migrate` | Aplica las migraciones contra `DIRECT_DATABASE_URL`. |
| `bun run db:studio` | Drizzle Studio. |

## API

Prefijo: `/api/v1`. Todas las respuestas son JSON, salvo `204` en el logout.

### POST /api/v1/auth/register

Crea el usuario, su espacio de trabajo privado con rol `OWNER` y la membresía, en una sola
transacción. Abre sesión de inmediato.

```bash
curl -i -c cookies.txt -X POST http://localhost:3000/api/v1/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"email":"ana@example.com","password":"clave-segura-123","displayName":"Ana Pérez"}'
```

`201 Created` y cabecera `Set-Cookie: fos_session=...`:

```json
{
  "user": {
    "id": "af4168ec-42f4-4d7d-a672-228dd4ce28cc",
    "email": "ana@example.com",
    "displayName": "Ana Pérez",
    "createdAt": "2026-12-10T04:40:54.399Z"
  },
  "workspace": {
    "id": "60d587d4-6837-49c2-bb51-8b9857b571cd",
    "name": "Espacio de Ana Pérez",
    "role": "OWNER"
  }
}
```

- `email` se normaliza a minúsculas y sin espacios antes de validar y guardar.
- La contraseña admite de 8 a 72 bytes. El máximo no es arbitrario: bcrypt trunca en 72
  bytes y una contraseña más larga no podría verificarse como se escribió. El límite se
  cuenta en bytes UTF-8, no en caracteres.
- Errores: `400 VALIDATION_ERROR` con `fields`, `409 EMAIL_TAKEN`, `429 TOO_MANY_REQUESTS`.

### POST /api/v1/auth/login

```bash
curl -i -c cookies.txt -X POST http://localhost:3000/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"ana@example.com","password":"clave-segura-123"}'
```

`200 OK`, misma forma que el registro, más la cookie de sesión.

- Errores: `400 VALIDATION_ERROR`, `401 INVALID_CREDENTIALS`, `429 TOO_MANY_REQUESTS`.
- `INVALID_CREDENTIALS` es idéntico para correo inexistente y contraseña incorrecta, y el
  tiempo de respuesta se iguala con un hash señuelo. No se puede saber si una cuenta existe.

### POST /api/v1/auth/logout

```bash
curl -i -b cookies.txt -c cookies.txt -X POST http://localhost:3000/api/v1/auth/logout
```

`204 No Content`. La sesión se marca como revocada en base y la cookie se borra. Requiere
sesión válida: `401 UNAUTHENTICATED` si no la hay.

### GET /api/v1/auth/me

```bash
curl -i -b cookies.txt http://localhost:3000/api/v1/auth/me
```

`200 OK` con el usuario y su workspace:

```json
{
  "user": { "id": "...", "email": "ana@example.com", "displayName": "Ana Pérez", "createdAt": "..." },
  "workspace": { "id": "...", "name": "Espacio de Ana Pérez", "role": "OWNER" }
}
```

`401 UNAUTHENTICATED` si falta la cookie, si el token no existe, si la sesión expiró o si
fue revocada.

### Contrato de error

Todas las respuestas de error comparten la misma forma:

```json
{
  "statusCode": 400,
  "error": "VALIDATION_ERROR",
  "message": "La solicitud contiene datos inválidos.",
  "fields": { "password": ["La contraseña debe tener al menos 8 caracteres."] }
}
```

| `error` | HTTP | Cuándo |
| --- | --- | --- |
| `VALIDATION_ERROR` | 400 | El cuerpo no cumple el esquema valibot. `fields` trae el detalle por campo. |
| `UNAUTHENTICATED` | 401 | No hay sesión válida. |
| `INVALID_CREDENTIALS` | 401 | Correo o contraseña incorrectos. |
| `EMAIL_TAKEN` | 409 | El correo ya está registrado. |
| `TOO_MANY_REQUESTS` | 429 | Se superó el límite de peticiones de la ventana. |
| `INTERNAL_ERROR` | 500 | Error no controlado; el detalle solo queda en el log del servidor. |

Los mensajes están en español porque el producto es en español. Un error no controlado
nunca devuelve stack, SQL ni datos de otra cuenta.

## Seguridad

- **Contraseñas**: bcrypt con coste 12, sin excepciones. El hash nunca sale de la base.
- **Sesiones**: token aleatorio de 32 bytes; la base guarda solo su SHA-256. Expiración y
  revocación se comprueban en cada petición, no solo al emitir.
- **Cookies**: `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` cuando `NODE_ENV=production`,
  y expiración alineada con `SESSION_TTL_DAYS`.
- **Enumeración de cuentas**: mensaje y tiempo de respuesta iguales para correo inexistente
  y contraseña errónea.
- **Fuerza bruta**: contadores compartidos en Upstash Redis, con perfiles separados (registro
  más estricto que login) y `trust proxy` para contar por cliente real detrás de Vercel.
- **Validación**: siempre en el servidor con valibot; el cliente no define la forma de los
  datos ni el identificador de workspace.
- **Aislamiento**: cada usuario recibe su propio workspace con rol `OWNER`; el registro crea
  usuario, workspace y membresía en una transacción.
- Detalle y pendientes en [`docs/SECURITY.md`](docs/SECURITY.md).

## Estructura

```text
src/
├── main.ts                     Entrypoint que detecta Vercel
├── app.setup.ts                Pipeline HTTP compartido con los tests
├── app.module.ts               Módulo raíz: config, base, throttling, auth
├── config/
│   ├── env.ts                  Esquema valibot del entorno
│   ├── app-config.ts           Acceso tipado a la configuración
│   └── config.module.ts        ConfigModule + AppConfig global
├── database/
│   ├── schema/index.ts         Tablas Drizzle y tipos
│   ├── migrations/             SQL generado por drizzle-kit
│   ├── database.module.ts      Provider de Drizzle (token DRIZZLE)
│   ├── migrate.ts              Script de migración (conexión directa)
│   └── errors.ts               Detección de violación de unicidad
├── common/
│   ├── pipes/                  ValibotValidationPipe
│   ├── filters/                ApiExceptionFilter
│   ├── http/                   Metadato de perfil de rate limiting
│   ├── throttling/             Almacenamiento del throttler en Redis y su provider
│   └── valibot/                Aplanado de errores de valibot
└── modules/auth/
    ├── auth.controller.ts      Rutas HTTP
    ├── auth.service.ts         Reglas de registro e inicio de sesión
    ├── auth.schemas.ts         Esquemas valibot de entrada
    ├── auth.types.ts           Tipos y proyección pública
    ├── session.service.ts      Emisión, resolución y revocación de sesiones
    ├── session-cookie.ts       Atributos de la cookie
    ├── session.guard.ts        Guarda de sesión reutilizable
    ├── current-user.decorator.ts
    └── request-with-user.ts
tests/
├── auth.spec.ts                14 tests de integración de la API
├── env.spec.ts                 6 tests de validación del entorno
├── throttler-storage.spec.ts   5 tests del almacenamiento del throttler
├── helpers/test-app.ts         Arranque de la app contra la base de test
└── setup.ts                    Entorno de la suite
```

## Modelo de datos de este slice

| Tabla | Propósito |
| --- | --- |
| `users` | Cuenta: `id` UUID, `email` único y normalizado, `password_hash`, `display_name`. |
| `sessions` | Sesiones de servidor: `token_hash`, `expires_at`, `last_used_at`, `revoked_at`, `user_agent`, `ip_address`. |
| `workspaces` | Espacio de trabajo con `base_currency` (`COP`) y `timezone` (`America/Bogota`). |
| `workspace_members` | Membresía con rol `OWNER`, `ADMIN` o `MEMBER`; clave primaria compuesta. |

Cada usuario recibe un workspace privado en el registro con rol `OWNER`. Las tablas
financieras del producto (§7 de la especificación) todavía no se han creado.

## Tests

La suite corre contra PostgreSQL real, nunca contra mocks, así que necesita una base de
test y no toca la de producción:

```bash
export TEST_DATABASE_URL="postgresql://.../postgres"   # base o rama de test
export DB_SSL=require                                   # disable si es un PostgreSQL local
bun run test
```

25 tests en tres archivos:

- **API** (`auth.spec.ts`, 14): registro con workspace y membresía `OWNER`; hash bcrypt de
  coste 12; cookie con sus atributos; duplicado con distinto uso de mayúsculas → `409` sin
  registros nuevos; validación → `400` con `fields`; contraseñas de 72 bytes aceptadas y de
  73 rechazadas, contando bytes UTF-8 y no caracteres; login válido e inválido; correo
  inexistente indistinguible de contraseña errónea; `me` con y sin cookie; logout que
  revoca; rate limiting con límite 3 → `429`.
- **Entorno** (`env.spec.ts`, 6): valores por defecto de serverless, exigencia de Redis en
  producción, nombre de la variable en el mensaje de error y validación de la cadena de
  conexión.
- **Throttler** (`throttler-storage.spec.ts`, 5): elección entre memoria y Redis, conteo y
  bloqueo, separación por perfil y falla abierta cuando Redis no responde.

La base de test se trunca entre casos y los archivos corren en serie
(`fileParallelism: false`) porque comparten la misma base.

## Decisiones y desviaciones respecto a `../financesOS.md`

La especificación de producto describe un frontend y un backend en el mismo proyecto
Next.js. Este repositorio es un servicio aparte. Las diferencias son deliberadas y están
registradas en `odd/tasks/backend-auth-slice.md`:

| Especificación | Implementado | Motivo |
| --- | --- | --- |
| §3: Route Handlers de Next.js | NestJS 12 standalone en Vercel | Decisión del usuario. Vercel detecta NestJS sin configuración, así que separar la API del framework de UI no cuesta nada en despliegue. |
| §3: Auth.js | Módulo de sesiones propio | Auth.js está pensado para integrarse con Next.js; el servicio necesita sesiones de servidor revocables y control total del flujo. |
| §11: Argon2id | bcrypt con coste 12 | Decisión del usuario. Se mitiga con coste 12 y rechazo de contraseñas de más de 72 bytes. Volver a Argon2id es reemplazar el provider de hashing. |
| §3 y §8: Zod | valibot 1.6 | Decisión del usuario, y coincide con la librería que ya usa el frontend `finance-os`. |
| §3: Docker y Docker Compose | Sin Docker: Supabase y Vercel | Decisión del usuario. La base de datos es administrada y el desarrollo usa el mismo runtime que producción con `vercel dev`. |
| §3: Vitest | Vitest 5 | Sin cambios: se mantiene lo pedido. |

## Próximos pasos

1. Verificación de correo y recuperación de contraseña.
2. Endurecimiento de sesiones: rotación de token, listado y cierre de sesiones activas.
3. Módulos financieros en el orden de fases de la especificación: cuentas, categorías, libro
   contable de doble entrada, transacciones.
4. CI en GitHub Actions: typecheck, Biome, tests contra una rama de Supabase y `db:migrate`
   antes del despliegue.
