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
| Módulos | ESM nativo: `"type": "module"` en `package.json` y `module: NodeNext` en `tsconfig.json` |
| Arquitectura | Clean Architecture por módulo: dominio, aplicación, infraestructura, presentación |
| Validación | valibot 1.6 |
| ORM | Drizzle ORM + drizzle-kit (Prisma está prohibido) |
| Base de datos | PostgreSQL en Supabase (pooler Supavisor) |
| Rate limiting | Guarda propia con perfiles por ruta y contadores en Upstash Redis |
| Contraseñas | bcrypt (coste 12) |
| Sesiones | Token opaco en cookie `HttpOnly` + SHA-256 en base |
| Endurecimiento HTTP | `helmet`, `cookie-parser`, CORS con credenciales |
| Testing | Vitest + `@nestjs/testing` + supertest, y tests de dominio sin framework |
| Lint y formato | Biome |
| Despliegue | Vercel Functions (Fluid compute) |

## Arquitectura

Clean Architecture por módulo. La regla de dependencia apunta siempre hacia adentro:

```text
presentation ─┐
              ├──> application ──> domain
infrastructure┘
```

- **`domain`**: entidades, value objects, errores de negocio y **puertos** (interfaces de
  repositorio, hasher, tokens, reloj). No importa NestJS, Drizzle, HTTP ni valibot. Se
  prueba sin base de datos y sin servidor.
- **`application`**: casos de uso y DTOs. Depende solo del dominio y de los puertos
  compartidos. Tampoco conoce NestJS: el módulo los construye con `useFactory`.
- **`infrastructure`**: adaptadores concretos. Drizzle para persistencia, bcrypt para
  contraseñas, `node:crypto` para tokens e identificadores, Upstash para el contador de
  rate limiting.
- **`presentation`**: controlador, esquemas valibot, guarda de sesión, decoradores y el
  mapeo al sobre de respuesta.
- **`shared`**: lo que no pertenece a un módulo — `DomainError`, puertos transversales
  (`Clock`, `IdGenerator`), configuración, base de datos, sobre de respuesta y filtro de
  errores.

El dominio declara puertos y la infraestructura los implementa; el módulo del módulo
(`auth.module.ts`) es la raíz de composición que los une. La transacción del registro es
responsabilidad del adaptador: el puerto `createOwnerAccount` es atómico por contrato, así
que ningún caso de uso conoce transacciones ni SQL.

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
`.env` está en `.gitignore` y nunca se versiona. Los valores con `<...>` son plantillas: el
arranque falla si no los reemplazas, para que nadie despliegue con una configuración falsa.

## Documentación interactiva (Swagger)

Con `SWAGGER_ENABLED` activo (por defecto fuera de `production`), la documentación OpenAPI queda disponible en:

- **Swagger UI**: `/docs` (por ejemplo, `http://localhost:4000/docs` con `bun run dev` o `http://localhost:3000/docs` con `vercel dev`).
- **Especificación OpenAPI JSON**: `/docs-json` (y YAML en `/docs-yaml`).

En Vercel Preview (`develop`), define `SWAGGER_ENABLED=true` en las variables del entorno Preview si quieres exponer `/docs` en las vistas previas manteniendo `production` desactivado por defecto.

Para probar los endpoints protegidos (`GET /api/v1/auth/me` y `POST /api/v1/auth/logout`) desde Swagger UI, ejecuta primero `POST /api/v1/auth/register` o `POST /api/v1/auth/login` con **Try it out**: el navegador guarda la cookie `HttpOnly` de sesión automáticamente y la envía en las peticiones siguientes.

## Despliegue en Vercel

Vercel detecta NestJS sin configuración: busca un entrypoint llamado `src/main.ts`,
empaqueta la aplicación como una sola Vercel Function y le inyecta `process.env.PORT`. Por
eso no hay `vercel.json` ni wrapper `api/index.ts`: `src/main.ts` es el entrypoint.

```bash
# 1. Variables de entorno del proyecto en Vercel (Project Settings > Environment Variables).
#    Se configuran por ámbito: Production con la base de producción, Preview con la de
#    desarrollo. La aplicación solo necesita la cadena pooled:
#    DATABASE_URL, DB_SSL=require, DB_POOL_MAX=1,
#    CORS_ORIGIN, SESSION_COOKIE_NAME, SESSION_TTL_DAYS, BCRYPT_COST,
#    THROTTLE_*, UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN

# 2. Migraciones: las aplica `cd.yml` en cada push, con el secreto directo de cada entorno.
#    Nunca se ejecutan desde la función.

# 3. Despliegue: automático al hacer push, porque `production` es la rama de producción del
#    proyecto en Vercel. `vercel deploy --prod` solo hace falta para redesplegar a mano el
#    mismo commit.
```

`CORS_ORIGIN` debe ser el dominio exacto del frontend, sin barra final. La cookie se marca
`Secure` automáticamente cuando `NODE_ENV=production`, así que el dominio tiene que servirse
por HTTPS (Vercel lo hace).

## Integración y despliegue continuos

```text
pull request      ──> CI: lint, tipos, migraciones, tests, build   +   Vercel: vista previa
push a develop    ──> CD: migrar la base de desarrollo               +   Vercel: Preview Deployment
push a production ──> CD: migrar la base de producción   (en paralelo)   Vercel: Production Deployment
```

Todo vive en `.github/workflows/`: `ci.yml` y `cd.yml`. **Vercel despliega** por su
integración de Git; Actions verifica y migra, nada más. La rama de producción de este
repositorio es `production`, y los disparadores `push` nombran las dos ramas reales.

### CI

Se ejecuta en cada `pull_request` y en cada push a `production` o `develop`:

| Paso | Comando |
| --- | --- |
| Instalación reproducible | `bun install --frozen-lockfile` |
| Formato y lint | `bun run lint` |
| Tipos | `bun run typecheck` |
| Migraciones | `bun run db:migrate` |
| Tests | `bun run test` |
| Build | `bun run build` |

Los tests corren contra un **PostgreSQL de servicio del runner**, no contra Supabase: el
pipeline no necesita ninguna credencial ni servicio externo. Las bases de datos del runner
existen solo durante el job.

### CD

`cd.yml` **solo aplica migraciones**. El despliegue lo hace Vercel por su integración de Git,
y el workflow no tiene ninguna credencial de Vercel: no puede desplegar ni por error.

| Push a | Job | Entorno de GitHub | Variable que lee el código |
| --- | --- | --- | --- |
| `develop` | Migrar desarrollo | `development` | `TEST_DIRECT_DATABASE_URL` |
| `production` | Migrar producción | `production` | `DIRECT_DATABASE_URL` |

**Consecuencia que hay que asumir:** Vercel despliega al recibir el push, en paralelo a la
migración, así que durante segundos o minutos el código nuevo atiende contra el esquema
viejo (o el viejo contra el nuevo, si la migración gana la carrera). Por eso las migraciones
deben ser **compatibles hacia atrás**, con el patrón *expandir y contraer*: añadir columnas o
tablas y dejar de usar las viejas en un despliegue, eliminarlas en el siguiente. Nunca
renombrar ni borrar en el mismo despliegue que cambia el código.

Para un cambio destructivo, el orden seguro es a mano y sin carrera:

```bash
gh workflow run cd.yml --ref production   # aplica la migración primero
# con el esquema ya migrado y el código anterior aún compatible, fusionas a production
```

Cada job está atado a su rama por la *deployment branch policy* del entorno: uno que intente
usar `production` desde otra rama no recibe el secreto y falla. `workflow_dispatch` permite
relanzar a mano, pero solo desde la rama correcta.

**Las migraciones deben ser compatibles hacia atrás.** Vercel despliega al recibir el push,
en paralelo con la migración, así que durante segundos o minutos el código nuevo atiende
contra el esquema viejo. Se resuelve con el patrón *expandir y contraer*: añadir columnas o
tablas y dejar de usar las viejas en un despliegue, eliminarlas en el siguiente. Nunca
renombrar ni borrar en el mismo despliegue que cambia el código.

### Secretos necesarios

Todos son de **entorno**, y las dos cadenas de base de datos son **directas** (puerto 5432):
las migraciones necesitan una sesión estable, y el pooler en modo *transaction* (6543) no la
offrece.

| Secreto | Entorno | Rama permitida | Contenido |
| --- | --- | --- | --- |
| `DEVELOPMENT_DIRECT_DATABASE_URL` | `development` | `develop` | Conexión directa de la base de **desarrollo** |
| `PRODUCTION_DIRECT_DATABASE_URL` | `production` | `production` | Conexión directa de la base de **producción** |

**No hay secretos de Vercel en GitHub**: el despliegue es de Vercel y sus variables viven en
su panel. Un secreto de entorno no queda atado a una rama por su nombre; lo que lo ata es la
*deployment branch policy* de ese entorno.

**Crea los entornos desde Settings → Environments**, que es donde se ven y se ajustan las
reglas de protección. Si usas la CLI, hazlo solo sobre entornos **nuevos**: la API `PUT`
reemplaza la configuración de protección completa, así que ejecutarla sobre uno que ya tiene
aprobaciones o ramas permitidas las borra.

```bash
# Solo para un entorno que todavía no existe.
gh api -X PUT repos/{owner}/{repo}/environments/development \
  --input - <<'JSON'
{ "deployment_branch_policy": { "protected_branches": false, "custom_branch_policies": true } }
JSON
gh api -X POST repos/{owner}/{repo}/environments/development/deployment-branch-policies \
  -f name=develop -f type=branch
gh secret set DEVELOPMENT_DIRECT_DATABASE_URL --env development
```

Repite con `production` y la rama `production`.

Comprobación:

```bash
gh secret list --env development
gh api repos/{owner}/{repo}/environments/production/deployment-branch-policies \
  --jq '.branch_policies[].name'
```

### Ámbitos de entorno en Vercel

Vercel define `NODE_ENV=production` **también en las vistas previas**, pero la aplicación
elige la cadena por **ámbito**, no por `NODE_ENV`: lo que decide qué base se usa es qué
variable tiene cargada ese ámbito.

| Ámbito de Vercel | Ramas | `DATABASE_URL` (pooled) |
| --- | --- | --- |
| Production | `production` | Base de **producción** |
| Preview | `develop` y `feat/*` | Base de **desarrollo**. Si no, una vista previa escribiría en producción |
| Development | `vercel dev` | `TEST_DATABASE_URL`, porque ahí `NODE_ENV=development` |

Las conexiones **directas** no van en Vercel: solo las usa la ruta de migraciones, que corre
en GitHub. Una copia menos del credencial más potente.

Solo `production` genera un *Production Deployment*; para eso el proyecto debe tener
`production` como **rama de producción** en Vercel. Todo lo demás es Preview y comparte el
mismo juego de variables, así que la preview de una feature escribe en la base de
desarrollo. Para una URL estable de `develop` existe el *branch domain* del proyecto.

### Quién despliega

Vercel, por su integración de Git, y solo Vercel. `cd.yml` aplica migraciones y termina: no
tiene credenciales de Vercel, así que no puede desplegar nada.

- **Preview**: en cada push a `develop` y en cada PR, si la integración de Git del proyecto
  está activa en Vercel.
- **Production**: en cada push a `production`.

El orden entre migración y despliegue **no lo controla el repositorio**: los dos corren en
paralelo. Lo que lo hace inocuo es la regla de expandir y contraer de la sección anterior, y
el procedimiento manual para los cambios destructivos.

### Qué cambia en serverless

| Tema | Decisión y motivo |
| --- | --- |
| Formato de módulo | NestJS 12 es ESM puro: ya no publica CommonJS. El proyecto compila con `"type": "module"` y `module: NodeNext`, y todo import relativo lleva su `.js`. Si se compila a CommonJS, Vercel falla al cargar la función con `ERR_REQUIRE_ESM` antes de que Nest arranque. |
| Conexiones | `DB_POOL_MAX=1` por instancia y cadena *pooled*. El pooler multiplexa; el pool local solo cubre la concurrencia de una instancia. |
| Prepared statements | `prepare: false` obligatorio: los poolers en modo transacción rechazan los prepared statements de `postgres.js` con `prepared statement "s0" already exists`. |
| Rate limiting | Un contador en memoria cuenta por instancia y se reinicia en cada cold start. Con Upstash los límites son compartidos, y en producción el arranque falla si falta. |
| Migraciones | Se ejecutan fuera de la función, contra la conexión directa. Drizzle necesita una sesión estable. |
| `bcrypt` | Es un módulo nativo. El binario precompilado para linux-x64 se carga en el primer despliegue; si un día falla, el reemplazo es `@node-rs/bcrypt` sin tocar el código de negocio. |
| Duración | Hobby permite 300 s por invocación; el registro y el login están muy por debajo. |

## Base de datos por entorno

Hay una base de producción y otra de desarrollo y test. La aplicación decide cuál usar
**por `NODE_ENV`**, con una única fuente de verdad
(`src/shared/infrastructure/database/connection-target.ts`) que comparten la app y las
migraciones, para que no puedan apuntar a bases distintas.

| `NODE_ENV` | Conexión de la aplicación | Conexión para migrar |
| --- | --- | --- |
| `production` | `DATABASE_URL` | `DIRECT_DATABASE_URL` → `DATABASE_URL` |
| `development` | `TEST_DATABASE_URL` → `TEST_DIRECT_DATABASE_URL` | `TEST_DIRECT_DATABASE_URL` → `TEST_DATABASE_URL` |
| `test` | `TEST_DATABASE_URL` → `TEST_DIRECT_DATABASE_URL` | `TEST_DIRECT_DATABASE_URL` → `TEST_DATABASE_URL` |

Fuera de producción no hay presión de conexiones, así que **basta una sola cadena**: si no
defines `TEST_DATABASE_URL`, la aplicación usa `TEST_DIRECT_DATABASE_URL` para todo. En
producción no hay respaldo: sin `DATABASE_URL` no arranca.

La regla es deliberadamente asimétrica:

- Fuera de producción la aplicación **ignora** `DATABASE_URL` aunque exista, así que un
  `bun run dev` no puede escribir en la base de producción ni por descuido.
- Sin `NODE_ENV`, se asume desarrollo: nunca se elige producción por omisión.
- En producción el arranque falla si falta `DATABASE_URL`; fuera de producción falla si no
  hay ninguna cadena de desarrollo y test. Un despliegue mal configurado no arranca en vez de
  apuntar a la base equivocada.

Migrar sigue la misma regla, así que el entorno se declara explícitamente:

```bash
bun run db:migrate                           # desarrollo y test
NODE_ENV=production bun run db:migrate        # producción
```

## Cómo cambiar de ambiente

No se cambia código ni se comentan líneas: `NODE_ENV` elige la configuración y el arranque
valida que la base de ese entorno exista. Lo que cambias son las variables.

### Quién define `NODE_ENV`

| Dónde | `NODE_ENV` | Quién lo pone |
| --- | --- | --- |
| `bun run dev` | `development` | La plantilla de entorno, o el valor por defecto |
| `vercel dev` | `development` | La CLI de Vercel |
| `bun run test` | `test` | `tests/setup.ts`, automáticamente |
| Vercel Production y Preview | `production` | La plataforma |
| `NODE_ENV=production bun run db:migrate` | `production` | Tú, al migrar |

### Qué cambia con cada valor

| | `development` / `test` | `production` |
| --- | --- | --- |
| Base de datos | La de desarrollo y test | La de producción |
| Cookie de sesión | Sin `Secure` (funciona sobre `http://localhost`) | Con `Secure` (exige HTTPS) |
| Upstash Redis | Opcional: si falta, el contador vive en memoria | Obligatorio: sin él el arranque falla |

### Los cuatro escenarios

**1. Trabajar en local.** Una sola cadena basta:

```bash
# .env
NODE_ENV=development
TEST_DIRECT_DATABASE_URL=postgresql://.../postgres
DB_SSL=require            # disable si es un PostgreSQL local
```

```bash
bun run dev               # arranca contra la base de desarrollo
```

**2. Correr los tests.** No configuras nada más: el runner pone `NODE_ENV=test` y la suite
migra la base de test por su cuenta.

```bash
bun run test
```

**3. Migrar.** El entorno se declara:

```bash
bun run db:migrate                            # base de desarrollo
NODE_ENV=production bun run db:migrate         # base de producción
```

**4. Comprobar producción en local.** Necesitas la base de producción y Upstash, y la cookie
pasa a `Secure`, así que sobre `http://` el navegador la descarta: usa `curl` o sirve HTTPS.

```bash
NODE_ENV=production DATABASE_URL="postgresql://.../postgres"   UPSTASH_REDIS_REST_URL="https://...upstash.io" UPSTASH_REDIS_REST_TOKEN="..."   bun run start:prod
```

## Cuando algo falla en el despliegue

`bun run doctor` revisa en orden lo que un 500 esconde y dice cuál es. Sin argumentos usa
el entorno local; para revisar producción se ejecuta con la configuración de producción:

```bash
bun run doctor

NODE_ENV=production \
  DIRECT_DATABASE_URL="postgresql://...:5432/postgres" \
  DATABASE_URL="postgresql://...:6543/postgres" \
  UPSTASH_REDIS_REST_URL="https://....upstash.io" UPSTASH_REDIS_REST_TOKEN="..." \
  bun run doctor
```

Comprueba configuración, conexión, columnas del esquema, carga de bcrypt y respuesta de
Upstash, y termina con código distinto de cero si algo falla.

Un 500 en producción suele ser una de estas dos cosas, y se distinguen en un segundo:

| Síntoma | Causa | Arreglo |
| --- | --- | --- |
| `ERR_REQUIRE_ESM` al invocar cualquier ruta: el log nombra `@nestjs/common/index.js` | La función se cargó como CommonJS contra un paquete que solo existe como ESM | El proyecto debe seguir en ESM: `"type": "module"` en `package.json` y `module: NodeNext` en `tsconfig.json`, con `.js` en los imports relativos |
| El build falla con `[NODE_TYPESCRIPT_ERROR] ... TS2349 ... helmet/index ... has no call signatures` | El chequeo de tipos del builder de Vercel resuelve la variante CommonJS de las declaraciones duales de `helmet` y ve el módulo como no invocable; tu `tsc` resuelve la variante ESM y no lo detecta | `src/app.setup.ts` fija la firma del middleware en un solo punto. La salida fácil — saltar el chequeo de tipos con `buildCommand` — apaga el control para todo el proyecto; no se usa |
| `register` y `login` dan 500, pero `GET /auth/me` responde 401 | La base de producción no tiene esquema: `/auth/me` sin cookie falla antes de tocar la base | `NODE_ENV=production bun run db:migrate` |
| Todo da 500, incluido `GET /auth/me` | El arranque falla: falta alguna variable en el ámbito de Vercel | Leer los Runtime Logs y completar las variables |

El error real está en Vercel → Deployments → Functions → Runtime Logs. El filtro de errores
registra el stack completo en el log y devuelve al cliente un mensaje genérico, así que la
respuesta del 500 no dice la causa, pero el log sí.

### En Vercel

Cada ámbito tiene sus propias variables y se configuran una vez en el panel:

| Ámbito | `NODE_ENV` real | Variables |
| --- | --- | --- |
| Production | `production` | `DATABASE_URL` de producción |
| Preview | `production` | Las de **desarrollo**: una vista previa no debe escribir en producción |
| Development | `development` | `TEST_DATABASE_URL` o `TEST_DIRECT_DATABASE_URL` |

Nada de esto se versiona: las credenciales viven en `.env` en local, en el panel de Vercel
para los despliegues y en GitHub Actions para migrar producción.

## Variables de entorno

Se validan al arrancar con valibot (`src/shared/infrastructure/config/env.ts`): si falta una
obligatoria, tiene un valor fuera de rango o conserva una plantilla `<...>`, el proceso no
inicia y muestra todos los errores juntos, nombrando la variable.

| Variable | Obligatoria | Por defecto | Descripción |
| --- | --- | --- | --- |
| `NODE_ENV` | no | `development` | `development`, `test` o `production`. En producción la cookie se marca `Secure`. |
| `PORT` | no | `4000` | Puerto HTTP. En Vercel lo inyecta la plataforma. |
| `DATABASE_URL` | en producción | — | Cadena *pooled* de la base de **producción**. Solo se usa con `NODE_ENV=production`. |
| `DIRECT_DATABASE_URL` | en producción | usa `DATABASE_URL` | Conexión directa de producción, solo para migraciones (puerto 5432). |
| `TEST_DATABASE_URL` | una de las dos fuera de producción | — | Cadena *pooled* de la base de **desarrollo y test**. |
| `TEST_DIRECT_DATABASE_URL` | una de las dos fuera de producción | — | Conexión directa de desarrollo y test. También sirve como conexión de la aplicación si no defines `TEST_DATABASE_URL`. |
| `DB_SSL` | no | `require` | `require` para Supabase; `disable` solo si usas un PostgreSQL local sin TLS. |
| `DB_POOL_MAX` | no | `1` | Conexiones por instancia (1–20). |
| `CORS_ORIGIN` | no | `http://localhost:3000` | Origen exacto del frontend, con credenciales. |
| `SESSION_COOKIE_NAME` | no | `fos_session` | Nombre de la cookie de sesión. |
| `SESSION_TTL_DAYS` | no | `30` | Vida de la sesión, en días (1–365). |
| `SESSION_ROTATION_GRACE_SECONDS` | no | `60` | Ventana en la que un token recién rotado no se trata como robo (carreras del navegador). |
| `BCRYPT_COST` | no | `12` | Coste de bcrypt (10–15). |
| `THROTTLE_TTL_SECONDS` | no | `60` | Ventana de conteo del rate limiting. |
| `THROTTLE_GLOBAL_LIMIT` | no | `100` | Cupo por ventana en rutas sin perfil propio. |
| `THROTTLE_AUTH_LIMIT` | no | `10` | Cupo por ventana en login, logout y me. |
| `THROTTLE_REGISTER_LIMIT` | no | `5` | Cupo por ventana en registro. |
| `UPSTASH_REDIS_REST_URL` | en producción | — | Endpoint REST de Upstash. Dejarlo vacío fuerza el contador en memoria. |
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
| `bun run doctor` | Diagnóstico del despliegue: entorno, base de datos, esquema, bcrypt y Upstash. |

## Contrato de respuesta

Todas las respuestas con contenido comparten el mismo sobre. Un interceptor global lo
construye; ningún controlador lo repite.

**Éxito**

```json
{
  "status": "success",
  "data": { "…": "…" },
  "message": "Cuenta creada correctamente"
}
```

**Error**

```json
{
  "status": "error",
  "data": null,
  "message": "La solicitud contiene datos inválidos.",
  "errors": {
    "code": "VALIDATION_ERROR",
    "fields": { "email": ["El correo no tiene un formato válido."] }
  }
}
```

- `status` es el discriminador: el cliente ramifica por él, no por el texto.
- `errors.code` es estable y legible por máquina; `errors.fields` trae el detalle por campo
  y es `null` cuando no aplica.
- `message` es texto en español: el producto es en español.
- Las respuestas `204` (logout) no llevan cuerpo, así que no llevan sobre.

| `errors.code` | HTTP | Cuándo |
| --- | --- | --- |
| `VALIDATION_ERROR` | 400 | El cuerpo no cumple el esquema valibot. |
| `INVALID_EMAIL` | 400 | El correo no tiene formato válido (invariante de dominio). |
| `WEAK_PASSWORD` | 400 | La contraseña no cumple la política mínima. |
| `UNAUTHENTICATED` | 401 | No hay sesión válida: cookie ausente, token inexistente, expirado o revocado. |
| `INVALID_CREDENTIALS` | 401 | Correo o contraseña incorrectos. |
| `SESSION_REUSED` | 401 | Se presentó un token que ya había sido reemplazado: se revocaron todas las sesiones del usuario. |
| `EMAIL_TAKEN` | 409 | El correo ya está registrado. |
| `TOO_MANY_REQUESTS` | 429 | Se superó el cupo de la ventana. |
| `INTERNAL_ERROR` | 500 | Error no controlado; el detalle solo queda en el log del servidor. |

## API

Prefijo: `/api/v1`.

### POST /api/v1/auth/register

Crea el usuario, su espacio de trabajo privado con rol `OWNER` y la membresía, en una sola
transacción. Abre sesión de inmediato.

```bash
curl -i -c cookies.txt -X POST http://localhost:3000/api/v1/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"email":"ana@example.com","password":"clave-segura-123","displayName":"Ana Pérez"}'
```

`201 Created`, cookie de sesión y este `data`:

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
- Errores: `400 VALIDATION_ERROR`, `409 EMAIL_TAKEN`, `429 TOO_MANY_REQUESTS`.

### POST /api/v1/auth/login

```bash
curl -i -c cookies.txt -X POST http://localhost:3000/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"ana@example.com","password":"clave-segura-123"}'
```

`200 OK`, misma forma de `data` que el registro, más la cookie de sesión.

- Errores: `400 VALIDATION_ERROR`, `401 INVALID_CREDENTIALS`, `429 TOO_MANY_REQUESTS`.
- `INVALID_CREDENTIALS` es idéntico para correo inexistente, correo con formato inválido y
  contraseña incorrecta, y el tiempo de respuesta se iguala con un hash señuelo. No se puede
  saber si una cuenta existe.

### POST /api/v1/auth/logout

```bash
curl -i -b cookies.txt -c cookies.txt -X POST http://localhost:3000/api/v1/auth/logout
```

`204 No Content`, sin cuerpo. La sesión se marca como revocada en base y la cookie se borra.
Requiere sesión válida: `401 UNAUTHENTICATED` si no la hay.

### GET /api/v1/auth/me

```bash
curl -i -b cookies.txt http://localhost:3000/api/v1/auth/me
```

`200 OK` con el sobre completo; `data` es `{ user, workspace }`:

```json
{
  "status": "success",
  "data": {
    "user": { "id": "…", "email": "ana@example.com", "displayName": "Ana Pérez", "createdAt": "…" },
    "workspace": { "id": "…", "name": "Espacio de Ana Pérez", "role": "OWNER" }
  },
  "message": "Sesión activa"
}
```

`401 UNAUTHENTICATED` si falta la cookie, si el token no existe, si la sesión expiró o si
fue revocada.

## Seguridad

- **Contraseñas**: bcrypt con coste 12, sin excepciones. El hash nunca sale de la base.
- **Sesiones**: token aleatorio de 32 bytes; la base guarda solo su SHA-256. Expiración y
  revocación se comprueban en cada petición, no solo al emitir.
- **Rotación de token**: al volver a autenticarse, la sesión anterior se revoca y se enlaza
  con la nueva. Si un token ya reemplazado se presenta fuera de la ventana de gracia, se
  interpreta como robo y se revocan todas las sesiones del usuario (`SESSION_REUSED`).
- **Cookies**: `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` cuando `NODE_ENV=production`,
  y expiración alineada con `SESSION_TTL_DAYS`.
- **Enumeración de cuentas**: mismo cuerpo y mismo tiempo de respuesta para correo
  inexistente, correo mal formado y contraseña errónea.
- **Fuerza bruta**: guarda propia con perfiles por ruta (registro más estricto que login) y
  contadores compartidos en Upstash; `trust proxy` para contar por cliente real detrás de
  Vercel.
- **Validación**: siempre en el servidor con valibot; el cliente no define la forma de los
  datos ni el identificador de workspace.
- **Aislamiento**: cada usuario recibe su propio workspace con rol `OWNER`; el registro crea
  usuario, workspace y membresía en una transacción.
- Detalle y pendientes en [`docs/SECURITY.md`](docs/SECURITY.md).

## Estructura

```text
src/
├── main.ts                        Entrypoint que detecta Vercel
├── app.module.ts                  Módulos: configuración, base, auth, guarda de límites
├── app.setup.ts                   Pipeline HTTP compartido con los tests
├── shared/
│   ├── domain/                    DomainError
│   ├── application/
│   │   ├── ports/                 Clock, IdGenerator
│   │   └── rate-limit.ts          Puerto y perfiles del contador de peticiones
│   ├── infrastructure/
│   │   ├── config/                env.ts (valibot), AppConfig, ConfigModule
│   │   ├── database/              esquema Drizzle, migraciones, provider y errores
│   │   ├── ids/, clock/           Adaptadores de node:crypto y reloj del sistema
│   │   └── throttling/            Contador en memoria y en Redis + provider
│   └── presentation/http/
│       ├── envelope/              Sobre de respuesta, interceptor, filtro y mapper de errores
│       ├── pipes/                 ValibotValidationPipe
│       ├── guards/                RateLimitGuard
│       ├── decorators/            RateLimitProfile
│       └── valibot/               Aplanado de errores por campo
└── modules/auth/
    ├── domain/
    │   ├── entities/              User, Session, Workspace y roles
    │   ├── value-objects/         Email, DisplayName, PasswordPolicy
    │   ├── errors/                Errores de negocio con `code`
    │   └── ports/                 Repositorios, PasswordHasher, SessionTokenService
    ├── application/
    │   ├── dto/                   Entradas y salidas de los casos de uso
    │   ├── services/              SessionIssuer
    │   └── use-cases/             RegisterUser, Login, Logout, GetCurrentUser
    ├── infrastructure/
    │   ├── persistence/           Repositorios Drizzle
    │   └── security/              BcryptPasswordHasher, CryptoSessionTokenService
    ├── presentation/http/         Controlador, esquemas valibot, guarda, decoradores
    └── auth.module.ts             Raíz de composición: puertos → adaptadores, casos de uso
tests/
├── auth.spec.ts                   16 tests de la API por HTTP
├── env.spec.ts                    10 tests de validación del entorno
├── env-template.spec.ts           2 tests: la plantilla cubre el esquema
├── connection-target.spec.ts      7 tests de resolución de conexión por entorno
├── rate-limit.spec.ts             7 tests de los contadores
├── domain/auth-domain.spec.ts     11 tests de dominio, sin framework ni base de datos
├── application/auth-use-cases.spec.ts  11 tests de casos de uso con dobles en memoria
├── global-setup.ts                Migra y verifica el esquema antes de la suite
├── helpers/test-app.ts            Arranque de la app contra la base de test
└── setup.ts                       Entorno de la suite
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

La suite corre contra PostgreSQL real para la capa HTTP, y sin framework para dominio y
casos de uso. Antes de ejecutar nada, `tests/global-setup.ts` aplica las migraciones con
`drizzle-kit migrate` (la misma ruta que producción) y verifica que existan las columnas que
los tests necesitan: si el esquema está viejo, falla con un mensaje que lo dice.

```bash
export TEST_DATABASE_URL="postgresql://.../postgres"   # base o rama de test
export DB_SSL=require                                   # disable si es un PostgreSQL local
bun run test
```

64 tests en siete archivos:

- **API** (`auth.spec.ts`, 16): sobre de éxito y de error; registro con workspace y membresía
  `OWNER`; hash bcrypt de coste 12; cookie con sus atributos; duplicado con distinto uso de
  mayúsculas → `409` sin registros nuevos; validación → `400` con `errors.fields`;
  contraseñas de 72 bytes aceptadas y de 73 rechazadas, contando bytes UTF-8; login válido e
  inválido; correo inexistente indistinguible de contraseña errónea; `me` con y sin cookie;
  logout que revoca y responde `204` sin cuerpo; rate limiting con cupo 3 → `429`;
  rotación al iniciar sesión y reuso de un token reemplazado con y sin ventana de gracia.
- **Dominio** (`domain/auth-domain.spec.ts`, 11): normalización de correo, formato inválido,
  longitud del nombre, política de contraseña en bytes, ciclo de vida de la sesión y regla
  de reuso (solo un token rotado fuera de la gracia cuenta como robo).
- **Casos de uso** (`application/auth-use-cases.spec.ts`, 11): registro, correo duplicado,
  contraseña débil, login válido, login inválido, equivalencia entre correo inexistente y mal
  formado, y la rotación completa: revocación con linaje, gracia, reuso que revoca la familia
  y logout que nunca se confunde con robo. Todo con dobles en memoria: sin NestJS, sin base de
  datos y sin HTTP.
- **Entorno** (`env.spec.ts`, 10): valores por defecto de serverless, exigencia de Redis y de
  la base propia en cada entorno, nombre de la variable en el mensaje de error, rechazo de
  plantillas sin reemplazar y de cadenas de otro motor.
- **Resolución de conexión** (`connection-target.spec.ts`, 7): qué base usa cada `NODE_ENV`,
  que desarrollo nunca toma la conexión de producción y el respaldo a la cadena del pooler.
- **Plantilla de entorno** (`env-template.spec.ts`, 2): la plantilla documenta exactamente las
  variables del esquema, sin repetirlas ni olvidarlas.
- **Contadores** (`rate-limit.spec.ts`, 7): selección del almacenamiento, conteo y bloqueo en
  memoria y en Redis, separación por clave y falla abierta.

La base de test se trunca entre casos y los archivos corren en serie
(`fileParallelism: false`) porque comparten la misma base.

## Decisiones y desviaciones respecto a `../financesOS.md`

La especificación de producto describe un frontend y un backend en el mismo proyecto
Next.js. Este repositorio es un servicio aparte. Las diferencias son deliberadas y están
registradas en `odd/tasks/`:

| Especificación | Implementado | Motivo |
| --- | --- | --- |
| §3: Route Handlers de Next.js | NestJS 12 standalone en Vercel | Decisión del usuario. Vercel detecta NestJS sin configuración, así que separar la API del framework de UI no cuesta nada en despliegue. |
| §3: Auth.js | Módulo de sesiones propio | Auth.js está pensado para integrarse con Next.js; el servicio necesita sesiones de servidor revocables y control total del flujo. |
| §11: Argon2id | bcrypt con coste 12 | Decisión del usuario. Se mitiga con coste 12 y rechazo de contraseñas de más de 72 bytes. Volver a Argon2id es reemplazar el adaptador `PasswordHasher`. |
| §3 y §8: Zod | valibot 1.6 | Decisión del usuario, y coincide con la librería que ya usa el frontend `finance-os`. |
| §3: Docker y Docker Compose | Sin Docker: Supabase y Vercel | Decisión del usuario. La base es administrada y el desarrollo usa el mismo runtime que producción con `vercel dev`. |
| §4: capas separadas | Clean Architecture por módulo | Decisión del usuario. Un `domain/` global se degrada con el tiempo; por módulo la frontera se mantiene. |
| §3: Vitest | Vitest 5, sin `@nestjs/throttler` | La política de límites es una guarda propia: el cupo aplicado es rastreable y testeable, y no depende de metadatos de una librería. |

## Próximos pasos

1. Verificación de correo y recuperación de contraseña.
2. Endurecimiento de sesiones: rotación de token, listado y cierre de sesiones activas.
3. Módulos financieros en el orden de fases de la especificación: cuentas, categorías, libro
   contable de doble entrada, transacciones.
4. CI en GitHub Actions: typecheck, Biome, tests contra una rama de Supabase y `db:migrate`
   antes del despliegue.
