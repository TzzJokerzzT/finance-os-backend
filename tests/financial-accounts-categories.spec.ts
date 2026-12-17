import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from './helpers/test-app.js';

const AUTH_API = '/api/v1/auth';
const ACCOUNTS_API = '/api/v1/accounts';
const CATEGORIES_API = '/api/v1/categories';
const TRANSACTIONS_API = '/api/v1/transactions';
const SESSION_COOKIE = 'fos_session';

function server(context: TestApp) {
  return context.app.getHttpServer();
}

function sessionCookieOf(response: { headers: Record<string, unknown> }): string {
  const header = response.headers['set-cookie'];
  const cookies = Array.isArray(header)
    ? (header as string[])
    : typeof header === 'string'
      ? [header]
      : [];
  const found = cookies.find((cookie) => cookie.startsWith(`${SESSION_COOKIE}=`));

  if (!found) {
    throw new Error('La respuesta no incluyó la cookie de sesión.');
  }

  return found.split(';')[0] as string;
}

async function registerUser(
  context: TestApp,
  email: string,
  displayName: string,
): Promise<{ cookie: string; userId: string; workspaceId: string }> {
  const response = await request(server(context))
    .post(`${AUTH_API}/register`)
    .send({ email, password: 'secreto-seguro-123', displayName })
    .expect(201);

  return {
    cookie: sessionCookieOf(response),
    userId: response.body.data.user.id as string,
    workspaceId: response.body.data.workspace.id as string,
  };
}

describe('Cuentas y categorías financieras', () => {
  let context: TestApp;

  beforeAll(async () => {
    context = await createTestApp();
  });

  beforeEach(async () => {
    await context.reset();
  });

  afterAll(async () => {
    await (context as TestApp | undefined)?.close();
  });

  it('crea cuentas de todos los tipos, pagina, rechaza duplicados y aísla por workspace (403)', async () => {
    const ana = await registerUser(context, 'ana@example.com', 'Ana Pérez');
    const bob = await registerUser(context, 'bob@example.com', 'Bob Díaz');

    const savings = await request(server(context))
      .post(ACCOUNTS_API)
      .set('Cookie', ana.cookie)
      .send({
        name: 'Ahorros Principal',
        institution: 'Bancolombia',
        type: 'SAVINGS',
        currency: 'COP',
        initialBalance: 1_000_000,
      })
      .expect(201);

    expect(savings.body.data).toMatchObject({
      name: 'Ahorros Principal',
      type: 'SAVINGS',
      nature: 'ASSET',
      initialBalance: 1_000_000,
      currentBalance: 1_000_000,
      isActive: true,
    });

    await request(server(context))
      .post(ACCOUNTS_API)
      .set('Cookie', ana.cookie)
      .send({ name: 'Efectivo', type: 'CASH', initialBalance: 200_000 })
      .expect(201);

    await request(server(context))
      .post(ACCOUNTS_API)
      .set('Cookie', ana.cookie)
      .send({ name: 'Nequi', type: 'DIGITAL_WALLET', initialBalance: 150_000 })
      .expect(201);

    // Nombre duplicado (case-insensitive) en el mismo workspace -> 409
    await request(server(context))
      .post(ACCOUNTS_API)
      .set('Cookie', ana.cookie)
      .send({ name: 'ahorros principal', type: 'CHECKING' })
      .expect(409);

    // Paginación
    const page1 = await request(server(context))
      .get(`${ACCOUNTS_API}?limit=2&offset=0`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(page1.body.data.items).toHaveLength(2);
    expect(page1.body.data.pagination).toEqual({ total: 3, limit: 2, offset: 0 });

    const page2 = await request(server(context))
      .get(`${ACCOUNTS_API}?limit=2&offset=2`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(page2.body.data.items).toHaveLength(1);

    // Actualización de metadatos y desactivación
    const accountId = savings.body.data.id as string;
    const updated = await request(server(context))
      .patch(`${ACCOUNTS_API}/${accountId}`)
      .set('Cookie', ana.cookie)
      .send({ name: 'Ahorros Renovada' })
      .expect(200);
    expect(updated.body.data.name).toBe('Ahorros Renovada');

    // Aislamiento cruzado: Bob recibe 403 al consultar o editar cuenta de Ana
    await request(server(context))
      .get(`${ACCOUNTS_API}/${accountId}`)
      .set('Cookie', bob.cookie)
      .expect(403);

    await request(server(context))
      .patch(`${ACCOUNTS_API}/${accountId}`)
      .set('Cookie', bob.cookie)
      .send({ name: 'Hackeada' })
      .expect(403);
  });

  it('siembra categorías por defecto de forma idempotente, crea subcategorías, bloquea ciclos y conserva historial al desactivar', async () => {
    const ana = await registerUser(context, 'ana.cat@example.com', 'Ana Categorías');

    // Primera llamada siembra categorías por defecto
    const list1 = await request(server(context))
      .get(CATEGORIES_API)
      .set('Cookie', ana.cookie)
      .expect(200);
    const initialCount = (list1.body.data.items as unknown[]).length;
    expect(initialCount).toBeGreaterThanOrEqual(10);

    // Segunda llamada es idempotente
    const list2 = await request(server(context))
      .get(CATEGORIES_API)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(list2.body.data.items).toHaveLength(initialCount);

    const parentExpense = (
      list1.body.data.items as Array<{ id: string; type: string; name: string }>
    ).find((c) => c.type === 'EXPENSE' && c.name === 'Entretenimiento');
    expect(parentExpense).toBeDefined();

    // Crear subcategoría válida
    const childRes = await request(server(context))
      .post(CATEGORIES_API)
      .set('Cookie', ana.cookie)
      .send({
        name: 'Streaming',
        type: 'EXPENSE',
        parentId: parentExpense?.id,
      })
      .expect(201);
    const childId = childRes.body.data.id as string;

    // Rechazar tipo distinto respecto al padre
    await request(server(context))
      .post(CATEGORIES_API)
      .set('Cookie', ana.cookie)
      .send({
        name: 'Incoherente',
        type: 'INCOME',
        parentId: parentExpense?.id,
      })
      .expect(400);

    // Rechazar ciclo: intentar poner al hijo como padre del padre
    await request(server(context))
      .patch(`${CATEGORIES_API}/${parentExpense?.id}`)
      .set('Cookie', ana.cookie)
      .send({ parentId: childId })
      .expect(400);

    // Crear cuenta y usar la subcategoría en un gasto
    const cash = await request(server(context))
      .post(ACCOUNTS_API)
      .set('Cookie', ana.cookie)
      .send({ name: 'Efectivo', type: 'CASH', initialBalance: 100_000 })
      .expect(201);

    await request(server(context))
      .post(TRANSACTIONS_API)
      .set('Cookie', ana.cookie)
      .send({
        type: 'EXPENSE',
        accountId: cash.body.data.id,
        categoryId: childId,
        amount: 25_000,
        occurredAt: '2026-12-16T18:00:00.000Z',
        description: 'Suscripción mensual',
      })
      .expect(201);

    // Desactivar categoría
    await request(server(context))
      .patch(`${CATEGORIES_API}/${childId}`)
      .set('Cookie', ana.cookie)
      .send({ isActive: false })
      .expect(200);

    // No aparece en el listado activo por defecto, pero el historial sigue intacto
    const activeAfter = await request(server(context))
      .get(CATEGORIES_API)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(
      (activeAfter.body.data.items as Array<{ id: string }>).some((c) => c.id === childId),
    ).toBe(false);

    const history = await request(server(context))
      .get(TRANSACTIONS_API)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(history.body.data.items).toHaveLength(1);
    expect(history.body.data.items[0].categoryId).toBe(childId);

    // No se puede usar la categoría desactivada en nuevas transacciones
    await request(server(context))
      .post(TRANSACTIONS_API)
      .set('Cookie', ana.cookie)
      .send({
        type: 'EXPENSE',
        accountId: cash.body.data.id,
        categoryId: childId,
        amount: 10_000,
        occurredAt: '2026-12-16T19:00:00.000Z',
        description: 'Nuevo intento',
      })
      .expect(409);
  });
});
