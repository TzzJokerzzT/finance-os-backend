# FinanceOS Backend — arreglo de la suite y CI/CD

Suite ejecutable en cualquier entorno limpio (incluido CI) y pipeline completo en GitHub Actions.
Rama: `feat/auth-slice`. Continúa `session-rotation.md`.

## Specs

S15. Petición del usuario, literal:
> "Arreglemos los test, implementemos CI/CD completo. Yo me encargo de subir todo al repositorio"

S16. Arreglo de la suite, derivado de S15 y de los defectos registrados en `session-rotation.md` (L30):
- La suite no debe depender de una base preparada a mano ni del migrador programático de Drizzle, que informó éxito sin aplicar la migración `0001`.
- Las migraciones de la suite y de CI usan la misma ruta soportada que producción: `drizzle-kit migrate`.
- Si el esquema no tiene las columnas que la suite necesita, el arranque falla con un mensaje que lo dice, en lugar de fallar más tarde con un error confuso.

S17. CI, derivado de S15:
- En cada `pull_request` y en cada push a la rama principal: instalación reproducible, `biome check`, `tsc --noEmit`, migraciones contra un PostgreSQL de servicio, `vitest run` y `nest build`.
- Nada de servicios externos para los tests: PostgreSQL como servicio del runner.

S18. CD, derivado de S15:
- Despliegue a producción en Vercel solo desde la rama principal, después de migrar y con el pipeline en verde.
- Vista previa por pull request, solo desde ramas del mismo repositorio.
- Ningún secreto en el repositorio: `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` y la conexión directa de producción viven en GitHub Secrets.

## Tasks

| ID | Spec | Ruta | Commit |
| --- | --- | --- | --- |
| T19 | S16 | inline | `globalSetup` de Vitest: migra con `drizzle-kit migrate` y verifica el esquema |
| T20 | S16 | inline | El helper de test deja de migrar; la suite usa la ruta soportada |
| T21 | S17 | inline | Workflow de CI con PostgreSQL de servicio |
| T22 | S18 | inline | Workflow de CD: migración, despliegue de producción y vistas previas |
| T23 | S17, S18 | inline | README con el pipeline, los secretos y los ámbitos de entorno de Vercel |

## Log

L31 (usuario, literal): ver S15.

L32 (agente, decisión de diseño): la migración de la suite pasa a `drizzle-kit migrate` ejecutado desde un `globalSetup`, más una verificación de columnas requeridas. Motivo: el migrador programático informó éxito sin aplicar `0001` en la base de desarrollo, y un esquema viejo debe fallar con un mensaje claro y al principio, no a mitad de un test.

L33 (agente, advertencia operativa): Vercel define `NODE_ENV=production` también en las vistas previas, así que el ámbito Preview debe apuntar a la base de desarrollo; si no, una vista previa escribiría en producción. Se documenta en el README.

L34 (agente, evidencia): `ci.yml` y `cd.yml` parsean como YAML y declaran los jobs esperados (`quality`; `migrate`, `deploy`, `preview`). La guarda de esquema se probó en una base temporal: en una base vacía el `globalSetup` la migra y los 62 tests pasan; al eliminar a mano la columna `sessions.revoked_reason`, la suite se detiene con «Falta la columna sessions.revoked_reason: el esquema de la base de test está desactualizado». La base temporal se eliminó al terminar.
