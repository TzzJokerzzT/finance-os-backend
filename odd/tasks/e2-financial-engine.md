# E2 · Motor financiero y libro contable de partida doble (`KAN-4`)

Branch: `develop` | Delivery strategy: `ask-on-risk` | Test runner: `bun --env-file=.env run test`

## Specs

- **S1**: "Ahora implementa el KAN-4 E2 · Motor financiero y libro contable de partida doble y lo mismo test unitarios, test de integración y cerrar el jira"
- **S2**: Cubrir las 12 historias de backend de `KAN-4` (`E2-H1` a `E2-H12`) sin UI frontend (`*.S4`): cuentas, libro contable balanceado en `BIGINT`, ingresos, gastos, transferencias, ajustes auditados, categorías jerárquicas con semilla, borradores/publicación inmutable, reversión, historial con paginación por cursor, saldos/patrimonio neto reconstruibles y tarjetas de crédito como pasivo.
- **S3**: Documentación OpenAPI/Swagger (`/docs`), tests unitarios y de integración contra PostgreSQL real (`tsc --noEmit`, `biome check`, `vitest run`, `nest build`) y actualización/cierre de Jira `KAN`.

## Tasks

- [x] `T1` (`S1-S3`, inline) Logbook ODD, `Money`, errores, `audit_logs` generalizado, esquema Drizzle y migración `0003`
- [x] `T2` (`S2`, inline) Módulos `ledger`, `categories` y `accounts` (dominio, aplicación, infraestructura, HTTP/Swagger)
- [x] `T3` (`S2`, inline) Módulo `transactions` (ingresos, gastos, transferencias, ajustes, borradores/publicación, reversión, tarjetas de crédito, historial cursor, saldos y patrimonio neto)
- [x] `T4` (`S2-S3`, inline) Cableado en `app.module.ts`, `setup-swagger.ts` y `docs/SECURITY.md`
- [x] `T5` (`S2-S3`, inline) Tests unitarios (dominio) y de integración (PostgreSQL + Swagger)
- [x] `T6` (`S1-S3`, inline) Verificación completa (`typecheck`, `lint`, `test`, `build`), cierre en Jira `KAN` y cierre del logbook

## Log

- **L1 (2026-12-16)**: "Ahora implementa el KAN-4 E2 · Motor financiero y libro contable de partida doble y lo mismo test unitarios, test de integración y cerrar el jira"
- **L2**: Arquitectura acordada: `bigint` en unidades menores en PostgreSQL y `Money`, `ASSET` (`initial + debit - credit`) y `LIABILITY` (`initial + credit - debit`), `NetWorth = activos - pasivos`, `POSTED` inmutable, `DRAFT` sin asientos, `REVERSAL` con índice único parcial en `reversal_of_id` y `ADJUSTMENT` auditado en `audit_logs`.
- **L3 (2026-12-16)**: Hallazgos técnicos resueltos: (1) `isUniqueViolation` recorre `.cause` de `DrizzleQueryError`; (2) consultas DB secuenciales sin `Promise.all` para evitar bloqueo de pipelining en `postgres.js` sobre Supavisor `:6543` con `DB_POOL_MAX=1`; (3) parámetros tipados (`::timestamptz`, `::bigint`) en paginación por cursor. Verificado `bun run format && bun run typecheck && bun run lint && bun run build` (178 archivos, exit 0) y `THROTTLE_GLOBAL_LIMIT=1000 THROTTLE_AUTH_LIMIT=1000 THROTTLE_REGISTER_LIMIT=1000 bun --env-file=.env run test` (18/18 archivos, 119/119 tests en verde).
