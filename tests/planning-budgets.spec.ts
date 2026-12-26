import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from './helpers/test-app.js';

const AUTH_API = '/api/v1/auth';
const ACCOUNTS_API = '/api/v1/accounts';
const CATEGORIES_API = '/api/v1/categories';
const TRANSACTIONS_API = '/api/v1/transactions';
const BUDGETS_API = '/api/v1/budgets';
const NOTIFICATIONS_API = '/api/v1/notifications';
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
    throw new Error('Falta cookie de sesión.');
  }

  return found.split(';')[0] as string;
}

async function setupUser(context: TestApp, email: string) {
  const reg = await request(server(context))
    .post(`${AUTH_API}/register`)
    .send({ email, password: 'secreto-seguro-123', displayName: 'Ana Presupuestos' })
    .expect(201);
  const cookie = sessionCookieOf(reg);

  const acc = await request(server(context))
    .post(ACCOUNTS_API)
    .set('Cookie', cookie)
    .send({ name: 'Corriente', type: 'CHECKING', initialBalance: 5_000_000 })
    .expect(201);

  const cats = await request(server(context))
    .get(`${CATEGORIES_API}?type=EXPENSE`)
    .set('Cookie', cookie)
    .expect(200);
  const expenseCats = cats.body.data.items as Array<{ id: string; name: string }>;

  return {
    cookie,
    accountId: acc.body.data.id as string,
    expenseCatId: expenseCats[0]?.id as string,
    secondExpenseCatId: expenseCats[1]?.id as string,
  };
}

describe('Presupuestos, consumo, alertas y rollover', () => {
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

  it('crea presupuestos sin solapamientos, bloquea edición de monto tras consumo y permite archivar', async () => {
    const ana = await setupUser(context, 'ana.budget1@example.com');

    const created = await request(server(context))
      .post(BUDGETS_API)
      .set('Cookie', ana.cookie)
      .send({
        categoryId: ana.expenseCatId,
        name: 'Mercado mensual',
        periodType: 'MONTHLY',
        startDate: '2026-12-01T00:00:00.000Z',
        endDate: '2026-12-31T23:59:59.999Z',
        limitAmount: 1_000_000,
      })
      .expect(201);
    const budgetId = created.body.data.id as string;

    // Solapamiento en la misma categoría y periodo -> 409
    await request(server(context))
      .post(BUDGETS_API)
      .set('Cookie', ana.cookie)
      .send({
        categoryId: ana.expenseCatId,
        name: 'Duplicado solapado',
        periodType: 'CUSTOM',
        startDate: '2026-12-10T00:00:00.000Z',
        endDate: '2026-12-20T00:00:00.000Z',
        limitAmount: 300_000,
      })
      .expect(409);

    // Edición permitida antes de consumir
    const edited = await request(server(context))
      .patch(`${BUDGETS_API}/${budgetId}`)
      .set('Cookie', ana.cookie)
      .send({ limitAmount: 1_200_000 })
      .expect(200);
    expect(edited.body.data.limitAmount).toBe(1_200_000);

    // Registrar gasto POSTED -> bloquea cambios en limitAmount (409)
    await request(server(context))
      .post(TRANSACTIONS_API)
      .set('Cookie', ana.cookie)
      .send({
        type: 'EXPENSE',
        accountId: ana.accountId,
        categoryId: ana.expenseCatId,
        amount: 200_000,
        occurredAt: '2026-12-05T10:00:00.000Z',
        description: 'Compra inicial',
      })
      .expect(201);

    await request(server(context))
      .patch(`${BUDGETS_API}/${budgetId}`)
      .set('Cookie', ana.cookie)
      .send({ limitAmount: 900_000 })
      .expect(409);

    // Archivar sí está permitido
    const archived = await request(server(context))
      .patch(`${BUDGETS_API}/${budgetId}`)
      .set('Cookie', ana.cookie)
      .send({ status: 'ARCHIVED' })
      .expect(200);
    expect(archived.body.data.status).toBe('ARCHIVED');
  });

  it('calcula progreso vs real, genera alertas idempotentes (70/90/100%) y permite marcarlas leídas', async () => {
    const ana = await setupUser(context, 'ana.budget2@example.com');

    const created = await request(server(context))
      .post(BUDGETS_API)
      .set('Cookie', ana.cookie)
      .send({
        categoryId: ana.expenseCatId,
        name: 'Salidas diciembre',
        periodType: 'MONTHLY',
        startDate: '2026-12-01T00:00:00.000Z',
        endDate: '2026-12-31T23:59:59.999Z',
        limitAmount: 1_000_000,
        alertThresholds: [70, 90, 100],
      })
      .expect(201);
    const budgetId = created.body.data.id as string;

    // 75 % consumido
    await request(server(context))
      .post(TRANSACTIONS_API)
      .set('Cookie', ana.cookie)
      .send({
        type: 'EXPENSE',
        accountId: ana.accountId,
        categoryId: ana.expenseCatId,
        amount: 750_000,
        occurredAt: '2026-12-05T12:00:00.000Z',
        description: 'Gasto 75%',
      })
      .expect(201);

    const p1 = await request(server(context))
      .get(`${BUDGETS_API}/${budgetId}/progress`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(p1.body.data).toMatchObject({
      spentAmount: 750_000,
      remainingAmount: 250_000,
      usagePercent: 75,
      healthStatus: 'WARNING',
      triggeredThresholds: [70],
    });

    // +30 % -> 105 % consumido (dispara 90 y 100)
    await request(server(context))
      .post(TRANSACTIONS_API)
      .set('Cookie', ana.cookie)
      .send({
        type: 'EXPENSE',
        accountId: ana.accountId,
        categoryId: ana.expenseCatId,
        amount: 300_000,
        occurredAt: '2026-12-10T12:00:00.000Z',
        description: 'Gasto +30%',
      })
      .expect(201);

    const p2 = await request(server(context))
      .get(`${BUDGETS_API}/progress`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(p2.body.data.items[0]).toMatchObject({
      spentAmount: 1_050_000,
      remainingAmount: -50_000,
      usagePercent: 105,
      healthStatus: 'EXCEEDED',
      triggeredThresholds: [70, 90, 100],
    });

    // Recalcular no duplica alertas
    await request(server(context))
      .get(`${BUDGETS_API}/${budgetId}/progress`)
      .set('Cookie', ana.cookie)
      .expect(200);

    const notifRes = await request(server(context))
      .get(NOTIFICATIONS_API)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(notifRes.body.data.items).toHaveLength(3);

    const firstId = notifRes.body.data.items[0].id as string;
    const readRes = await request(server(context))
      .patch(`${NOTIFICATIONS_API}/${firstId}/read`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(readRes.body.data.readAt).toBeTruthy();

    const unreadRes = await request(server(context))
      .get(`${NOTIFICATIONS_API}?unreadOnly=true`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(unreadRes.body.data.items).toHaveLength(2);
  });

  it('impide cerrar periodo vigente y ejecuta rollover idempotente separado del monto base al vencer', async () => {
    const ana = await setupUser(context, 'ana.budget3@example.com');

    // Presupuesto ya vencido (noviembre 2026) con rollover
    const expired = await request(server(context))
      .post(BUDGETS_API)
      .set('Cookie', ana.cookie)
      .send({
        categoryId: ana.expenseCatId,
        name: 'Noviembre',
        periodType: 'MONTHLY',
        startDate: '2026-11-01T00:00:00.000Z',
        endDate: '2026-11-30T23:59:59.999Z',
        limitAmount: 1_000_000,
        rolloverEnabled: true,
      })
      .expect(201);
    const expiredId = expired.body.data.id as string;

    await request(server(context))
      .post(TRANSACTIONS_API)
      .set('Cookie', ana.cookie)
      .send({
        type: 'EXPENSE',
        accountId: ana.accountId,
        categoryId: ana.expenseCatId,
        amount: 650_000,
        occurredAt: '2026-11-15T12:00:00.000Z',
        description: 'Gasto noviembre',
      })
      .expect(201);

    // Cierre + rollover
    const closed1 = await request(server(context))
      .post(`${BUDGETS_API}/${expiredId}/close-period`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(closed1.body.data.alreadyClosed).toBe(false);
    expect(closed1.body.data.rollover.carriedAmount).toBe(350_000);
    expect(closed1.body.data.nextBudget).toMatchObject({
      limitAmount: 1_000_000,
      rolloverAmount: 350_000,
      effectiveLimit: 1_350_000,
      status: 'ACTIVE',
    });

    // Reintento es idempotente
    const closed2 = await request(server(context))
      .post(`${BUDGETS_API}/${expiredId}/close-period`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(closed2.body.data.alreadyClosed).toBe(true);

    // Presupuesto aún vigente en otra categoría -> 409 al intentar cerrarlo
    const active = await request(server(context))
      .post(BUDGETS_API)
      .set('Cookie', ana.cookie)
      .send({
        categoryId: ana.secondExpenseCatId,
        name: 'Vigente futuro',
        periodType: 'CUSTOM',
        startDate: '2026-12-01T00:00:00.000Z',
        endDate: '2027-01-31T23:59:59.999Z',
        limitAmount: 500_000,
      })
      .expect(201);

    await request(server(context))
      .post(`${BUDGETS_API}/${active.body.data.id}/close-period`)
      .set('Cookie', ana.cookie)
      .expect(409);
  });

  it('cierra presupuestos mensuales en zona horaria America/Bogota cubriendo el mes completo siguiente (KAN-324)', async () => {
    const ana = await setupUser(context, 'ana.kan324@example.com');

    // Noviembre 2026 en America/Bogota (30 días): 2026-11-01 00:00 COT .. 2026-11-30 23:59:59.999 COT
    const novBudget = await request(server(context))
      .post(BUDGETS_API)
      .set('Cookie', ana.cookie)
      .send({
        categoryId: ana.expenseCatId,
        name: 'Noviembre Bogotá',
        periodType: 'MONTHLY',
        startDate: '2026-11-01T05:00:00.000Z',
        endDate: '2026-12-01T04:59:59.999Z',
        limitAmount: 1_000_000,
        rolloverEnabled: true,
      })
      .expect(201);

    const closed = await request(server(context))
      .post(`${BUDGETS_API}/${novBudget.body.data.id}/close-period`)
      .set('Cookie', ana.cookie)
      .expect(200);

    // Diciembre 2026 completo (31 días) en America/Bogota: NO debe terminar el 30 dic (2026-12-31T04:59:59.999Z)
    expect(closed.body.data.nextBudget).toMatchObject({
      startDate: '2026-12-01T05:00:00.000Z',
      endDate: '2027-01-01T04:59:59.999Z',
      rolloverAmount: 1_000_000,
      status: 'ACTIVE',
    });

    // También verifica cierre masivo /close-expired-periods con zona horaria del workspace
    const octBudget = await request(server(context))
      .post(BUDGETS_API)
      .set('Cookie', ana.cookie)
      .send({
        categoryId: ana.secondExpenseCatId,
        name: 'Febrero 2026 Bogotá (28 días)',
        periodType: 'MONTHLY',
        startDate: '2026-02-01T05:00:00.000Z',
        endDate: '2026-03-01T04:59:59.999Z',
        limitAmount: 500_000,
        rolloverEnabled: true,
      })
      .expect(201);

    const batchClosed = await request(server(context))
      .post(`${BUDGETS_API}/close-expired-periods`)
      .set('Cookie', ana.cookie)
      .expect(200);

    const marResult = (
      batchClosed.body.data.closed as Array<{
        closedBudget: { id: string };
        nextBudget: { startDate: string; endDate: string } | null;
      }>
    ).find((entry) => entry.closedBudget.id === octBudget.body.data.id);

    // Marzo 2026 completo (31 días) tras febrero de 28 días
    expect(marResult?.nextBudget).toMatchObject({
      startDate: '2026-03-01T05:00:00.000Z',
      endDate: '2026-04-01T04:59:59.999Z',
    });
  });
});
