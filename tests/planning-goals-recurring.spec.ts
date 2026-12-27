import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  LEDGER_REPOSITORY,
  type LedgerRepository,
} from '../src/modules/ledger/domain/ports/ledger.repository.js';
import { createTestApp, type TestApp } from './helpers/test-app.js';

const AUTH_API = '/api/v1/auth';
const ACCOUNTS_API = '/api/v1/accounts';
const CATEGORIES_API = '/api/v1/categories';
const TRANSACTIONS_API = '/api/v1/transactions';
const GOALS_API = '/api/v1/savings-goals';
const RULES_API = '/api/v1/recurring-rules';
const EXECUTIONS_API = '/api/v1/recurring-executions';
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
    .send({ email, password: 'secreto-seguro-123', displayName: 'Ana Metas' })
    .expect(201);
  const cookie = sessionCookieOf(reg);
  const workspaceId = reg.body.data.workspace.id as string;

  const savings = await request(server(context))
    .post(ACCOUNTS_API)
    .set('Cookie', cookie)
    .send({ name: 'Ahorros Meta', type: 'SAVINGS', initialBalance: 1_000_000 })
    .expect(201);

  const checking = await request(server(context))
    .post(ACCOUNTS_API)
    .set('Cookie', cookie)
    .send({ name: 'Corriente', type: 'CHECKING', initialBalance: 2_000_000 })
    .expect(201);

  return {
    cookie,
    workspaceId,
    savingsId: savings.body.data.id as string,
    checkingId: checking.body.data.id as string,
  };
}

describe('Metas de ahorro y transacciones recurrentes', () => {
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

  it('vincula aportes y retiros de metas a movimientos reales sin inflar patrimonio neto ni permitir exceder saldo', async () => {
    const ana = await setupUser(context, 'ana.goal@example.com');

    const goalRes = await request(server(context))
      .post(GOALS_API)
      .set('Cookie', ana.cookie)
      .send({
        accountId: ana.savingsId,
        name: 'Fondo emergencia',
        targetAmount: 1_500_000,
        targetDate: '2027-06-17T00:00:00.000Z',
        priority: 'HIGH',
      })
      .expect(201);
    const goalId = goalRes.body.data.id as string;

    // Aporte mediante asignación interna de saldo ya presente en cuenta de ahorros (600_000)
    const contrib1 = await request(server(context))
      .post(`${GOALS_API}/${goalId}/contributions`)
      .set('Cookie', ana.cookie)
      .send({ amount: 600_000, notes: 'Asignación inicial' })
      .expect(201);
    expect(contrib1.body.data).toMatchObject({
      accountId: ana.savingsId,
      sourceAccountId: ana.savingsId,
      destinationAccountId: ana.savingsId,
    });
    expect(contrib1.body.data.transactionId).toBeTruthy();

    // Intentar asignar más de lo disponible en la cuenta (1_000_000 - 600_000 = 400_000) -> 409
    await request(server(context))
      .post(`${GOALS_API}/${goalId}/contributions`)
      .set('Cookie', ana.cookie)
      .send({ amount: 500_000 })
      .expect(409);

    // Aporte desde otra cuenta (transferencia real desde Corriente -> Ahorros por 900_000, completa la meta)
    const contrib2 = await request(server(context))
      .post(`${GOALS_API}/${goalId}/contributions`)
      .set('Cookie', ana.cookie)
      .send({ sourceAccountId: ana.checkingId, amount: 900_000 })
      .expect(201);
    expect(contrib2.body.data).toMatchObject({
      accountId: ana.savingsId,
      sourceAccountId: ana.checkingId,
      destinationAccountId: ana.savingsId,
    });
    expect(contrib2.body.data.transactionId).toBeTruthy();

    const goalAfter = await request(server(context))
      .get(`${GOALS_API}/${goalId}`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(goalAfter.body.data).toMatchObject({
      accumulatedAmount: 1_500_000,
      remainingAmount: 0,
      progressPercent: 100,
      status: 'COMPLETED',
    });

    // Retiro superior al acumulado -> 409
    await request(server(context))
      .post(`${GOALS_API}/${goalId}/withdrawals`)
      .set('Cookie', ana.cookie)
      .send({ amount: 2_000_000 })
      .expect(409);

    // Retiro válido de 300_000 devuelve estado a ACTIVE
    await request(server(context))
      .post(`${GOALS_API}/${goalId}/withdrawals`)
      .set('Cookie', ana.cookie)
      .send({ amount: 300_000, notes: 'Imprevisto menor' })
      .expect(201);

    // Patrimonio neto sigue siendo exactamente 3_000_000 (1M ahorros + 2M corriente) sin doble conteo
    const netWorth = await request(server(context))
      .get('/api/v1/net-worth')
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(netWorth.body.data.byCurrency[0].netWorth).toBe(3_000_000);

    const ledger = context.app.get<LedgerRepository>(LEDGER_REPOSITORY);
    const check = await ledger.verifyGlobalBalanceInvariant(ana.workspaceId);
    expect(check.unbalancedTransactionIds).toEqual([]);
  });

  it('genera borradores recurrentes idempotentes sin mover saldos hasta confirmar y permite descartar', async () => {
    const ana = await setupUser(context, 'ana.rec@example.com');

    const cats = await request(server(context))
      .get(`${CATEGORIES_API}?type=EXPENSE`)
      .set('Cookie', ana.cookie)
      .expect(200);
    const expenseCatId = cats.body.data.items[0].id as string;

    // Regla mensual con dos ocurrencias vencidas (2026-10-15 y 2026-11-15) en timezone usuario
    const ruleRes = await request(server(context))
      .post(RULES_API)
      .set('Cookie', ana.cookie)
      .send({
        type: 'EXPENSE',
        accountId: ana.checkingId,
        categoryId: expenseCatId,
        amount: 100_000,
        description: 'Internet hogar',
        frequency: 'MONTHLY',
        startDate: '2026-10-15T15:00:00.000Z',
      })
      .expect(201);
    expect(ruleRes.body.data.timezone).toBe('America/Bogota');

    const gen1 = await request(server(context))
      .post(`${RULES_API}/generate-pending`)
      .set('Cookie', ana.cookie)
      .send({ upTo: '2026-11-20T00:00:00.000Z' })
      .expect(200);
    expect(gen1.body.data.generated).toHaveLength(2);

    // Reejecución idempotente: no crea duplicados
    const gen2 = await request(server(context))
      .post(`${RULES_API}/generate-pending`)
      .set('Cookie', ana.cookie)
      .send({ upTo: '2026-11-20T00:00:00.000Z' })
      .expect(200);
    expect(gen2.body.data.generated).toHaveLength(0);

    // Antes de confirmar, los borradores no afectan saldo (sigue en 2_000_000)
    const checkingBefore = await request(server(context))
      .get(`${ACCOUNTS_API}/${ana.checkingId}`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(checkingBefore.body.data.currentBalance).toBe(2_000_000);

    const execId1 = gen1.body.data.generated[0].id as string;
    const execId2 = gen1.body.data.generated[1].id as string;

    // Confirmar el primero -> publica en libro (saldo 1_900_000)
    const confirmed = await request(server(context))
      .post(`${EXECUTIONS_API}/${execId1}/confirm`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(confirmed.body.data.execution.status).toBe('CONFIRMED');
    expect(confirmed.body.data.transaction.status).toBe('POSTED');

    // Descartar el segundo -> elimina borrador y marca DISCARDED
    const discarded = await request(server(context))
      .post(`${EXECUTIONS_API}/${execId2}/discard`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(discarded.body.data.status).toBe('DISCARDED');

    const checkingAfter = await request(server(context))
      .get(`${ACCOUNTS_API}/${ana.checkingId}`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(checkingAfter.body.data.currentBalance).toBe(1_900_000);

    // No permite confirmar una ejecución ya descartada
    await request(server(context))
      .post(`${EXECUTIONS_API}/${execId2}/confirm`)
      .set('Cookie', ana.cookie)
      .expect(409);

    const drafts = await request(server(context))
      .get(`${TRANSACTIONS_API}?status=DRAFT`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(drafts.body.data.items).toHaveLength(0);
  });

  it('expone sourceAccountId y destinationAccountId reales en historial de aportes y retiros sin alterar accountId (KAN-327)', async () => {
    const ana = await setupUser(context, 'ana.kan327@example.com');

    // Meta asociada a Ahorros Meta (savingsId), distinta de Corriente (checkingId = Origen QA)
    const goalRes = await request(server(context))
      .post(GOALS_API)
      .set('Cookie', ana.cookie)
      .send({
        accountId: ana.savingsId,
        name: 'Meta QA Origen',
        targetAmount: 1_000_000,
        priority: 'MEDIUM',
      })
      .expect(201);
    const goalId = goalRes.body.data.id as string;

    // 1. Aporte de $300.000 con cuenta origen distinta (Corriente -> Ahorros Meta)
    const externalContrib = await request(server(context))
      .post(`${GOALS_API}/${goalId}/contributions`)
      .set('Cookie', ana.cookie)
      .send({
        sourceAccountId: ana.checkingId,
        amount: 300_000,
        occurredAt: '2026-12-20T15:00:00.000Z',
        notes: 'Aporte desde origen distinto',
      })
      .expect(201);
    expect(externalContrib.body.data).toMatchObject({
      kind: 'CONTRIBUTION',
      accountId: ana.savingsId,
      sourceAccountId: ana.checkingId,
      destinationAccountId: ana.savingsId,
      amount: 300_000,
    });

    // 2. Aporte vinculado a una transferencia ya existente (Corriente -> Ahorros Meta por $200.000)
    const existingTransfer = await request(server(context))
      .post(TRANSACTIONS_API)
      .set('Cookie', ana.cookie)
      .send({
        type: 'TRANSFER',
        accountId: ana.checkingId,
        destinationAccountId: ana.savingsId,
        amount: 200_000,
        occurredAt: '2026-12-21T15:00:00.000Z',
        description: 'Transferencia previa a ahorro',
      })
      .expect(201);

    const linkedContrib = await request(server(context))
      .post(`${GOALS_API}/${goalId}/contributions`)
      .set('Cookie', ana.cookie)
      .send({
        transactionId: existingTransfer.body.data.id,
        amount: 200_000,
        occurredAt: '2026-12-21T16:00:00.000Z',
        notes: 'Aporte vinculado a transferencia',
      })
      .expect(201);
    expect(linkedContrib.body.data).toMatchObject({
      kind: 'CONTRIBUTION',
      accountId: ana.savingsId,
      sourceAccountId: ana.checkingId,
      destinationAccountId: ana.savingsId,
      amount: 200_000,
    });

    // 3. Retiro de $100.000 hacia cuenta destino distinta (Ahorros Meta -> Corriente)
    const externalWithdraw = await request(server(context))
      .post(`${GOALS_API}/${goalId}/withdrawals`)
      .set('Cookie', ana.cookie)
      .send({
        destinationAccountId: ana.checkingId,
        amount: 100_000,
        occurredAt: '2026-12-22T15:00:00.000Z',
        notes: 'Retiro hacia cuenta distinta',
      })
      .expect(201);
    expect(externalWithdraw.body.data).toMatchObject({
      kind: 'WITHDRAWAL',
      accountId: ana.savingsId,
      sourceAccountId: ana.savingsId,
      destinationAccountId: ana.checkingId,
      amount: 100_000,
    });

    // 4. Retiro interno (sin cuenta destino) -> origen y destino son la cuenta de la meta
    const internalWithdraw = await request(server(context))
      .post(`${GOALS_API}/${goalId}/withdrawals`)
      .set('Cookie', ana.cookie)
      .send({
        amount: 50_000,
        occurredAt: '2026-12-23T15:00:00.000Z',
        notes: 'Retiro interno',
      })
      .expect(201);
    expect(internalWithdraw.body.data).toMatchObject({
      kind: 'WITHDRAWAL',
      accountId: ana.savingsId,
      sourceAccountId: ana.savingsId,
      destinationAccountId: ana.savingsId,
      amount: 50_000,
    });

    // 5. GET /savings-goals/:id/contributions devuelve todos con sus cuentas reales (orden desc)
    const history = await request(server(context))
      .get(`${GOALS_API}/${goalId}/contributions`)
      .set('Cookie', ana.cookie)
      .expect(200);

    const items = history.body.data.items as Array<{
      id: string;
      kind: string;
      accountId: string;
      sourceAccountId: string;
      destinationAccountId: string;
      amount: number;
    }>;
    expect(items).toHaveLength(4);

    const byId = new Map(items.map((item) => [item.id, item]));
    expect(byId.get(externalContrib.body.data.id)).toMatchObject({
      accountId: ana.savingsId,
      sourceAccountId: ana.checkingId,
      destinationAccountId: ana.savingsId,
    });
    expect(byId.get(linkedContrib.body.data.id)).toMatchObject({
      accountId: ana.savingsId,
      sourceAccountId: ana.checkingId,
      destinationAccountId: ana.savingsId,
    });
    expect(byId.get(externalWithdraw.body.data.id)).toMatchObject({
      accountId: ana.savingsId,
      sourceAccountId: ana.savingsId,
      destinationAccountId: ana.checkingId,
    });
    expect(byId.get(internalWithdraw.body.data.id)).toMatchObject({
      accountId: ana.savingsId,
      sourceAccountId: ana.savingsId,
      destinationAccountId: ana.savingsId,
    });

    // 6. Saldos reales intactos: Corriente = 2M - 300k - 200k + 100k = 1.6M; Ahorros = 1M + 300k + 200k - 100k = 1.4M
    const checkingAfter = await request(server(context))
      .get(`${ACCOUNTS_API}/${ana.checkingId}`)
      .set('Cookie', ana.cookie)
      .expect(200);
    const savingsAfter = await request(server(context))
      .get(`${ACCOUNTS_API}/${ana.savingsId}`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(checkingAfter.body.data.currentBalance).toBe(1_600_000);
    expect(savingsAfter.body.data.currentBalance).toBe(1_400_000);
  });
});
