# FinanceOS Backend

API de FinanceOS, una plataforma de gestión financiera personal multi-usuario.

**Estado actual: solo autenticación.** Este repositorio implementa el primer slice del
producto (registro e inicio de sesión) sobre la fundación técnica completa. Los módulos
financieros —cuentas, transacciones, libro contable, presupuestos, deudas, metas de
ahorro, analítica y asistente— todavía no existen. La especificación de producto vive en
`../financesOS.md`.

Rama de trabajo: `feat/auth-slice`.

## Stack

| Capa | Tecnología |
| --- | --- |
| Runtime | Node.js >= 20 (desarrollado con Node 26) |
| Gestor de paquetes | Bun |
| Lenguaje | TypeScript 5.9 en modo `strict`, con decoradores |
| Framework | NestJS 12 (adaptador Express) |
| Validación | valibot 1.6 |
| ORM | Drizzle ORM + drizzle-kit (Prisma está prohibido) |
| Base de datos | PostgreSQL 17 |
| Contraseñas | bcrypt (coste 12) |
| Sesiones | Token opaco en cookie `HttpOnly` + SHA-256 en base |
| Rate limiting | `@nestjs/throttler` con perfiles por ruta |
| Endurecimiento HTTP | `helmet`, `cookie-parser`, CORS con credenciales |
| Testing | Vitest + `@nestjs/testing` + supertest contra PostgreSQL real |
| Lint y formato | Biome |

## Requisitos

- Node.js 20 o superior.
- Bun 1.4 o superior.
- Docker con Compose, o Podman.

## Puesta en marcha

```bash
# 1. Dependencias
bun install

# 2. Entorno
cp env.example .env

# 3. Base de datos (elige una vía)
docker compose up -d --wait          # vía normal
# o, si tu usuario no está en el grupo `docker`:
# podman run -d --name finance-os-backend-db \
#   -e POSTGRES_USER=finance_os -e POSTGRES_PASSWORD=finance_os_dev -e POSTGRES_DB=finance_os \
#   -e TZ=America/Bogota -p 5432:5432 \
#   -v finance_os_pgdata:/var/lib/postgresql/data \
#   -v "$PWD/docker/init-test-db.sql:/docker-entrypoint-initdb.d/10-init-test-db.sql:ro" \
#   postgres:17-alpine

# 4. Migraciones
bun run db:migrate

# 5. Servidor en modo watch
bun run dev
```

La API queda en `http://localhost:4000/api/v1`.

La plantilla de entorno se llama `env.example`, sin punto inicial, y se copia a `.env`;
`.env` está en `.gitignore` y nunca se versiona.

Se usa la imagen de PostgreSQL 17 porque la imagen oficial de PostgreSQL 18 movió la ruta
por defecto de `PGDATA`, y el volumen declarado en `docker-compose.yml` apuntaría a un
directorio equivocado.

El contenedor ejecuta `docker/init-test-db.sql` la primera vez que se crea el volumen, y
con eso aparece la base `finance_os_test` que usa la suite.

## Variables de entorno

Se validan al arrancar con valibot (`src/config/env.ts`): si falta una obligatoria o tiene
un valor fuera de rango, el proceso no inicia y muestra todos los errores juntos.

| Variable | Obligatoria | Por defecto | Descripción |
| --- | --- | --- | --- |
| `NODE_ENV` | no | `development` | `development`, `test` o `production`. En producción la cookie se marca `Secure`. |
| `PORT` | no | `4000` | Puerto HTTP. |
| `DATABASE_URL` | sí | — | Cadena de conexión PostgreSQL. |
| `TEST_DATABASE_URL` | solo tests | — | Base que usa la suite; `tests/setup.ts` la prefiere sobre `DATABASE_URL`. |
| `CORS_ORIGIN` | no | `http://localhost:3000` | Origen exacto del frontend, con credenciales. |
| `SESSION_COOKIE_NAME` | no | `fos_session` | Nombre de la cookie de sesión. |
| `SESSION_TTL_DAYS` | no | `30` | Vida de la sesión, en días (1–365). |
| `BCRYPT_COST` | no | `12` | Coste de bcrypt (10–15). |
| `THROTTLE_TTL_SECONDS` | no | `60` | Ventana de conteo del rate limiting. |
| `THROTTLE_GLOBAL_LIMIT` | no | `100` | Peticiones por ventana en rutas sin perfil propio. |
| `THROTTLE_AUTH_LIMIT` | no | `10` | Peticiones por ventana en login, logout y me. |
| `THROTTLE_REGISTER_LIMIT` | no | `5` | Peticiones por ventana en registro. |

## Scripts

| Comando | Qué hace |
| --- | --- |
| `bun run dev` | Servidor en modo watch. |
| `bun run build` | Compila a `dist/` con `tsc`. |
| `bun run start:prod` | Ejecuta `dist/main.js`. |
| `bun run typecheck` | `tsc --noEmit`. |
| `bun run lint` | `biome check`. |
| `bun run format` | `biome check --write`. |
| `bun run test` | Suite completa de Vitest. |
| `bun run test:watch` | Vitest en watch. |
| `bun run db:generate` | Genera una migración desde el esquema Drizzle. |
| `bun run db:migrate` | Aplica las migraciones pendientes. |
| `bun run db:studio` | Drizzle Studio. |
| `bun run db:up` / `bun run db:down` | Levanta o baja el PostgreSQL de Compose. |

## API

Prefijo: `/api/v1`. Todas las respuestas son JSON, salvo `204` en el logout.

### POST /api/v1/auth/register

Crea el usuario, su espacio de trabajo privado con rol `OWNER` y la membresía, en una sola
transacción. Abre sesión de inmediato.

```bash
curl -i -c cookies.txt -X POST http://localhost:4000/api/v1/auth/register \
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
  bytes y una contraseña más larga no podría verificarse como se escribió.
- Errores: `400 VALIDATION_ERROR` con `fields`, `409 EMAIL_TAKEN`, `429 TOO_MANY_REQUESTS`.

### POST /api/v1/auth/login

```bash
curl -i -c cookies.txt -X POST http://localhost:4000/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"ana@example.com","password":"clave-segura-123"}'
```

`200 OK`, misma forma que el registro, más la cookie de sesión.

- Errores: `400 VALIDATION_ERROR`, `401 INVALID_CREDENTIALS`, `429 TOO_MANY_REQUESTS`.
- `INVALID_CREDENTIALS` es idéntico para correo inexistente y contraseña incorrecta, y el
  tiempo de respuesta se iguala con un hash señuelo. No se puede saber si una cuenta existe.

### POST /api/v1/auth/logout

```bash
curl -i -b cookies.txt -c cookies.txt -X POST http://localhost:4000/api/v1/auth/logout
```

`204 No Content`. La sesión se marca como revocada en base y la cookie se borra. Requiere
sesión válida: `401 UNAUTHENTICATED` si no la hay.

### GET /api/v1/auth/me

```bash
curl -i -b cookies.txt http://localhost:4000/api/v1/auth/me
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
- **Fuerza bruta**: throttling con perfiles separados (registro más estricto que login), y
  `trust proxy` configurado para que detrás de un proxy el límite se cuente por cliente real.
- **Validación**: siempre en el servidor con valibot; el cliente no define la forma de los
  datos ni el identificador de workspace.
- **Aislamiento**: cada usuario recibe su propio workspace con rol `OWNER`; el registro crea
  usuario, workspace y membresía en una transacción.
- Detalle y pendientes en [`docs/SECURITY.md`](docs/SECURITY.md).

## Estructura

```text
src/
├── main.ts                     Arranque: NestFactory, prefijo, escucha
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
│   ├── migrate.ts              Script de migración
│   └── errors.ts               Detección de violación de unicidad
├── common/
│   ├── pipes/                  ValibotValidationPipe
│   ├── filters/                ApiExceptionFilter
│   ├── http/                   Metadato de perfil de rate limiting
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
├── auth.spec.ts                14 tests de integración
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

```bash
bun run test
```

14 tests de integración en `tests/auth.spec.ts`, ejecutados contra PostgreSQL real, no
contra mocks:

- Registro: crea usuario, workspace y membresía `OWNER`; hash bcrypt de coste 12; emite
  cookie con los atributos esperados.
- Registro: duplicado con distinto uso de mayúsculas responde `409` y no deja registros
  nuevos.
- Registro: datos inválidos responden `400` con `fields` y no crean usuarios.
- Contraseñas: se rechazan más de 72 bytes y se acepta exactamente 72.
- Contraseñas multibyte: el límite cuenta bytes UTF-8, no caracteres; 40 caracteres
  acentuados (80 bytes) se rechazan y 36 (72 bytes) se aceptan.
- Login: credenciales válidas abren una sesión nueva; el correo se normaliza.
- Login: contraseña incorrecta y correo inexistente devuelven la misma respuesta `401`.
- `me`: devuelve la identidad con cookie válida; rechaza sin cookie y con token inventado.
- Logout: revoca la sesión, borra la cookie y deja de autenticar.
- Rate limiting: con límite 3, el cuarto intento de login responde `429`.

La base de test se trunca entre casos y los archivos corren en serie
(`fileParallelism: false`) porque comparten la misma base.

## Decisiones y desviaciones respecto a `../financesOS.md`

La especificación de producto describe un frontend y un backend en el mismo proyecto
Next.js. Este repositorio es un servicio aparte. Las diferencias son deliberadas y están
registradas en `odd/tasks/backend-auth-slice.md`:

| Especificación | Implementado | Motivo |
| --- | --- | --- |
| §3: Route Handlers de Next.js | NestJS 12 standalone | Decisión del usuario. Separa el backend del framework de UI y evita arrastrar render y RSC a una API. |
| §3: Auth.js | Módulo de sesiones propio | Auth.js está pensado para integrarse con Next.js; el servicio necesita sesiones de servidor revocables y control total del flujo. |
| §11: Argon2id | bcrypt con coste 12 | Decisión del usuario. Se mitiga con coste 12 y rechazo de contraseñas de más de 72 bytes. Volver a Argon2id es reemplazar el provider de hashing. |
| §3 y §8: Zod | valibot 1.6 | Decisión del usuario, y coincide con la librería que ya usa el frontend `finance-os`. |
| §3: Vitest | Vitest 5 | Sin cambios: se mantiene lo pedido. |

## Próximos pasos

1. Verificación de correo y recuperación de contraseña.
2. Endurecimiento de sesiones: rotación de token, listado y cierre de sesiones activas.
3. Módulos financieros en el orden de fases de la especificación: cuentas, categorías, libro
   contable de doble entrada, transacciones.
4. Documentación de API y arquitectura a medida que crezcan los módulos.
