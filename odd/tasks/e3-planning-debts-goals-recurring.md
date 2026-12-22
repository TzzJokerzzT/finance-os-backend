# E3 · Presupuestos, deudas, ahorro y recurrencia (`KAN-5`)

Branch: `develop` | Delivery strategy: `ask-on-risk` | Test runner: `bun --env-file=.env run test`

## Specs

- **S1**: "Para esta sesion solo nos vamos a enfocar en la tareas backend por lo que implementa el backend y deja la anotación en el jira que el backend una vez ya se encuentren implementadas y el como se debe consumir en el front" -> "Deja la guia y luego empezamos con el KAN-5"
- **S2**: Cubrir las 12 historias de backend de `KAN-5` (`E3-H1` a `E3-H12`) sin UI frontend (`*.S4`): presupuestos mensuales y por rango sin solapamiento, consumo/proyección derivado de `POSTED`, alertas idempotentes al 70 %/90 %/100 %, rollover idempotente al cierre del periodo, deudas con tasa en puntos básicos y métodos (`FRENCH`, `GERMAN`, `SIMPLE`, `ZERO_INTEREST`), pagos desglosados atómicos, amortización exacta, simulación sin efectos laterales, metas de ahorro vinculadas a movimientos reales y reglas recurrentes con zona horaria del usuario y generación idempotente de borradores `DRAFT`.
- **S3**: Documentación OpenAPI/Swagger (`/docs`), tests unitarios y de integración contra PostgreSQL real (`tsc --noEmit`, `biome check`, `vitest run`, `nest build`) y actualización de Jira `KAN-5` (subtareas backend en `Done`, historias mixtas en `In Review`, guías de consumo frontend en `*.S4`).

## Tasks

- [x] `T1` (`S1-S3`, inline) Logbook ODD, esquema Drizzle de 9 tablas E3, errores HTTP y migración `0004`
- [x] `T2` (`S2`, inline) `BudgetsModule` (`budgets`, `budget_rollovers`, `notifications`, consumo, alertas 70/90/100 % y rollover)
- [x] `T3` (`S2`, inline) `DebtsModule` (`debts`, `debt_payments`, pagos desglosados, amortización y simulador sin efectos laterales)
- [x] `T4` (`S2`, inline) `SavingsGoalsModule` (`savings_goals`, `goal_contributions`) y `RecurringRulesModule` (`recurring_rules`, `recurring_executions`)
- [x] `T5` (`S2-S3`, inline) Cableado en `app.module.ts`, `setup-swagger.ts` y `docs/SECURITY.md`
- [x] `T6` (`S2-S3`, inline) Tests unitarios (dominio E3) y de integración (PostgreSQL + Swagger)
- [x] `T7` (`S1-S3`, inline) Verificación completa (`typecheck`, `lint`, `test`, `build`), cierre en Jira `KAN-5` con guías frontend y cierre del logbook

## Log

- **L1 (2026-12-17)**: Publicadas las 11 guías de consumo frontend en Jira `KAN-4` (`KAN-52`, `KAN-62`, `KAN-67`, `KAN-72`, `KAN-77`, `KAN-82`, `KAN-87`, `KAN-92`, `KAN-97`, `KAN-107`, `KAN-98`).
- **L2**: Arquitectura acordada E3: todos los montos en `bigint` (unidades menores), tasas en puntos básicos enteros (`annualRateBps`), redondeo `HALF_UP_MINOR_UNITS`, consultas PostgreSQL estrictamente secuenciales (`DB_POOL_MAX=1` + Supavisor `:6543`), aportes a metas siempre respaldados por `transactionId` real (`TRANSFER` o `GOAL_ALLOCATION` en `EQUITY`) y generación recurrente idempotente creando solo `DRAFT`.
- **L3 (2026-12-17)**: Verificado `bun run format && bun run typecheck && bun run lint && bun run build` (246 archivos, cero errores/advertencias, exit 0) y suite completa `THROTTLE_GLOBAL_LIMIT=1000 THROTTLE_AUTH_LIMIT=1000 THROTTLE_REGISTER_LIMIT=1000 bun --env-file=.env run test` (`25/25` archivos, `136/136` tests en verde, `529.57s`). Cerrado el alcance backend de `KAN-5` en Jira con guías de consumo para frontend.
