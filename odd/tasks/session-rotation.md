# FinanceOS Backend — rotación de token de sesión

Rota el token de sesión al volver a autenticarse y detecta la reutilización de un token ya reemplazado.
Rama: `feat/auth-slice`. Continúa `clean-architecture-refactor.md`.

## Specs

S12. Petición del usuario, literal:
> "Implementalo"

S13. Alcance acordado en la propuesta previa, literal:
> "**Rotación del token**: hoy el token dura toda la vida de la sesión. Lo correcto es emitir uno nuevo tras el login y en cada cambio de contraseña."

S14. Reglas derivadas, sin agregar requisitos:
- Al registrarse o iniciar sesión llevando una sesión válida, esa sesión se revoca con motivo `rotated` y queda enlazada a la nueva. El token anterior deja de autenticar de inmediato.
- Una sesión revocada por `logout` no dispara nada: cerrar sesión es legítimo.
- Presentar un token cuyo reemplazo ya ocurrió es señal de robo: se revocan **todas** las sesiones del usuario con motivo `reuse` y se responde `401 SESSION_REUSED`.
- Ventana de gracia configurable (`SESSION_ROTATION_GRACE_SECONDS`, 60 por defecto) para no borrar sesiones por una carrera de peticiones paralelas del mismo navegador: dentro de la gracia se responde `401` pero no se revoca la familia.
- El cambio de contraseña queda como disparador pendiente: la rotación ya es un servicio reutilizable.

## Tasks

| ID | Spec | Ruta | Commit |
| --- | --- | --- | --- |
| T13 | S14 | inline | Esquema: `revoked_reason`, `rotated_at`, `rotated_to_id` + migración |
| T14 | S14 | inline | Dominio: `Session.revoke(motivo)`, `markRotated`, `touch`, `isReused` |
| T15 | S14 | inline | Puertos y adaptador: `findByTokenHash`, `save`, `revokeAllForUser` |
| T16 | S14 | inline | Aplicación: `SessionIssuer.rotate` y detección de reuso en `GetCurrentUser` |
| T17 | S14 | inline | Presentación: código `SESSION_REUSED` y cookie renovada en la misma respuesta |
| T18 | S14 | inline | Tests: rotación al login, reuso fuera y dentro de la gracia, logout sin falso positivo |

## Log

L26 (usuario, literal): ver S12.

L27 (usuario, alcance): ver S13.

L28 (agente, decisión de diseño): la detección de reuso se apoya en el linaje de la sesión (`rotated_to_id`) en lugar de una tabla aparte. Una sesión rotada y reutilizada fuera de la ventana de gracia revoca toda la familia, que es el comportamiento estándar de rotación de refresh tokens aplicado al token de sesión.

L29 (agente, evidencia): 53 tests en verde (16 de API, 11 de dominio, 11 de casos de uso, 8 de entorno, 7 de contadores); `tsc --noEmit` y `biome check` limpios; `nest build` correcto. Smoke sobre `dist/main.js`: registro `201` con su cookie, `me` `200`; login llevando esa cookie → la cookie anterior responde `401` y la nueva `200`; en base la primera sesión queda `rotated` con linaje y la segunda viva.

L30 (agente, defectos encontrados y corregidos durante la verificación):
- `db:migrate` apuntaba a `src/database/migrate.ts`, ruta anterior a la refactorización: estaba roto desde entonces y el smoke no lo detectaba porque la base ya tenía esquema. Ahora usa `drizzle-kit migrate` y el config prefiere `DIRECT_DATABASE_URL`. Se eliminó el script propio: una sola ruta de migración.
- El script propio no aplicaba la migración 0001 contra la base de desarrollo (informaba éxito, la tabla de control quedaba con una fila), mientras el mismo código sí la aplicaba en la base de test y el CLI la aplica en ambas. No se investigó más a fondo porque la ruta soportada la cubre; queda anotado como riesgo conocido de la ruta programática, que solo se usa en la suite.
- Un test de rotación fallaba por el fixture, no por el código: avanzaba el reloj 61 s con un TTL de sesión de 60 s, así que la sesión vigente ya había expirado antes de comprobar el reuso.
