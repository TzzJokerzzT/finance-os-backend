import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from './helpers/test-app.js';

const AUTH_API = '/api/v1/auth';
const ACCOUNTS_API = '/api/v1/accounts';
const CATEGORIES_API = '/api/v1/categories';
const TRANSACTIONS_API = '/api/v1/transactions';
const BUDGETS_API = '/api/v1/budgets';
const DEBTS_API = '/api/v1/debts';
const NOTIFICATIONS_API = '/api/v1/notifications';
const SESSION_COOKIE = 'fos_session';
const DAY_MS = 86_400_000;

function server(context: TestApp) {
  return context.app.getHttpServer();
}

function daysFromNow(days: number): string {
  return new Date(Date.now() + days * DAY_MS).toISOString();
}

function sessionCookieOf(response: { headers: Record<string, unknown> }): string {
  const header = response.headers['set-cookie'];
  const cookies = Array.isArray(header)
    ? (header as string[])
    : typeof header === 'string'
      ? [header]
      : [];
  const found = cookies.find((c) => c.startsWith(`${SESSION_COOKIE}=`));
  if (!found) throw new Error('Falta cookie de sesión.');
  return found.split(';')[0] as string;
}

async function post(
  context: TestApp,
  url: string,
  cookie: string,
  body: Record<string, unknown>,
  status = 201,
) {
  const res = await request(server(context))
    .post(url)
    .set('Cookie', cookie)
    .send(body)
    .expect(status);
  return res.body.data;
}

async function setupUser(context: TestApp, email: string, displayName = 'Ana Alertas') {
  const reg = await request(server(context))
    .post(`${AUTH_API}/register`)
    .send({ email, password: 'secreto-seguro-123', displayName })
    .expect(201);
  const cookie = sessionCookieOf(reg);
  const acc = await request(server(context))
    .post(ACCOUNTS_API)
    .set('Cookie', cookie)
    .send({ name: 'Corriente', type: 'CHECKING', initialBalance: 10_000_000 })
    .expect(201);
  const cats = await request(server(context))
    .get(`${CATEGORIES_API}?type=EXPENSE`)
    .set('Cookie', cookie)
    .expect(200);
  const exp = cats.body.data.items as Array<{ id: string }>;
  return {
    cookie,
    accountId: acc.body.data.id as string,
    expenseCatId: exp[0]?.id as string,
    secondExpenseCatId: exp[1]?.id as string,
  };
}

describe('Notifications & Financial Alerts Center (E4 / KAN-198..201)', () => {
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

  it('rechaza acceso sin sesión (401) y aísla alertas por workspace (404 en PATCH cruzado)', async () => {
    await request(server(context)).get(NOTIFICATIONS_API).expect(401);
    await request(server(context)).get(`${NOTIFICATIONS_API}/unread-count`).expect(401);
    await request(server(context)).post(`${NOTIFICATIONS_API}/evaluate`).send({}).expect(401);

    const ana = await setupUser(context, 'ana.notif.iso@example.com', 'Ana A');
    const bob = await setupUser(context, 'bob.notif.iso@example.com', 'Bob B');

    const created = await request(server(context))
      .post(NOTIFICATIONS_API)
      .set('Cookie', ana.cookie)
      .send({
        type: 'OVERDUE_DEBT',
        severity: 'CRITICAL',
        title: 'Deuda vencida Ana',
        message: 'Solo pertenece al workspace de Ana',
      })
      .expect(201);
    const alertId = created.body.data.id as string;

    const bobList = await request(server(context))
      .get(NOTIFICATIONS_API)
      .set('Cookie', bob.cookie)
      .expect(200);
    expect(bobList.body.data.items).toEqual([]);
    expect(bobList.body.data.unreadCount).toBe(0);

    const bobCount = await request(server(context))
      .get(`${NOTIFICATIONS_API}/unread-count`)
      .set('Cookie', bob.cookie)
      .expect(200);
    expect(bobCount.body.data.unreadCount).toBe(0);

    await request(server(context))
      .patch(`${NOTIFICATIONS_API}/${alertId}/read`)
      .set('Cookie', bob.cookie)
      .expect(404);
  });

  it('persiste alertas manuales con POST /notifications y respeta idempotencia por dedupeKey', async () => {
    const ana = await setupUser(context, 'ana.manual@example.com');
    const payload = {
      type: 'BUDGET_THRESHOLD',
      severity: 'WARNING',
      title: 'Presupuesto mercado 80%',
      message: 'Has consumido el 80% de tu presupuesto.',
      referenceType: 'budget',
      referenceId: 'budget-manual-1',
      dedupeKey: 'manual:budget:1:80',
      metadata: { usagePercent: 80, source: 'frontend' },
    };

    const first = await request(server(context))
      .post(NOTIFICATIONS_API)
      .set('Cookie', ana.cookie)
      .send(payload)
      .expect(201);
    expect(first.body.data).toMatchObject({
      type: 'BUDGET_THRESHOLD',
      severity: 'WARNING',
      title: payload.title,
      message: payload.message,
      referenceType: 'budget',
      referenceId: 'budget-manual-1',
      dedupeKey: 'manual:budget:1:80',
      metadata: { usagePercent: 80, source: 'frontend' },
      readAt: null,
      resolvedAt: null,
    });

    // Re-post con mismo dedupeKey no duplica fila
    const second = await request(server(context))
      .post(NOTIFICATIONS_API)
      .set('Cookie', ana.cookie)
      .send(payload)
      .expect(201);
    expect(second.body.data.id).toBe(first.body.data.id);

    const list = await request(server(context))
      .get(NOTIFICATIONS_API)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(list.body.data.total).toBe(1);
    expect(list.body.data.items).toHaveLength(1);
  });

  it('evalúa los 5 tipos de alerta idempotentemente, soporta filtros, lectura y auto-resolución/reactivación (KAN-198..201)', async () => {
    const ana = await setupUser(context, 'ana.engine@example.com');

    // 1. BUDGET_THRESHOLD: presupuesto activo con consumo >= 100% (WARNING + CRITICAL)
    await post(context, BUDGETS_API, ana.cookie, {
      categoryId: ana.expenseCatId,
      name: 'Alimentación',
      periodType: 'CUSTOM',
      startDate: daysFromNow(-15),
      endDate: daysFromNow(15),
      limitAmount: 100_000,
    });
    await post(context, TRANSACTIONS_API, ana.cookie, {
      type: 'EXPENSE',
      accountId: ana.accountId,
      categoryId: ana.expenseCatId,
      amount: 120_000,
      occurredAt: daysFromNow(-2),
      description: 'Compra que excede presupuesto',
    });

    // 2. UPCOMING_INSTALLMENT: deuda activa con nextDueDate en 3 días (WARNING)
    await post(context, DEBTS_API, ana.cookie, {
      name: 'Crédito Próximo',
      creditor: 'Banco Uno',
      type: 'BANK_LOAN',
      initialPrincipal: 1_000_000,
      annualRateBps: 1000,
      interestMethod: 'FRENCH',
      frequency: 'MONTHLY',
      totalInstallments: 12,
      startDate: daysFromNow(-30),
      nextDueDate: daysFromNow(3),
    });

    // 3. OVERDUE_DEBT: deuda activa con nextDueDate en el pasado (CRITICAL)
    await post(context, DEBTS_API, ana.cookie, {
      name: 'Crédito Vencido',
      creditor: 'Banco Dos',
      type: 'PERSONAL_LOAN',
      initialPrincipal: 800_000,
      annualRateBps: 1200,
      interestMethod: 'FRENCH',
      frequency: 'MONTHLY',
      totalInstallments: 12,
      startDate: daysFromNow(-40),
      nextDueDate: daysFromNow(-5),
    });

    // 4. UNUSUAL_SPENDING: 4 gastos normales + 1 pico en los últimos 30 días
    for (const [i, amount] of [39_000, 40_000, 41_000, 40_000].entries()) {
      await post(context, TRANSACTIONS_API, ana.cookie, {
        type: 'EXPENSE',
        accountId: ana.accountId,
        categoryId: ana.secondExpenseCatId,
        amount,
        occurredAt: daysFromNow(-(12 - i)),
        description: `Gasto normal ${i + 1}`,
      });
    }
    await post(context, TRANSACTIONS_API, ana.cookie, {
      type: 'EXPENSE',
      accountId: ana.accountId,
      categoryId: ana.secondExpenseCatId,
      amount: 260_000,
      occurredAt: daysFromNow(-1),
      description: 'Pico inusual reciente',
    });

    // 5. PENDING_SYNC: al menos 1 transacción DRAFT sin confirmar
    const draft = await post(context, TRANSACTIONS_API, ana.cookie, {
      type: 'EXPENSE',
      status: 'DRAFT',
      accountId: ana.accountId,
      categoryId: ana.expenseCatId,
      amount: 25_000,
      occurredAt: daysFromNow(-1),
      description: 'Borrador pendiente',
    });

    // Primera evaluación: crea los 5 tipos
    const eval1 = await post(context, `${NOTIFICATIONS_API}/evaluate`, ana.cookie, {}, 200);
    const types = new Set((eval1.items as Array<{ type: string }>).map((a) => a.type));
    expect(types).toEqual(
      new Set([
        'BUDGET_THRESHOLD',
        'UPCOMING_INSTALLMENT',
        'OVERDUE_DEBT',
        'UNUSUAL_SPENDING',
        'PENDING_SYNC',
      ]),
    );
    expect(eval1.createdCount).toBe(eval1.activeCount);
    const pendingAlert = (
      eval1.items as Array<{ type: string; severity: string; message: string; id: string }>
    ).find((a) => a.type === 'PENDING_SYNC');
    expect(pendingAlert?.severity).toBe('INFO');
    expect(pendingAlert?.message).toMatch(/^Tienes 1 movimiento pendiente de confirmar$/);

    // Segunda evaluación inmediata: idempotente, 0 duplicados
    const eval2 = await post(context, `${NOTIFICATIONS_API}/evaluate`, ana.cookie, {}, 200);
    expect(eval2.createdCount).toBe(0);
    expect(eval2.activeCount).toBe(eval1.activeCount);

    // Filtros: severity=CRITICAL, type=OVERDUE_DEBT, unreadOnly=true
    const critRes = await request(server(context))
      .get(`${NOTIFICATIONS_API}?severity=CRITICAL`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(critRes.body.data.items.length).toBeGreaterThanOrEqual(2);
    expect(
      critRes.body.data.items.every((a: { severity: string }) => a.severity === 'CRITICAL'),
    ).toBe(true);

    const overdueRes = await request(server(context))
      .get(`${NOTIFICATIONS_API}?type=OVERDUE_DEBT`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(overdueRes.body.data.items).toHaveLength(1);
    const overdueId = overdueRes.body.data.items[0].id as string;

    // Conteo inicial
    const countBefore = await request(server(context))
      .get(`${NOTIFICATIONS_API}/unread-count`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(countBefore.body.data.unreadCount).toBe(eval1.activeCount);
    expect(countBefore.body.data.byType.OVERDUE_DEBT).toBe(1);
    expect(countBefore.body.data.byType.PENDING_SYNC).toBe(1);
    expect(countBefore.body.data.bySeverity.INFO).toBe(1);

    // Marcar una alerta como leída decrementa unreadCount
    const markedOne = await request(server(context))
      .patch(`${NOTIFICATIONS_API}/${overdueId}/read`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(markedOne.body.data.readAt).not.toBeNull();

    const countAfterOne = await request(server(context))
      .get(`${NOTIFICATIONS_API}/unread-count`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(countAfterOne.body.data.unreadCount).toBe(eval1.activeCount - 1);

    // Marcar todas las de tipo BUDGET_THRESHOLD como leídas
    const markBudget = await request(server(context))
      .patch(`${NOTIFICATIONS_API}/read-all`)
      .set('Cookie', ana.cookie)
      .send({ type: 'BUDGET_THRESHOLD' })
      .expect(200);
    expect(markBudget.body.data.markedCount).toBeGreaterThanOrEqual(2);

    const unreadOnly = await request(server(context))
      .get(`${NOTIFICATIONS_API}?unreadOnly=true`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(unreadOnly.body.data.items.some((a: { id: string }) => a.id === overdueId)).toBe(false);
    expect(
      unreadOnly.body.data.items.some((a: { type: string }) => a.type === 'BUDGET_THRESHOLD'),
    ).toBe(false);

    // Auto-resolución: descartar DRAFT -> PENDING_SYNC pasa a resolvedAt !== null
    await request(server(context))
      .delete(`${TRANSACTIONS_API}/${draft.id}`)
      .set('Cookie', ana.cookie)
      .expect(204);

    const evalResolved = await post(context, `${NOTIFICATIONS_API}/evaluate`, ana.cookie, {}, 200);
    expect(evalResolved.resolvedCount).toBeGreaterThanOrEqual(1);

    const activePending = await request(server(context))
      .get(`${NOTIFICATIONS_API}?type=PENDING_SYNC`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(activePending.body.data.items).toHaveLength(0);

    const withResolved = await request(server(context))
      .get(`${NOTIFICATIONS_API}?type=PENDING_SYNC&includeResolved=true`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(withResolved.body.data.items).toHaveLength(1);
    expect(withResolved.body.data.items[0].resolvedAt).not.toBeNull();

    // Reactivación: crear un nuevo DRAFT y volver a evaluar reactiva la alerta PENDING_SYNC
    await post(context, TRANSACTIONS_API, ana.cookie, {
      type: 'EXPENSE',
      status: 'DRAFT',
      accountId: ana.accountId,
      categoryId: ana.expenseCatId,
      amount: 15_000,
      occurredAt: daysFromNow(0),
      description: 'Nuevo borrador',
    });
    const evalReactivated = await post(
      context,
      `${NOTIFICATIONS_API}/evaluate`,
      ana.cookie,
      {},
      200,
    );
    expect(evalReactivated.reactivatedCount).toBeGreaterThanOrEqual(1);
    const reactivatedList = await request(server(context))
      .get(`${NOTIFICATIONS_API}?type=PENDING_SYNC`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(reactivatedList.body.data.items).toHaveLength(1);
    expect(reactivatedList.body.data.items[0].resolvedAt).toBeNull();
    expect(reactivatedList.body.data.items[0].readAt).toBeNull();
  }, 120_000);
});
