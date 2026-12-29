import { sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  LEDGER_REPOSITORY,
  type LedgerRepository,
} from '../src/modules/ledger/domain/ports/ledger.repository.js';
import { debtPayments, transactions } from '../src/shared/infrastructure/database/schema/index.js';
import { createTestApp, type TestApp } from './helpers/test-app.js';

const AUTH_API = '/api/v1/auth';
const ACCOUNTS_API = '/api/v1/accounts';
const DEBTS_API = '/api/v1/debts';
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

async function setupUserAndAccount(context: TestApp, email: string) {
  const reg = await request(server(context))
    .post(`${AUTH_API}/register`)
    .send({ email, password: 'secreto-seguro-123', displayName: 'Ana Deudas' })
    .expect(201);
  const cookie = sessionCookieOf(reg);
  const workspaceId = reg.body.data.workspace.id as string;

  const bank = await request(server(context))
    .post(ACCOUNTS_API)
    .set('Cookie', cookie)
    .send({ name: 'Banco Principal', type: 'CHECKING', initialBalance: 5_000_000 })
    .expect(201);

  return { cookie, workspaceId, accountId: bank.body.data.id as string };
}

describe('Deudas, pagos desglosados, amortización y simulación', () => {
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

  it('registra pagos desglosados (capital/interés/seguros/comisiones) con asientos balanceados y bloquea sobrepago de capital', async () => {
    const ana = await setupUserAndAccount(context, 'ana.debt1@example.com');

    const debtRes = await request(server(context))
      .post(DEBTS_API)
      .set('Cookie', ana.cookie)
      .send({
        name: 'Crédito Vehículo',
        creditor: 'Banco Occidente',
        type: 'BANK_LOAN',
        initialPrincipal: 1_200_000,
        annualRateBps: 1200,
        interestMethod: 'FRENCH',
        frequency: 'MONTHLY',
        totalInstallments: 12,
        startDate: '2026-12-01T00:00:00.000Z',
      })
      .expect(201);
    const debtId = debtRes.body.data.id as string;
    expect(debtRes.body.data.remainingPrincipal).toBe(1_200_000);

    // Pago cuota 1: 100_000 capital + 12_000 interés + 5_000 seguro + 3_000 comisión = 120_000
    const pay = await request(server(context))
      .post(`${DEBTS_API}/${debtId}/payments`)
      .set('Cookie', ana.cookie)
      .send({
        sourceAccountId: ana.accountId,
        principalAmount: 100_000,
        interestAmount: 12_000,
        insuranceAmount: 5_000,
        feesAmount: 3_000,
        occurredAt: '2026-12-15T12:00:00.000Z',
        notes: 'Cuota 1',
      })
      .expect(201);
    expect(pay.body.data.totalAmount).toBe(120_000);

    const detail = await request(server(context))
      .get(`${DEBTS_API}/${debtId}`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(detail.body.data.paidPrincipal).toBe(100_000);
    expect(detail.body.data.remainingPrincipal).toBe(1_100_000);

    // Saldo de cuenta bajó exactamente 120_000
    const bankAfter = await request(server(context))
      .get(`${ACCOUNTS_API}/${ana.accountId}`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(bankAfter.body.data.currentBalance).toBe(4_880_000);

    // Sobrepago de capital > 1_100_000 -> 409
    await request(server(context))
      .post(`${DEBTS_API}/${debtId}/payments`)
      .set('Cookie', ana.cookie)
      .send({
        sourceAccountId: ana.accountId,
        principalAmount: 1_150_000,
        occurredAt: '2026-12-16T12:00:00.000Z',
      })
      .expect(409);

    // Invariante global del libro contable intacto
    const ledger = context.app.get<LedgerRepository>(LEDGER_REPOSITORY);
    const check = await ledger.verifyGlobalBalanceInvariant(ana.workspaceId);
    expect(check.unbalancedTransactionIds).toEqual([]);
    expect(check.totalDebit).toBe(check.totalCredit);
  });

  it('calcula tabla de amortización con política de redondeo y simula abonos extra sin efectos laterales', async () => {
    const ana = await setupUserAndAccount(context, 'ana.debt2@example.com');

    const debtRes = await request(server(context))
      .post(DEBTS_API)
      .set('Cookie', ana.cookie)
      .send({
        name: 'Préstamo Personal',
        creditor: 'Cooperativa',
        type: 'PERSONAL_LOAN',
        initialPrincipal: 2_400_000,
        annualRateBps: 1800,
        interestMethod: 'FRENCH',
        frequency: 'MONTHLY',
        totalInstallments: 24,
        startDate: '2026-12-01T00:00:00.000Z',
      })
      .expect(201);
    const debtId = debtRes.body.data.id as string;

    const amort = await request(server(context))
      .get(`${DEBTS_API}/${debtId}/amortization`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(amort.body.data.roundingPolicy).toBe('HALF_UP_MINOR_UNITS');
    expect(amort.body.data.installments).toHaveLength(24);
    expect(amort.body.data.installments[23].closingBalance).toBe(0);

    const txCountBefore = await context.db
      .select({ count: sql<string>`count(*)::text` })
      .from(transactions);
    const payCountBefore = await context.db
      .select({ count: sql<string>`count(*)::text` })
      .from(debtPayments);

    // Simulación read-only con abono único + recurrente
    const sim = await request(server(context))
      .post(`${DEBTS_API}/${debtId}/simulate`)
      .set('Cookie', ana.cookie)
      .send({
        strategy: 'REDUCE_TERM',
        oneTimeExtraAmount: 500_000,
        recurringExtraAmount: 50_000,
        applyAtInstallment: 1,
      })
      .expect(200);

    expect(sim.body.data.readOnly).toBe(true);
    expect(sim.body.data.simulationToken).toMatch(/^sim_/);
    expect(sim.body.data.savings.interestSaved).toBeGreaterThan(0);
    expect(sim.body.data.savings.installmentsSaved).toBeGreaterThan(0);

    // Ninguna transacción ni pago nuevo creado tras simular
    const txCountAfter = await context.db
      .select({ count: sql<string>`count(*)::text` })
      .from(transactions);
    const payCountAfter = await context.db
      .select({ count: sql<string>`count(*)::text` })
      .from(debtPayments);
    expect(txCountAfter[0]?.count).toBe(txCountBefore[0]?.count);
    expect(payCountAfter[0]?.count).toBe(payCountBefore[0]?.count);
  });

  it('rechaza cuotas que no cubren el interés del primer periodo y alinea resumen y amortización (KAN-305)', async () => {
    const ana = await setupUserAndAccount(context, 'ana.kan305@example.com');

    // Caso QA: $10.000.000 al 60% anual (5% mensual = $500.000 interés primer mes), 24 cuotas, cuota $100.000
    const belowInterest = await request(server(context))
      .post(DEBTS_API)
      .set('Cookie', ana.cookie)
      .send({
        name: 'Préstamo Tasa Alta',
        creditor: 'Banco QA',
        type: 'BANK_LOAN',
        initialPrincipal: 10_000_000,
        annualRateBps: 6000,
        interestMethod: 'FRENCH',
        installmentAmount: 100_000,
        frequency: 'MONTHLY',
        totalInstallments: 24,
        startDate: '2026-12-01T00:00:00.000Z',
      })
      .expect(400);
    expect(belowInterest.body.errors.code).toBe('DEBT_INSTALLMENT_BELOW_INTEREST');
    expect(belowInterest.body.message).toContain('interés del primer periodo');

    // Cuota igual al interés ($500.000) tampoco amortiza capital -> 400
    const equalInterest = await request(server(context))
      .post(DEBTS_API)
      .set('Cookie', ana.cookie)
      .send({
        name: 'Préstamo Tasa Alta',
        creditor: 'Banco QA',
        type: 'BANK_LOAN',
        initialPrincipal: 10_000_000,
        annualRateBps: 6000,
        interestMethod: 'FRENCH',
        installmentAmount: 500_000,
        frequency: 'MONTHLY',
        totalInstallments: 24,
        startDate: '2026-12-01T00:00:00.000Z',
      })
      .expect(400);
    expect(equalInterest.body.errors.code).toBe('DEBT_INSTALLMENT_BELOW_INTEREST');

    // Cuota válida personalizada ($800.000 > $500.000) -> resumen y tabla de amortización usan el mismo valor
    const valid = await request(server(context))
      .post(DEBTS_API)
      .set('Cookie', ana.cookie)
      .send({
        name: 'Préstamo Tasa Alta',
        creditor: 'Banco QA',
        type: 'BANK_LOAN',
        initialPrincipal: 10_000_000,
        annualRateBps: 6000,
        interestMethod: 'FRENCH',
        installmentAmount: 800_000,
        frequency: 'MONTHLY',
        totalInstallments: 24,
        startDate: '2026-12-01T00:00:00.000Z',
      })
      .expect(201);
    expect(valid.body.data.installmentAmount).toBe(800_000);

    const amort = await request(server(context))
      .get(`${DEBTS_API}/${valid.body.data.id}/amortization`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(amort.body.data.installments[0].interestAmount).toBe(500_000);
    expect(amort.body.data.installments[0].totalPayment).toBe(800_000);
    expect(amort.body.data.installments.at(-1).closingBalance).toBe(0);
  });
});
