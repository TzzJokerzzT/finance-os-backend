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

async function setupUser(context: TestApp, email: string) {
  const reg = await request(server(context))
    .post(`${AUTH_API}/register`)
    .send({ email, password: 'secreto-seguro-123', displayName: 'Ana Tarjetas' })
    .expect(201);

  const cookie = sessionCookieOf(reg);
  const workspaceId = reg.body.data.workspace.id as string;

  const cats = await request(server(context)).get(CATEGORIES_API).set('Cookie', cookie).expect(200);
  const catList = cats.body.data.items as Array<{ id: string; type: string }>;

  return {
    cookie,
    workspaceId,
    incomeCatId: catList.find((c) => c.type === 'INCOME')?.id as string,
    expenseCatId: catList.find((c) => c.type === 'EXPENSE')?.id as string,
  };
}

describe('Tarjetas de crédito, saldos históricos, patrimonio neto e historial paginado', () => {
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

  it('opera tarjetas de crédito como pasivo, valida cupo/deuda y no duplica gasto al pagar', async () => {
    const ana = await setupUser(context, 'ana.cc@example.com');

    const bank = await request(server(context))
      .post(ACCOUNTS_API)
      .set('Cookie', ana.cookie)
      .send({ name: 'Banco', type: 'CHECKING', initialBalance: 2_000_000 })
      .expect(201);

    const card = await request(server(context))
      .post(ACCOUNTS_API)
      .set('Cookie', ana.cookie)
      .send({
        name: 'Visa Oro',
        type: 'CREDIT_CARD',
        initialBalance: 0,
        creditLimit: 1_000_000,
        billingDay: 15,
        paymentDueDay: 28,
      })
      .expect(201);

    const bankId = bank.body.data.id as string;
    const cardId = card.body.data.id as string;

    expect(card.body.data).toMatchObject({
      nature: 'LIABILITY',
      currentBalance: 0,
      creditLimit: 1_000_000,
      availableCredit: 1_000_000,
    });

    // Compra a 3 cuotas por 600_000
    const purchase = await request(server(context))
      .post(`${ACCOUNTS_API}/${cardId}/credit-card/purchase`)
      .set('Cookie', ana.cookie)
      .send({
        categoryId: ana.expenseCatId,
        amount: 600_000,
        installments: 3,
        occurredAt: '2026-12-10T10:00:00.000Z',
        description: 'Electrodoméstico 3 cuotas',
      })
      .expect(201);

    expect(purchase.body.data.type).toBe('CREDIT_CARD_PURCHASE');
    expect(purchase.body.data.installments).toBe(3);

    // Compra que excede cupo disponible (400_000) -> 409
    await request(server(context))
      .post(`${ACCOUNTS_API}/${cardId}/credit-card/purchase`)
      .set('Cookie', ana.cookie)
      .send({
        categoryId: ana.expenseCatId,
        amount: 500_000,
        occurredAt: '2026-12-11T10:00:00.000Z',
        description: 'Excede cupo',
      })
      .expect(409);

    // Pago superior a la deuda (600_000) -> 409
    await request(server(context))
      .post(`${ACCOUNTS_API}/${cardId}/credit-card/payment`)
      .set('Cookie', ana.cookie)
      .send({
        sourceAccountId: bankId,
        amount: 700_000,
        occurredAt: '2026-12-12T10:00:00.000Z',
        description: 'Pago excesivo',
      })
      .expect(409);

    // Pago válido de 250_000 desde Banco (no genera categoría de gasto nueva)
    const payment = await request(server(context))
      .post(`${ACCOUNTS_API}/${cardId}/credit-card/payment`)
      .set('Cookie', ana.cookie)
      .send({
        sourceAccountId: bankId,
        amount: 250_000,
        occurredAt: '2026-12-12T10:00:00.000Z',
        description: 'Abono tarjeta',
      })
      .expect(201);

    expect(payment.body.data.type).toBe('CREDIT_CARD_PAYMENT');
    expect(payment.body.data.categoryId).toBeNull();

    // Verificar saldos y patrimonio neto:
    // Banco = 2_000_000 - 250_000 = 1_750_000
    // Visa deuda = 600_000 - 250_000 = 350_000 (disponible = 650_000)
    // NetWorth = 1_750_000 - 350_000 = 1_400_000 (equivalente a 2_000_000 - 600_000 de gasto real)
    const netWorth = await request(server(context))
      .get('/api/v1/net-worth')
      .set('Cookie', ana.cookie)
      .expect(200);

    expect(netWorth.body.data.byCurrency).toEqual([
      {
        currency: 'COP',
        totalAssets: 1_750_000,
        totalLiabilities: 350_000,
        netWorth: 1_400_000,
      },
    ]);

    const cardAfter = (
      netWorth.body.data.accounts as Array<{
        accountId: string;
        balance: number;
        availableCredit: number;
      }>
    ).find((a) => a.accountId === cardId);
    expect(cardAfter?.balance).toBe(350_000);
    expect(cardAfter?.availableCredit).toBe(650_000);

    // Verificar invariante global del libro
    const ledger = context.app.get<LedgerRepository>(LEDGER_REPOSITORY);
    const check = await ledger.verifyGlobalBalanceInvariant(ana.workspaceId);
    expect(check.unbalancedTransactionIds).toEqual([]);
    expect(check.totalDebit).toBe(check.totalCredit);
  });

  it('reconstruye saldos históricos por fecha asOf tras ingresos, gastos, transferencias y reversiones', async () => {
    const ana = await setupUser(context, 'ana.hist@example.com');

    const accRes = await request(server(context))
      .post(ACCOUNTS_API)
      .set('Cookie', ana.cookie)
      .send({
        name: 'Cuenta Histórica',
        type: 'SAVINGS',
        initialBalance: 100_000,
        openedAt: '2026-12-01T00:00:00.000Z',
      })
      .expect(201);
    const accId = accRes.body.data.id as string;

    const otherRes = await request(server(context))
      .post(ACCOUNTS_API)
      .set('Cookie', ana.cookie)
      .send({
        name: 'Efectivo',
        type: 'CASH',
        initialBalance: 0,
        openedAt: '2026-12-01T00:00:00.000Z',
      })
      .expect(201);
    const otherId = otherRes.body.data.id as string;

    // 2026-12-05: +500_000 ingreso -> 600_000
    await request(server(context))
      .post(TRANSACTIONS_API)
      .set('Cookie', ana.cookie)
      .send({
        type: 'INCOME',
        accountId: accId,
        categoryId: ana.incomeCatId,
        amount: 500_000,
        occurredAt: '2026-12-05T12:00:00.000Z',
        description: 'Ingreso 1',
      })
      .expect(201);

    // 2026-12-10: -200_000 gasto -> 400_000
    const exp = await request(server(context))
      .post(TRANSACTIONS_API)
      .set('Cookie', ana.cookie)
      .send({
        type: 'EXPENSE',
        accountId: accId,
        categoryId: ana.expenseCatId,
        amount: 200_000,
        occurredAt: '2026-12-10T12:00:00.000Z',
        description: 'Gasto 1',
      })
      .expect(201);

    // 2026-12-15: -100_000 transferencia a Efectivo -> 300_000 (Efectivo 100_000)
    await request(server(context))
      .post(TRANSACTIONS_API)
      .set('Cookie', ana.cookie)
      .send({
        type: 'TRANSFER',
        accountId: accId,
        destinationAccountId: otherId,
        amount: 100_000,
        occurredAt: '2026-12-15T12:00:00.000Z',
        description: 'Traslado',
      })
      .expect(201);

    // Reversión del gasto de 200_000 (queda con fecha now = 2026-12-16+)
    await request(server(context))
      .post(`${TRANSACTIONS_API}/${exp.body.data.id}/reverse`)
      .set('Cookie', ana.cookie)
      .send({ reason: 'Devolución comercio' })
      .expect(200);

    const atDec06 = await request(server(context))
      .get('/api/v1/balances?asOf=2026-12-06T23:59:59.000Z')
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(atDec06.body.data.byCurrency[0].netWorth).toBe(600_000);

    const atDec11 = await request(server(context))
      .get('/api/v1/balances?asOf=2026-12-11T23:59:59.000Z')
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(atDec11.body.data.byCurrency[0].netWorth).toBe(400_000);

    const atDec15 = await request(server(context))
      .get('/api/v1/balances?asOf=2026-12-15T23:59:59.000Z')
      .set('Cookie', ana.cookie)
      .expect(200);
    // La transferencia mueve 100_000 entre cuentas propias: netWorth sigue en 400_000
    expect(atDec15.body.data.byCurrency[0].netWorth).toBe(400_000);
    expect(
      (atDec15.body.data.accounts as Array<{ accountId: string; balance: number }>).find(
        (a) => a.accountId === accId,
      )?.balance,
    ).toBe(300_000);

    // Sin asOf (presente, tras la reversión): 400_000 + 200_000 = 600_000
    const current = await request(server(context))
      .get('/api/v1/balances')
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(current.body.data.byCurrency[0].netWorth).toBe(600_000);
  });

  it('pagina historial de transacciones de forma estable por cursor y aplica filtros combinados', async () => {
    const ana = await setupUser(context, 'ana.page@example.com');

    const acc = await request(server(context))
      .post(ACCOUNTS_API)
      .set('Cookie', ana.cookie)
      .send({ name: 'Principal', type: 'CHECKING', initialBalance: 5_000_000 })
      .expect(201);
    const accId = acc.body.data.id as string;

    // Insertar 5 gastos ordenados por fecha
    for (let i = 1; i <= 5; i++) {
      await request(server(context))
        .post(TRANSACTIONS_API)
        .set('Cookie', ana.cookie)
        .send({
          type: 'EXPENSE',
          accountId: accId,
          categoryId: ana.expenseCatId,
          amount: i * 10_000,
          occurredAt: `2026-12-0${i}T12:00:00.000Z`,
          description: i % 2 === 0 ? `Café especial #${i}` : `Transporte #${i}`,
        })
        .expect(201);
    }

    // Página 1 (limit=2)
    const p1 = await request(server(context))
      .get(`${TRANSACTIONS_API}?limit=2&sortBy=occurredAt&sortDir=desc`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(p1.body.data.items).toHaveLength(2);
    expect(p1.body.data.nextCursor).toBeTruthy();

    // Insertar un registro NUEVO más reciente mientras el usuario navega a la página 2:
    // con keyset/cursor, la página 2 NO debe repetir el elemento #4 de la página 1.
    await request(server(context))
      .post(TRANSACTIONS_API)
      .set('Cookie', ana.cookie)
      .send({
        type: 'EXPENSE',
        accountId: accId,
        categoryId: ana.expenseCatId,
        amount: 99_000,
        occurredAt: '2026-12-20T12:00:00.000Z',
        description: 'Inserción concurrente',
      })
      .expect(201);

    const p2 = await request(server(context))
      .get(
        `${TRANSACTIONS_API}?limit=2&sortBy=occurredAt&sortDir=desc&cursor=${encodeURIComponent(p1.body.data.nextCursor)}`,
      )
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(p2.body.data.items).toHaveLength(2);

    const p1Ids = new Set((p1.body.data.items as Array<{ id: string }>).map((x) => x.id));
    for (const item of p2.body.data.items as Array<{ id: string }>) {
      expect(p1Ids.has(item.id)).toBe(false);
    }

    // Filtro por texto search
    const filtered = await request(server(context))
      .get(`${TRANSACTIONS_API}?search=Caf%C3%A9`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(filtered.body.data.items).toHaveLength(2);
  });
});
