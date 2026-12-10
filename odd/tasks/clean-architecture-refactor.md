# FinanceOS Backend — Clean Architecture y sobre de respuesta

Reestructuración del backend existente: de "NestJS con carpetas por tipo" a Clean Architecture por módulo, con un contrato de respuesta único.
Rama: `feat/auth-slice`. Reemplaza la organización descrita en `backend-auth-slice.md`; los requisitos funcionales de ese documento siguen vigentes.

## Specs

S7. Petición del usuario, literal:
> "Necesito que cambies la arquitectura de este proyecto. Usemos clean arquitecture. Y para las response el patron es message: "success", data: {}, message: "string". No me gusto la arquitectura que usaste, aunque fue error mio al no especificartelo"

S8. Sobre de respuesta exitosa, decisión del usuario (`{ status, data, message }`):
> "// 201 Created\n{\n  \"status\": \"success\",\n  \"data\": {\n    \"user\": { \"id\": \"...\", \"email\": \"ana@example.com\" },\n    \"workspace\": { \"id\": \"...\", \"role\": \"OWNER\" }\n  },\n  \"message\": \"Cuenta creada correctamente\"\n}"

S9. Sobre de error, decisión del usuario ("errors por campo"):
> "// 400 Bad Request\n{\n  \"message\": \"La solicitud contiene datos inválidos.\",\n  \"data\": null,\n  \"errors\": {\n    \"fields\": {\n      \"email\": [\"El correo no tiene un formato válido.\"]\n    }\n  }\n}"

S10. Coherencia exigida por S8 + S9: ambas ramas comparten las cuatro claves, así que el sobre de error incluye `status: "error"` (el previsualizado lo omitía) y `errors` lleva además el código legible por máquina, para que el cliente pueda ramificar sin leer el texto en español:
```json
{
  "status": "error",
  "data": null,
  "message": "La solicitud contiene datos inválidos.",
  "errors": { "code": "VALIDATION_ERROR", "fields": { "email": ["..."] } }
}
```
Sin detalle por campo, `errors.fields` es `null`.

S11. Regla de dependencia de la arquitectura: `domain` no importa NestJS, Drizzle, HTTP ni valibot. `application` depende solo de `domain`. `infrastructure` y `presentation` dependen hacia adentro. El dominio se testea sin base de datos ni servidor.

## Tasks

| ID | Spec | Ruta | Commit |
| --- | --- | --- | --- |
| T8 | S7, S11 | inline | Reubicar la infraestructura compartida en `shared/` y definir las capas |
| T9 | S8, S9, S10 | inline | Sobre de respuesta: interceptor, filtro de excepciones, `@ResponseMessage` y mapper de errores |
| T10 | S7, S11 | inline | Módulo auth en capas: dominio (entidades, value objects, puertos, errores), aplicación (casos de uso), infraestructura (adaptadores Drizzle, bcrypt, tokens, reloj), presentación (controlador, esquemas, guard) |
| T11 | S8, S9 | inline | Tests: 14 tests de API actualizados al sobre + tests de dominio puros |
| T12 | S7 | inline | README con la nueva arquitectura y el contrato de respuesta |

## Notas de diseño

- El dominio declara puertos (`UserRepository`, `SessionRepository`, `AccountRepository`, `PasswordHasher`, `SessionTokenService`, `Clock`). Los adaptadores viven en `infrastructure`.
- La transacción del registro es responsabilidad del adaptador: el puerto `AccountRepository.createOwnerAccount` es atómico por contrato, así el caso de uso no conoce transacciones ni Drizzle.
- Los errores de dominio llevan un `code`, no un estado HTTP. La traducción a HTTP y a mensaje en español vive en `shared/presentation/http`.

## Log

L19 (usuario, literal): ver S7.

L20 (usuario, decisiones del sobre): opción `{ status, data, message }` para éxitos; opción "errors por campo" para errores.

L21 (agente, añadido no pedido explícitamente): `status: "error"` en el sobre de error y `errors.code`, para que ambas ramas compartan las cuatro claves y el cliente pueda ramificar por código en lugar de por texto. Si molesta, quitarlo es un cambio de dos líneas en el filtro.

L22 (agente, evidencia): 44 tests en cinco archivos (14 de API por HTTP, 9 de dominio, 6 de casos de uso con dobles, 8 de entorno, 7 de contadores) en verde; `tsc --noEmit` limpio; `biome check` limpio; `nest build` correcto; ciclo HTTP completo verificado sobre `dist/main.js` con el sobre nuevo: registro `201` con `status`/`data`/`message`, `me` `200`, duplicado `409` con `errors.code`, login fallido `401`, validación `400` con `errors.fields` por campo, logout `204` sin cuerpo y `me` posterior `401`.

L23 (agente, corrección de diagnóstico): el test de límites llevaba dos intentos fallando y mi primera hipótesis fue que la guarda de `@nestjs/throttler` no aplicaba el perfil de ruta. Era falsa: la causa real fue un archivo de entorno del desarrollador con los valores de plantilla de Upstash, así que el contador elegía Redis, fallaba al conectar y fallaba abierto en cada petición. El síntoma era el mismo con la guarda anterior y con la nueva. Corregido de raíz: la suite ignora el archivo de entorno (`ignoreEnvFile` con `NODE_ENV=test`), `tests/setup.ts` borra `UPSTASH_*` para ser determinista y `validateEnv` rechaza valores con `<...>` sin reemplazar.

L24 (agente, decisión que se mantiene pese al diagnóstico): la política de límites sigue siendo una guarda propia y no `@nestjs/throttler`. Motivo válido por sí mismo: el cupo aplicado es rastreable en un solo lugar, la guarda se prueba por HTTP y el almacenamiento es un puerto con dos adaptadores (memoria y Redis) cubiertos por tests. Se retiró la dependencia `@nestjs/throttler`.

L25 (agente, regla de dependencia verificada): `domain` y `application` no importan NestJS, Drizzle, Express ni valibot; los casos de uso se construyen con `useFactory` en `auth.module.ts`, que es la raíz de composición. La prueba está en `tests/application/auth-use-cases.spec.ts`, que ejecuta registro y login con dobles en memoria, sin servidor ni base de datos.
