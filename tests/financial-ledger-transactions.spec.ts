import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  LEDGER_REPOSITORY,
  type LedgerRepository,
} from '../src/modules/ledger/domain/ports/ledger.repository.js';
import {
  TRANSACTION_REPOSITORY,
  type TransactionRepository,
} from '../src/modules/transactions/domain/ports/transaction.repository.js';
import {
  auditLogs,
  journalEntries,
  transactions,
} from '../src/shared/infrastructure/database/schema/index.js';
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
): Promise<{ cookie: string; workspaceId: string; userId: string }> {
  const reg = await request(server(context))
    .post(`${AUTH_API}/register`)
    .send({ email, password: 'secreto-seguro-123', displayName })
    .expect(201);

  return {
    cookie: sessionCookieOf(reg),
    workspaceId: reg.body.data.workspace.id as string,
    userId: reg.body.data.user.id as string,
  };
}

async function setupUserWithAccountsAndCategories(
  context: TestApp,
  email: string,
  displayName: string,
) {
  const { cookie, workspaceId, userId } = await registerUser(context, email, displayName);

  const checking = await request(server(context))
    .post(ACCOUNTS_API)
    .set('Cookie', cookie)
    .send({ name: 'Corriente', type: 'CHECKING', initialBalance: 1_000_000 })
    .expect(201);

  const savings = await request(server(context))
    .post(ACCOUNTS_API)
    .set('Cookie', cookie)
    .send({ name: 'Ahorros', type: 'SAVINGS', initialBalance: 500_000 })
    .expect(201);

  const cats = await request(server(context)).get(CATEGORIES_API).set('Cookie', cookie).expect(200);

  const catList = cats.body.data.items as Array<{ id: string; type: string; name: string }>;
  const incomeCat = catList.find((c) => c.type === 'INCOME');
  const expenseCat = catList.find((c) => c.type === 'EXPENSE');

  return {
    cookie,
    workspaceId,
    userId,
    checkingId: checking.body.data.id as string,
    checkingLedgerId: checking.body.data.ledgerAccountId as string,
    savingsId: savings.body.data.id as string,
    incomeCatId: incomeCat?.id as string,
    expenseCatId: expenseCat?.id as string,
  };
}

describe('Libro contable, transacciones, ajustes, borradores y reversiones', () => {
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

  it('registra INCOME, EXPENSE con etiquetas y TRANSFER idempotente manteniendo invariante global del libro', async () => {
    const ana = await setupUserWithAccountsAndCategories(context, 'ana@example.com', 'Ana Pérez');

    // INCOME con clave de idempotencia
    const income1 = await request(server(context))
      .post(TRANSACTIONS_API)
      .set('Cookie', ana.cookie)
      .send({
        type: 'INCOME',
        accountId: ana.checkingId,
        categoryId: ana.incomeCatId,
        amount: 2_000_000,
        occurredAt: '2026-12-10T10:00:00.000Z',
        description: 'Salario diciembre',
        idempotencyKey: 'inc-dec-2026',
      })
      .expect(201);

    // Reenvío con la misma clave de idempotencia -> mismo ID sin duplicar
    const income2 = await request(server(context))
      .post(TRANSACTIONS_API)
      .set('Cookie', ana.cookie)
      .send({
        type: 'INCOME',
        accountId: ana.checkingId,
        categoryId: ana.incomeCatId,
        amount: 2_000_000,
        occurredAt: '2026-12-10T10:00:00.000Z',
        description: 'Salario diciembre',
        idempotencyKey: 'inc-dec-2026',
      })
      .expect(201);

    expect(income2.body.data.id).toBe(income1.body.data.id);
    expect(income1.body.data.journalEntries).toHaveLength(2);

    // EXPENSE con notas y etiquetas
    const expense = await request(server(context))
      .post(TRANSACTIONS_API)
      .set('Cookie', ana.cookie)
      .send({
        type: 'EXPENSE',
        accountId: ana.checkingId,
        categoryId: ana.expenseCatId,
        amount: 300_000,
        occurredAt: '2026-12-11T12:00:00.000Z',
        description: 'Mercado',
        notes: 'Compra quincenal',
        tags: ['Hogar', 'Comida', 'hogar'],
      })
      .expect(201);
    expect(expense.body.data.tags).toEqual(['comida', 'hogar']);

    // Rechaza transferencia a la misma cuenta
    await request(server(context))
      .post(TRANSACTIONS_API)
      .set('Cookie', ana.cookie)
      .send({
        type: 'TRANSFER',
        accountId: ana.checkingId,
        destinationAccountId: ana.checkingId,
        amount: 100_000,
        occurredAt: '2026-12-12T12:00:00.000Z',
        description: 'Inválida',
      })
      .expect(400);

    // TRANSFER válida entre checking y savings
    await request(server(context))
      .post(TRANSACTIONS_API)
      .set('Cookie', ana.cookie)
      .send({
        type: 'TRANSFER',
        accountId: ana.checkingId,
        destinationAccountId: ana.savingsId,
        amount: 400_000,
        occurredAt: '2026-12-12T12:00:00.000Z',
        description: 'Ahorro mensual',
      })
      .expect(201);

    // Saldos finales:
    // checking: 1_000_000 + 2_000_000 - 300_000 - 400_000 = 2_300_000
    // savings: 500_000 + 400_000 = 900_000
    const checkingAfter = await request(server(context))
      .get(`${ACCOUNTS_API}/${ana.checkingId}`)
      .set('Cookie', ana.cookie)
      .expect(200);
    const savingsAfter = await request(server(context))
      .get(`${ACCOUNTS_API}/${ana.savingsId}`)
      .set('Cookie', ana.cookie)
      .expect(200);

    expect(checkingAfter.body.data.currentBalance).toBe(2_300_000);
    expect(savingsAfter.body.data.currentBalance).toBe(900_000);

    // Invariante global del libro: cada transacción y el agregado cuadran débitos = créditos
    const ledgerRepo = context.app.get<LedgerRepository>(LEDGER_REPOSITORY);
    const check = await ledgerRepo.verifyGlobalBalanceInvariant(ana.workspaceId);
    expect(check.totalTransactionsChecked).toBe(3);
    expect(check.unbalancedTransactionIds).toEqual([]);
    expect(check.totalDebit).toBe(check.totalCredit);
    expect(check.totalDebit).toBe(2_700_000n);
  });

  it('maneja borradores sin afectar saldos, publica atómicamente, bloquea edición de POSTED y permite descartar', async () => {
    const ana = await setupUserWithAccountsAndCategories(
      context,
      'ana.draft@example.com',
      'Ana Draft',
    );

    // Crear DRAFT
    const draft = await request(server(context))
      .post(TRANSACTIONS_API)
      .set('Cookie', ana.cookie)
      .send({
        type: 'EXPENSE',
        status: 'DRAFT',
        accountId: ana.checkingId,
        categoryId: ana.expenseCatId,
        amount: 100_000,
        occurredAt: '2026-12-13T10:00:00.000Z',
        description: 'Borrador inicial',
      })
      .expect(201);
    const draftId = draft.body.data.id as string;
    expect(draft.body.data.status).toBe('DRAFT');
    expect(draft.body.data.journalEntries).toEqual([]);

    // El borrador no afecta el saldo de la cuenta
    const beforePublish = await request(server(context))
      .get(`${ACCOUNTS_API}/${ana.checkingId}`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(beforePublish.body.data.currentBalance).toBe(1_000_000);

    // Editar borrador
    const edited = await request(server(context))
      .patch(`${TRANSACTIONS_API}/${draftId}`)
      .set('Cookie', ana.cookie)
      .send({ amount: 150_000, description: 'Borrador corregido' })
      .expect(200);
    expect(edited.body.data.amount).toBe(150_000);

    // Publicar borrador (idempotente)
    const pub1 = await request(server(context))
      .post(`${TRANSACTIONS_API}/${draftId}/publish`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(pub1.body.data.status).toBe('POSTED');
    expect(pub1.body.data.journalEntries).toHaveLength(2);

    const pub2 = await request(server(context))
      .post(`${TRANSACTIONS_API}/${draftId}/publish`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(pub2.body.data.status).toBe('POSTED');

    // POSTED es inmutable (PATCH y DELETE -> 409)
    await request(server(context))
      .patch(`${TRANSACTIONS_API}/${draftId}`)
      .set('Cookie', ana.cookie)
      .send({ amount: 999_999 })
      .expect(409);

    await request(server(context))
      .delete(`${TRANSACTIONS_API}/${draftId}`)
      .set('Cookie', ana.cookie)
      .expect(409);

    // Crear y descartar otro borrador
    const draft2 = await request(server(context))
      .post(TRANSACTIONS_API)
      .set('Cookie', ana.cookie)
      .send({
        type: 'EXPENSE',
        status: 'DRAFT',
        accountId: ana.checkingId,
        categoryId: ana.expenseCatId,
        amount: 50_000,
        occurredAt: '2026-12-13T12:00:00.000Z',
        description: 'Descartable',
      })
      .expect(201);

    await request(server(context))
      .delete(`${TRANSACTIONS_API}/${draft2.body.data.id}`)
      .set('Cookie', ana.cookie)
      .expect(204);
  });

  it('revierte transacciones POSTED con reemplazo opcional, bloquea doble reversión y aísla por workspace', async () => {
    const ana = await setupUserWithAccountsAndCategories(
      context,
      'ana.rev@example.com',
      'Ana Reversal',
    );
    const bob = await registerUser(context, 'bob.rev@example.com', 'Bob Reversal');

    const posted = await request(server(context))
      .post(TRANSACTIONS_API)
      .set('Cookie', ana.cookie)
      .send({
        type: 'EXPENSE',
        accountId: ana.checkingId,
        categoryId: ana.expenseCatId,
        amount: 150_000,
        occurredAt: '2026-12-13T10:00:00.000Z',
        description: 'Gasto original',
      })
      .expect(201);
    const originalId = posted.body.data.id as string;

    // Bob recibe 404 al intentar leer o revertir transacción de Ana
    await request(server(context))
      .get(`${TRANSACTIONS_API}/${originalId}`)
      .set('Cookie', bob.cookie)
      .expect(404);

    await request(server(context))
      .post(`${TRANSACTIONS_API}/${originalId}/reverse`)
      .set('Cookie', bob.cookie)
      .send({ reason: 'Intento ajeno' })
      .expect(404);

    // Reversión con transacción de reemplazo
    const reversed = await request(server(context))
      .post(`${TRANSACTIONS_API}/${originalId}/reverse`)
      .set('Cookie', ana.cookie)
      .send({
        reason: 'El gasto real fue menor',
        replacement: {
          type: 'EXPENSE',
          accountId: ana.checkingId,
          categoryId: ana.expenseCatId,
          amount: 120_000,
          occurredAt: '2026-12-13T11:00:00.000Z',
          description: 'Gasto corregido',
        },
      })
      .expect(200);

    expect(reversed.body.data.reversal.type).toBe('REVERSAL');
    expect(reversed.body.data.reversal.reversalOfId).toBe(originalId);
    expect(reversed.body.data.replacement.amount).toBe(120_000);

    // Doble reversión rechazada con 409
    await request(server(context))
      .post(`${TRANSACTIONS_API}/${originalId}/reverse`)
      .set('Cookie', ana.cookie)
      .send({ reason: 'Segundo intento' })
      .expect(409);

    // Saldo final: 1_000_000 - 150_000 + 150_000 (reversión) - 120_000 (reemplazo) = 880_000
    const afterReverse = await request(server(context))
      .get(`${ACCOUNTS_API}/${ana.checkingId}`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(afterReverse.body.data.currentBalance).toBe(880_000);
  });

  it('ejecuta ajustes positivos y negativos con motivo obligatorio y registro en audit_logs', async () => {
    const ana = await setupUserWithAccountsAndCategories(context, 'ana.adj@example.com', 'Ana Adj');

    // Motivo vacío rechazado
    await request(server(context))
      .post(`${ACCOUNTS_API}/${ana.checkingId}/adjust`)
      .set('Cookie', ana.cookie)
      .send({ targetBalance: 1_200_000, reason: '' })
      .expect(400);

    // Ajuste positivo (1_000_000 -> 1_250_000)
    const adjPos = await request(server(context))
      .post(`${ACCOUNTS_API}/${ana.checkingId}/adjust`)
      .set('Cookie', ana.cookie)
      .send({ targetBalance: 1_250_000, reason: 'Intereses no conciliados' })
      .expect(200);
    expect(adjPos.body.data.type).toBe('ADJUSTMENT');
    expect(adjPos.body.data.amount).toBe(250_000);

    // Ajuste negativo (1_250_000 -> 900_000)
    const adjNeg = await request(server(context))
      .post(`${ACCOUNTS_API}/${ana.checkingId}/adjust`)
      .set('Cookie', ana.cookie)
      .send({ targetBalance: 900_000, reason: 'Comisión bancaria omitida' })
      .expect(200);
    expect(adjNeg.body.data.amount).toBe(350_000);

    const accAfter = await request(server(context))
      .get(`${ACCOUNTS_API}/${ana.checkingId}`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(accAfter.body.data.currentBalance).toBe(900_000);

    const logs = await context.db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.actorUserId, ana.userId));
    expect(logs).toHaveLength(2);
    expect(logs.every((l) => l.action === 'BALANCE_ADJUSTMENT')).toBe(true);
    expect(logs.map((l) => l.reason)).toEqual([
      'Intereses no conciliados',
      'Comisión bancaria omitida',
    ]);
  });

  it('garantiza atomicidad transaccional sin dejar huérfanos ante fallo a mitad de escritura', async () => {
    const ana = await setupUserWithAccountsAndCategories(context, 'ana.tx@example.com', 'Ana Tx');
    const txRepo = context.app.get<TransactionRepository>(TRANSACTION_REPOSITORY);

    await expect(
      txRepo.createAtomic({
        workspaceId: ana.workspaceId,
        type: 'INCOME',
        status: 'POSTED',
        accountId: ana.checkingId,
        destinationAccountId: null,
        categoryId: ana.incomeCatId,
        amount: 50_000n,
        currency: 'COP',
        occurredAt: new Date('2026-12-16T10:00:00Z'),
        postedAt: new Date('2026-12-16T10:00:00Z'),
        description: 'Fallo inyectado',
        notes: null,
        reason: null,
        installments: null,
        idempotencyKey: null,
        createdByUserId: ana.userId,
        tags: ['rollback-test'],
        journalLines: [
          { ledgerAccountId: ana.checkingLedgerId, debit: 50_000n, credit: 0n, currency: 'COP' },
          { ledgerAccountId: ana.checkingLedgerId, debit: 0n, credit: 50_000n, currency: 'COP' },
        ],
        onBeforeEntriesInsert: () => {
          throw new Error('Fallo simulado antes de insertar asientos');
        },
      }),
    ).rejects.toThrow('Fallo simulado antes de insertar asientos');

    const txRows = await context.db.select().from(transactions);
    const entryRows = await context.db.select().from(journalEntries);
    expect(txRows).toHaveLength(0);
    expect(entryRows).toHaveLength(0);
  });
});
