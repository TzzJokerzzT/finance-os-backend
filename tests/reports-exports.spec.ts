import { eq } from 'drizzle-orm';
import ExcelJS from 'exceljs';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { auditLogs, reportExports } from '../src/shared/infrastructure/database/schema/index.js';
import { InMemoryObjectStorageAdapter } from '../src/shared/infrastructure/storage/in-memory-object-storage.adapter.js';
import { extractPdfText } from './helpers/pdf-text.js';
import { createTestApp, type TestApp } from './helpers/test-app.js';

const AUTH_API = '/api/v1/auth';
const ACCOUNTS_API = '/api/v1/accounts';
const CATEGORIES_API = '/api/v1/categories';
const TRANSACTIONS_API = '/api/v1/transactions';
const BALANCES_API = '/api/v1/balances';
const DEBTS_API = '/api/v1/debts';
const SAVINGS_GOALS_API = '/api/v1/savings-goals';
const ANALYTICS_API = '/api/v1/analytics';
const REPORTS_API = '/api/v1/reports';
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
  const found = cookies.find((c) => c.startsWith(`${SESSION_COOKIE}=`));
  if (!found) {
    throw new Error('Falta cookie de sesión.');
  }
  return found.split(';')[0] as string;
}

async function registerUser(context: TestApp, email: string, displayName = 'Laura Reportes') {
  const reg = await request(server(context))
    .post(`${AUTH_API}/register`)
    .send({ email, password: 'secreto-seguro-123', displayName })
    .expect(201);
  const cookie = sessionCookieOf(reg);
  const expRes = await request(server(context))
    .get(`${CATEGORIES_API}?type=EXPENSE`)
    .set('Cookie', cookie)
    .expect(200);
  const incRes = await request(server(context))
    .get(`${CATEGORIES_API}?type=INCOME`)
    .set('Cookie', cookie)
    .expect(200);
  const exp = expRes.body.data.items as Array<{ id: string }>;
  const inc = incRes.body.data.items as Array<{ id: string }>;
  return {
    cookie,
    workspaceId: reg.body.data.workspace.id as string,
    expenseCatId: exp[0]?.id as string,
    secondExpenseCatId: exp[1]?.id as string,
    incomeCatId: inc[0]?.id as string,
  };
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

describe('Reports & Exports (E5 / KAN-7)', () => {
  const storage = new InMemoryObjectStorageAdapter();
  let context: TestApp;

  beforeAll(async () => {
    context = await createTestApp({ objectStorage: storage });
  });

  beforeEach(async () => {
    storage.clear();
    await context.reset();
  });

  afterAll(async () => {
    await (context as TestApp | undefined)?.close();
  });

  it('exige autenticación, expone el catálogo declarativo (8 reportes en XLSX y PDF) y aísla historial por workspace', async () => {
    await request(server(context)).get(`${REPORTS_API}/catalog`).expect(401);
    await request(server(context)).post(`${REPORTS_API}/preview`).send({}).expect(401);
    await request(server(context)).post(`${REPORTS_API}/export`).send({}).expect(401);
    await request(server(context)).post(`${REPORTS_API}/annual/export`).send({}).expect(401);
    await request(server(context)).get(`${REPORTS_API}/exports`).expect(401);

    const ana = await registerUser(context, 'ana.rep@example.com', 'Ana Reportes');
    const bob = await registerUser(context, 'bob.rep@example.com', 'Bob Reportes');

    const catalogRes = await request(server(context))
      .get(`${REPORTS_API}/catalog`)
      .set('Cookie', ana.cookie)
      .expect(200);

    expect(catalogRes.body.data.limits).toMatchObject({
      maxRows: 50000,
      maxRangeDays: 366,
      retentionDays: 90,
      presignedUrlTtlSeconds: 600,
    });
    expect(catalogRes.body.data.reports).toHaveLength(8);
    for (const report of catalogRes.body.data.reports as Array<{
      supportedFormats: string[];
      columns: unknown[];
    }>) {
      expect(report.supportedFormats).toEqual(['XLSX', 'PDF']);
      expect(report.columns.length).toBeGreaterThan(0);
    }

    const exported = await post(context, `${REPORTS_API}/export`, ana.cookie, {
      reportType: 'BALANCES',
      format: 'XLSX',
      filters: {},
    });

    expect(exported.status).toBe('READY');
    expect(exported.downloadUrl).toContain('reports%2Fhistory%2F');
    expect(exported.createdBy.email).toBe('ana.rep@example.com');

    // Bob no ve el historial de Ana ni puede descargar ni regenerar su exportación
    const bobHistory = await request(server(context))
      .get(`${REPORTS_API}/exports`)
      .set('Cookie', bob.cookie)
      .expect(200);
    expect(bobHistory.body.data.total).toBe(0);

    await request(server(context))
      .get(`${REPORTS_API}/exports/${exported.id}/download`)
      .set('Cookie', bob.cookie)
      .expect(404);

    await request(server(context))
      .post(`${REPORTS_API}/exports/${exported.id}/regenerate`)
      .set('Cookie', bob.cookie)
      .expect(404);
  });

  it('cuadra totales exactos entre filtros, preview, XLSX, PDF, /analytics/overview y /balances (KAN-204, KAN-217)', async () => {
    const user = await registerUser(context, 'cuadre@example.com', 'Carlos Cuadre');

    const copAcc = await post(context, ACCOUNTS_API, user.cookie, {
      name: 'Ahorros COP',
      type: 'SAVINGS',
      currency: 'COP',
      initialBalance: 1_000_000_00,
      openedAt: '2026-01-01T00:00:00.000Z',
    });
    const usdAcc = await post(context, ACCOUNTS_API, user.cookie, {
      name: 'Cuenta USD',
      type: 'CHECKING',
      currency: 'USD',
      initialBalance: 500_00,
      openedAt: '2026-01-01T00:00:00.000Z',
    });

    // Ingresos y gastos contabilizados en 2026-03
    await post(context, TRANSACTIONS_API, user.cookie, {
      type: 'INCOME',
      accountId: copAcc.id,
      categoryId: user.incomeCatId,
      amount: 3_500_000_00,
      occurredAt: '2026-03-05T15:00:00.000Z',
      description: 'Nómina marzo',
    });
    await post(context, TRANSACTIONS_API, user.cookie, {
      type: 'EXPENSE',
      accountId: copAcc.id,
      categoryId: user.expenseCatId,
      amount: 850_000_00,
      occurredAt: '2026-03-10T18:00:00.000Z',
      description: 'Mercado marzo',
    });
    await post(context, TRANSACTIONS_API, user.cookie, {
      type: 'EXPENSE',
      accountId: copAcc.id,
      categoryId: user.secondExpenseCatId,
      amount: 250_000_00,
      occurredAt: '2026-03-12T18:00:00.000Z',
      description: 'Transporte marzo',
    });
    await post(context, TRANSACTIONS_API, user.cookie, {
      type: 'INCOME',
      accountId: usdAcc.id,
      categoryId: user.incomeCatId,
      amount: 200_00,
      occurredAt: '2026-03-15T15:00:00.000Z',
      description: 'Freelance USD',
    });

    // Transacción revertida (debe excluirse de métricas de flujo) y borrador (excluido)
    const toReverse = await post(context, TRANSACTIONS_API, user.cookie, {
      type: 'EXPENSE',
      accountId: copAcc.id,
      categoryId: user.expenseCatId,
      amount: 400_000_00,
      occurredAt: '2026-03-16T15:00:00.000Z',
      description: 'Cobro duplicado',
    });
    await post(
      context,
      `${TRANSACTIONS_API}/${toReverse.id}/reverse`,
      user.cookie,
      {
        reason: 'Duplicado',
      },
      200,
    );
    await post(context, TRANSACTIONS_API, user.cookie, {
      type: 'EXPENSE',
      accountId: copAcc.id,
      categoryId: user.expenseCatId,
      amount: 999_000_00,
      occurredAt: '2026-03-18T15:00:00.000Z',
      description: 'Borrador no contabilizado',
      status: 'DRAFT',
    });

    // 1. Cuadre FINANCIAL_SUMMARY vs GET /api/v1/analytics/overview
    const overviewRes = await request(server(context))
      .get(`${ANALYTICS_API}/overview?from=2026-03-01&to=2026-03-31`)
      .set('Cookie', user.cookie)
      .expect(200);

    const summaryPreview = await post(
      context,
      `${REPORTS_API}/preview`,
      user.cookie,
      {
        reportType: 'FINANCIAL_SUMMARY',
        filters: { from: '2026-03-01', to: '2026-03-31' },
      },
      200,
    );

    const overviewCop = (
      overviewRes.body.data.kpisByCurrency as Array<{
        currency: string;
        income: number;
        expenses: number;
        netFlow: number;
        netWorth: number;
      }>
    ).find((k) => k.currency === 'COP');
    const summaryCop = (
      summaryPreview.totalsByCurrency as Array<{
        currency: string;
        metrics: Record<string, number>;
      }>
    ).find((t) => t.currency === 'COP');

    expect(summaryCop?.metrics.income).toBe(overviewCop?.income);
    expect(summaryCop?.metrics.expenses).toBe(overviewCop?.expenses);
    expect(summaryCop?.metrics.netFlow).toBe(overviewCop?.netFlow);
    expect(summaryCop?.metrics.netWorth).toBe(overviewCop?.netWorth);
    expect(summaryCop?.metrics.income).toBe(3_500_000_00);
    expect(summaryCop?.metrics.expenses).toBe(1_100_000_00);

    // 2. Cuadre INCOME_EXPENSES vs analytics
    const incExpExport = await post(context, `${REPORTS_API}/export`, user.cookie, {
      reportType: 'INCOME_EXPENSES',
      format: 'XLSX',
      filters: { from: '2026-03-01', to: '2026-03-31', currency: 'COP' },
    });
    expect(incExpExport.summary.totalsByCurrency[0].metrics).toMatchObject({
      income: 3_500_000_00,
      expenses: 1_100_000_00,
      netFlow: 2_400_000_00,
    });

    // 3. Cuadre BALANCES vs GET /api/v1/balances
    const balancesRes = await request(server(context))
      .get(`${BALANCES_API}`)
      .set('Cookie', user.cookie)
      .expect(200);
    const balancesPreview = await post(
      context,
      `${REPORTS_API}/preview`,
      user.cookie,
      {
        reportType: 'BALANCES',
        filters: { currency: 'COP' },
      },
      200,
    );
    const copBalanceSummary = (
      balancesRes.body.data.byCurrency as Array<{ currency: string; netWorth: number }>
    ).find((b) => b.currency === 'COP');
    expect(balancesPreview.totalsByCurrency[0].metrics.netWorth).toBe(copBalanceSummary?.netWorth);

    // 4. Correspondencia cruzada TRANSACTIONS con filtros (categoría específica + tipo EXPENSE): preview = XLSX = PDF
    const txFilters = {
      from: '2026-03-01',
      to: '2026-03-31',
      accountIds: [copAcc.id],
      categoryIds: [user.expenseCatId],
      transactionTypes: ['EXPENSE'],
    };

    const txPreview = await post(
      context,
      `${REPORTS_API}/preview`,
      user.cookie,
      { reportType: 'TRANSACTIONS', filters: txFilters },
      200,
    );
    const txXlsx = await post(context, `${REPORTS_API}/export`, user.cookie, {
      reportType: 'TRANSACTIONS',
      format: 'XLSX',
      filters: txFilters,
    });
    const txPdf = await post(context, `${REPORTS_API}/export`, user.cookie, {
      reportType: 'TRANSACTIONS',
      format: 'PDF',
      filters: txFilters,
    });

    expect(txXlsx.rowCount).toBe(txPreview.rowCount);
    expect(txPdf.rowCount).toBe(txPreview.rowCount);
    expect(txXlsx.summary.totalsByCurrency).toEqual(txPreview.totalsByCurrency);
    expect(txPdf.summary.totalsByCurrency).toEqual(txPreview.totalsByCurrency);

    const xlsxStored = storage.getStoredObject(
      `reports/history/${user.workspaceId}/${txXlsx.id}.xlsx`,
    );
    const pdfStored = storage.getStoredObject(
      `reports/history/${user.workspaceId}/${txPdf.id}.pdf`,
    );
    expect(xlsxStored).toBeDefined();
    expect(pdfStored).toBeDefined();

    // Parseo real del XLSX almacenado en R2
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(xlsxStored?.body as unknown as ArrayBuffer);
    const txSheet = wb.getWorksheet('Transacciones');
    expect(txSheet).toBeDefined();
    // 1 fila cabecera + txPreview.rowCount filas de datos + 1 fila totales
    expect(txSheet?.rowCount).toBe(txPreview.rowCount + 2);

    // Texto real del PDF almacenado en R2
    const pdfText = extractPdfText(pdfStored?.body ?? Buffer.alloc(0));
    expect(pdfText).toContain('Historial de transacciones');
    expect(pdfText).toContain('Mercado marzo');
    expect(pdfText).not.toContain('Transporte marzo');
    expect(pdfText).not.toContain('Freelance USD');

    // Verifica auditoría registrada en audit_logs
    const logs = await context.db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.workspaceId, user.workspaceId));
    expect(logs.some((log) => log.action === 'reports:export')).toBe(true);
  });

  it('genera PDF multi-página de amortización y reportes de deudas y metas reconciliados (KAN-210, KAN-217)', async () => {
    const user = await registerUser(context, 'deudas@example.com', 'Diana Deudas');

    const acc = await post(context, ACCOUNTS_API, user.cookie, {
      name: 'Banco Principal',
      type: 'CHECKING',
      currency: 'COP',
      initialBalance: 20_000_000_00,
      openedAt: '2026-01-01T00:00:00.000Z',
    });

    const debt = await post(context, DEBTS_API, user.cookie, {
      name: 'Crédito Vehículo',
      creditor: 'Banco Nacional',
      type: 'BANK_LOAN',
      currency: 'COP',
      initialPrincipal: 12_000_000_00,
      annualRateBps: 1200,
      interestMethod: 'FRENCH',
      frequency: 'MONTHLY',
      totalInstallments: 48,
      startDate: '2026-01-01T12:00:00.000Z',
      nextDueDate: '2026-02-01T12:00:00.000Z',
    });

    await post(context, `${DEBTS_API}/${debt.id}/payments`, user.cookie, {
      sourceAccountId: acc.id,
      principalAmount: 200_000_00,
      interestAmount: 120_000_00,
      insuranceAmount: 10_000_00,
      feesAmount: 0,
      occurredAt: '2026-02-01T15:00:00.000Z',
      description: 'Cuota 1 vehículo',
    });

    const goal = await post(context, SAVINGS_GOALS_API, user.cookie, {
      accountId: acc.id,
      name: 'Fondo Emergencia',
      targetAmount: 5_000_000_00,
      currency: 'COP',
      priority: 'HIGH',
    });
    await post(context, `${SAVINGS_GOALS_API}/${goal.id}/contributions`, user.cookie, {
      amount: 1_500_000_00,
      occurredAt: '2026-02-10T15:00:00.000Z',
      notes: 'Aporte inicial',
    });

    // Amortización contra endpoint de dominio
    const amortApi = await request(server(context))
      .get(`${DEBTS_API}/${debt.id}/amortization`)
      .set('Cookie', user.cookie)
      .expect(200);

    const amortPreview = await post(
      context,
      `${REPORTS_API}/preview`,
      user.cookie,
      { reportType: 'DEBT_AMORTIZATION', filters: { debtId: debt.id } },
      200,
    );
    const amortPdf = await post(context, `${REPORTS_API}/export`, user.cookie, {
      reportType: 'DEBT_AMORTIZATION',
      format: 'PDF',
      filters: { debtId: debt.id },
    });

    expect(amortPreview.rowCount).toBe(47);
    expect(amortPreview.totalsByCurrency[0].metrics.totalPayments).toBe(
      amortApi.body.data.totalPayment,
    );
    expect(amortPreview.totalsByCurrency[0].metrics.totalInterest).toBe(
      amortApi.body.data.totalInterest,
    );
    expect(amortPdf.summary.totalsByCurrency).toEqual(amortPreview.totalsByCurrency);

    const amortPdfStored = storage.getStoredObject(
      `reports/history/${user.workspaceId}/${amortPdf.id}.pdf`,
    );
    const amortText = extractPdfText(amortPdfStored?.body ?? Buffer.alloc(0));
    expect(amortText).toContain('Crédito Vehículo');
    expect(amortText).toContain('(continuación)');
    expect(amortText).toContain('Página 2 de');

    // Reporte DEBTS y SAVINGS_GOALS
    const debtsExport = await post(context, `${REPORTS_API}/export`, user.cookie, {
      reportType: 'DEBTS',
      format: 'XLSX',
      filters: { debtId: debt.id },
    });
    expect(debtsExport.summary.totalsByCurrency[0].metrics).toMatchObject({
      initialPrincipal: 12_000_000_00,
      paidPrincipal: 200_000_00,
      remainingPrincipal: 11_800_000_00,
      totalPayments: 330_000_00,
      totalInterest: 120_000_00,
    });

    const goalsExport = await post(context, `${REPORTS_API}/export`, user.cookie, {
      reportType: 'SAVINGS_GOALS',
      format: 'PDF',
      filters: {},
    });
    expect(goalsExport.summary.totalsByCurrency[0].metrics).toMatchObject({
      totalTarget: 5_000_000_00,
      accumulatedSavings: 1_500_000_00,
      totalRemaining: 3_500_000_00,
    });
  });

  it('consolida el reporte anual respetando cortes dic/ene en zona horaria, año bisiesto, igualdad XLSX/PDF y rechazo de años futuros (KAN-218..221)', async () => {
    const user = await registerUser(context, 'anual@example.com', 'Andrés Anual');
    // Zona horaria por defecto del workspace es America/Bogota (UTC-5)

    const acc = await post(context, ACCOUNTS_API, user.cookie, {
      name: 'Cuenta Principal',
      type: 'SAVINGS',
      currency: 'COP',
      initialBalance: 1_000_000_00,
      openedAt: '2023-01-01T00:00:00.000Z',
    });

    // 2024-01-01T02:00:00Z = 2023-12-31 21:00 Bogotá -> DEBE quedar fuera de 2024 (va en patrimonio inicio)
    await post(context, TRANSACTIONS_API, user.cookie, {
      type: 'INCOME',
      accountId: acc.id,
      categoryId: user.incomeCatId,
      amount: 500_000_00,
      occurredAt: '2024-01-01T02:00:00.000Z',
      description: 'Bono fin de año 2023',
    });

    // 2024-01-01T06:00:00Z = 2024-01-01 01:00 Bogotá -> ENERO 2024
    await post(context, TRANSACTIONS_API, user.cookie, {
      type: 'INCOME',
      accountId: acc.id,
      categoryId: user.incomeCatId,
      amount: 2_000_000_00,
      occurredAt: '2024-01-01T06:00:00.000Z',
      description: 'Ingreso enero 2024',
    });

    // Año bisiesto: 29 de febrero de 2024
    await post(context, TRANSACTIONS_API, user.cookie, {
      type: 'EXPENSE',
      accountId: acc.id,
      categoryId: user.expenseCatId,
      amount: 300_000_00,
      occurredAt: '2024-02-29T17:00:00.000Z',
      description: 'Gasto bisiesto 29 feb',
    });

    // 2025-01-01T04:30:00Z = 2024-12-31 23:30 Bogotá -> DICIEMBRE 2024
    await post(context, TRANSACTIONS_API, user.cookie, {
      type: 'EXPENSE',
      accountId: acc.id,
      categoryId: user.expenseCatId,
      amount: 200_000_00,
      occurredAt: '2025-01-01T04:30:00.000Z',
      description: 'Cena 31 diciembre 2024',
    });

    // 2025-01-01T06:00:00Z = 2025-01-01 01:00 Bogotá -> DEBE quedar fuera de 2024
    await post(context, TRANSACTIONS_API, user.cookie, {
      type: 'INCOME',
      accountId: acc.id,
      categoryId: user.incomeCatId,
      amount: 9_000_000_00,
      occurredAt: '2025-01-01T06:00:00.000Z',
      description: 'Ingreso enero 2025',
    });

    // Rechazo de año futuro (422)
    const futureYear = new Date().getUTCFullYear() + 2;
    const futureRes = await request(server(context))
      .post(`${REPORTS_API}/annual/export`)
      .set('Cookie', user.cookie)
      .send({ year: futureYear, format: 'PDF' })
      .expect(422);
    expect(futureRes.body.errors.code).toBe('REPORT_FUTURE_YEAR_NOT_ALLOWED');

    const annualXlsx = await post(context, `${REPORTS_API}/annual/export`, user.cookie, {
      year: 2024,
      format: 'XLSX',
    });
    const annualPdf = await post(context, `${REPORTS_API}/annual/export`, user.cookie, {
      year: 2024,
      format: 'PDF',
    });

    expect(annualXlsx.filename).toContain('reporte-anual-2024-');
    expect(annualXlsx.filename.endsWith('.xlsx')).toBe(true);
    expect(annualPdf.filename).toContain('reporte-anual-2024-');
    expect(annualPdf.filename.endsWith('.pdf')).toBe(true);

    // Totales idénticos entre XLSX y PDF
    expect(annualXlsx.summary.totalsByCurrency).toEqual(annualPdf.summary.totalsByCurrency);
    expect(annualXlsx.summary.totalsByCurrency[0].metrics).toMatchObject({
      income: 2_000_000_00,
      expenses: 500_000_00,
      netFlow: 1_500_000_00,
      netWorthStart: 1_500_000_00, // 1M inicial + 500k del 31 dic 2023 local
      netWorthEnd: 3_000_000_00, // + 2M - 300k - 200k
      netWorthDelta: 1_500_000_00,
    });

    // Verifica detalle mensual en la hoja Mensual del XLSX (ene, feb bisiesto y dic)
    const xlsxStored = storage.getStoredObject(
      `reports/history/${user.workspaceId}/${annualXlsx.id}.xlsx`,
    );
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(xlsxStored?.body as unknown as ArrayBuffer);
    const monthlySheet = wb.getWorksheet('Mensual');
    expect(monthlySheet).toBeDefined();
    // Fila 2 = 2024-01, Fila 3 = 2024-02, Fila 13 = 2024-12 (misma unidad entera que el dataset)
    expect(monthlySheet?.getRow(2).getCell(1).value).toBe('2024-01');
    expect(monthlySheet?.getRow(2).getCell(3).value).toBe(2_000_000_00);
    expect(monthlySheet?.getRow(3).getCell(1).value).toBe('2024-02');
    expect(monthlySheet?.getRow(3).getCell(4).value).toBe(300_000_00);
    expect(monthlySheet?.getRow(13).getCell(1).value).toBe('2024-12');
    expect(monthlySheet?.getRow(13).getCell(4).value).toBe(200_000_00);

    const pdfStored = storage.getStoredObject(
      `reports/history/${user.workspaceId}/${annualPdf.id}.pdf`,
    );
    const pdfText = extractPdfText(pdfStored?.body ?? Buffer.alloc(0));
    expect(pdfText).toContain('Reporte anual consolidado 2024');
    expect(pdfText).toContain('200.000.000');
    expect(pdfText).toContain('50.000.000');
  });

  it('valida límites (422), descarga con URL prefirmada, expiración a los 90 días (410) y regeneración con datos actuales', async () => {
    const user = await registerUser(context, 'retencion@example.com', 'Sofía Retención');

    // Rango > 366 días -> 422
    const rangeErr = await request(server(context))
      .post(`${REPORTS_API}/export`)
      .set('Cookie', user.cookie)
      .send({
        reportType: 'TRANSACTIONS',
        format: 'XLSX',
        filters: { from: '2024-01-01', to: '2026-01-01' },
      })
      .expect(422);
    expect(rangeErr.body.errors.code).toBe('REPORT_RANGE_LIMIT_EXCEEDED');

    // Filtro no permitido para el tipo -> 422
    const filterErr = await request(server(context))
      .post(`${REPORTS_API}/preview`)
      .set('Cookie', user.cookie)
      .send({
        reportType: 'TRANSACTIONS',
        filters: {
          from: '2026-01-01',
          to: '2026-01-31',
          debtId: '00000000-0000-4000-8000-000000000001',
        },
      })
      .expect(422);
    expect(filterErr.body.errors.code).toBe('REPORT_INVALID_FILTERS');

    const acc = await post(context, ACCOUNTS_API, user.cookie, {
      name: 'Cuenta Retención',
      type: 'CHECKING',
      currency: 'COP',
      initialBalance: 100_000_00,
      openedAt: '2026-01-01T00:00:00.000Z',
    });

    const firstExport = await post(context, `${REPORTS_API}/export`, user.cookie, {
      reportType: 'BALANCES',
      format: 'PDF',
      filters: { currency: 'COP' },
    });

    // Descarga vigente -> 200 con URL prefirmada fresca
    const dl = await request(server(context))
      .get(`${REPORTS_API}/exports/${firstExport.id}/download`)
      .set('Cookie', user.cookie)
      .expect(200);
    expect(dl.body.data.exportId).toBe(firstExport.id);
    expect(dl.body.data.downloadUrl).toContain(firstExport.id);

    // Simular vencimiento de retención (90 días atrás)
    await context.db
      .update(reportExports)
      .set({ expiresAt: new Date('2020-01-01T00:00:00.000Z') })
      .where(eq(reportExports.id, firstExport.id));

    const historyExpired = await request(server(context))
      .get(`${REPORTS_API}/exports?status=EXPIRED`)
      .set('Cookie', user.cookie)
      .expect(200);
    expect(historyExpired.body.data.total).toBe(1);
    expect(historyExpired.body.data.items[0]).toMatchObject({
      id: firstExport.id,
      status: 'EXPIRED',
      canDownload: false,
      canRegenerate: true,
    });

    // Descargar un expirado devuelve 410 REPORT_EXPORT_EXPIRED
    const expiredDl = await request(server(context))
      .get(`${REPORTS_API}/exports/${firstExport.id}/download`)
      .set('Cookie', user.cookie)
      .expect(410);
    expect(expiredDl.body.errors.code).toBe('REPORT_EXPORT_EXPIRED');

    // Nuevo movimiento y regeneración con los filtros guardados -> nueva foto con saldo actualizado
    await post(context, TRANSACTIONS_API, user.cookie, {
      type: 'INCOME',
      accountId: acc.id,
      categoryId: user.incomeCatId,
      amount: 250_000_00,
      occurredAt: '2026-03-01T15:00:00.000Z',
      description: 'Ingreso posterior',
    });

    const regenerated = await post(
      context,
      `${REPORTS_API}/exports/${firstExport.id}/regenerate`,
      user.cookie,
      {},
    );
    expect(regenerated.id).not.toBe(firstExport.id);
    expect(regenerated.regeneratedFromId).toBe(firstExport.id);
    expect(regenerated.status).toBe('READY');
    expect(regenerated.canDownload).toBe(true);
    expect(regenerated.summary.totalsByCurrency[0].metrics.netWorth).toBe(350_000_00);
  });

  it('informa exceedsLimit en preview y rechaza con 422 REPORT_ROW_LIMIT_EXCEEDED al superar REPORTS_MAX_ROWS', async () => {
    const cappedStorage = new InMemoryObjectStorageAdapter();
    const cappedApp = await createTestApp({
      config: { REPORTS_MAX_ROWS: 2 },
      objectStorage: cappedStorage,
    });

    try {
      const user = await registerUser(cappedApp, 'limite@example.com', 'Luis Límite');
      const acc = await post(cappedApp, ACCOUNTS_API, user.cookie, {
        name: 'Cuenta Límite',
        type: 'CHECKING',
        currency: 'COP',
        initialBalance: 500_000_00,
        openedAt: '2026-01-01T00:00:00.000Z',
      });

      for (let i = 1; i <= 3; i += 1) {
        await post(cappedApp, TRANSACTIONS_API, user.cookie, {
          type: 'EXPENSE',
          accountId: acc.id,
          categoryId: user.expenseCatId,
          amount: 10_000_00 * i,
          occurredAt: `2026-04-0${i}T15:00:00.000Z`,
          description: `Movimiento ${i}`,
        });
      }

      const preview = await post(
        cappedApp,
        `${REPORTS_API}/preview`,
        user.cookie,
        {
          reportType: 'TRANSACTIONS',
          filters: { from: '2026-04-01', to: '2026-04-30' },
        },
        200,
      );
      expect(preview.rowCount).toBe(3);
      expect(preview.maxRows).toBe(2);
      expect(preview.exceedsLimit).toBe(true);
      expect(preview.limitMessage).toContain('3');

      const blocked = await request(server(cappedApp))
        .post(`${REPORTS_API}/export`)
        .set('Cookie', user.cookie)
        .send({
          reportType: 'TRANSACTIONS',
          format: 'XLSX',
          filters: { from: '2026-04-01', to: '2026-04-30' },
        })
        .expect(422);
      expect(blocked.body.errors.code).toBe('REPORT_ROW_LIMIT_EXCEEDED');
    } finally {
      await cappedApp.close();
    }
  });

  it('conserva exactamente los montos enteros de pantalla en Excel y PDF sin dividir entre 100 (KAN-293)', async () => {
    const user = await registerUser(context, 'kan293@example.com', 'QA Unidad Monetaria');

    const acc = await post(context, ACCOUNTS_API, user.cookie, {
      name: 'Cuenta Principal',
      type: 'CHECKING',
      currency: 'COP',
      initialBalance: 2_000_000,
      openedAt: '2026-01-01T00:00:00.000Z',
    });

    // Caso exacto reportado en KAN-293: gasto de $900.000 + gasto de $47.001 = $947.001
    await post(context, TRANSACTIONS_API, user.cookie, {
      type: 'EXPENSE',
      accountId: acc.id,
      categoryId: user.expenseCatId,
      amount: 900_000,
      occurredAt: '2026-05-10T15:00:00.000Z',
      description: 'Arriendo mayo',
    });
    await post(context, TRANSACTIONS_API, user.cookie, {
      type: 'EXPENSE',
      accountId: acc.id,
      categoryId: user.secondExpenseCatId,
      amount: 47_001,
      occurredAt: '2026-05-11T15:00:00.000Z',
      description: 'Servicios varios',
    });

    const filters = { from: '2026-05-01', to: '2026-05-31' };

    // 1. Total en pantalla (vista previa de reportes)
    const preview = await post(
      context,
      `${REPORTS_API}/preview`,
      user.cookie,
      { reportType: 'TRANSACTIONS', filters },
      200,
    );
    const screenTotalExpenses = preview.totalsByCurrency[0].metrics.expenses as number;
    expect(screenTotalExpenses).toBe(947_001);

    // 2. Exportación a Excel y PDF
    const xlsxExport = await post(context, `${REPORTS_API}/export`, user.cookie, {
      reportType: 'TRANSACTIONS',
      format: 'XLSX',
      filters,
    });
    const pdfExport = await post(context, `${REPORTS_API}/export`, user.cookie, {
      reportType: 'TRANSACTIONS',
      format: 'PDF',
      filters,
    });

    // 3. Comparación directa pantalla vs archivo Excel (hojas Resumen y Transacciones)
    const xlsxStored = storage.getStoredObject(
      `reports/history/${user.workspaceId}/${xlsxExport.id}.xlsx`,
    );
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(xlsxStored?.body as unknown as ArrayBuffer);

    const summarySheet = wb.getWorksheet('Resumen');
    const txSheet = wb.getWorksheet('Transacciones');
    expect(summarySheet).toBeDefined();
    expect(txSheet).toBeDefined();

    // Buscar fila "Gastos" en hoja Resumen y validar igualdad exacta con pantalla
    let summaryExpensesValue: unknown;
    summarySheet?.eachRow((row) => {
      if (row.getCell(2).value === 'Gastos') {
        summaryExpensesValue = row.getCell(4).value;
      }
    });
    expect(summaryExpensesValue).toBe(screenTotalExpenses);

    // En hoja Transacciones: localizar la columna Monto por encabezado
    const headerValues = (txSheet?.getRow(1).values as Array<unknown> | undefined) ?? [];
    const amountColIndex = headerValues.indexOf('Monto');
    expect(amountColIndex).toBeGreaterThan(0);

    const exportedAmounts: number[] = [];
    for (let r = 2; r <= 3; r += 1) {
      exportedAmounts.push(Number(txSheet?.getRow(r).getCell(amountColIndex).value));
    }
    expect(exportedAmounts.sort((a, b) => a - b)).toEqual([47_001, 900_000]);

    // Fila de totales (fila 4) = $947.001, idéntico a pantalla
    const totalsRowAmount = Number(txSheet?.getRow(4).getCell(amountColIndex).value);
    expect(totalsRowAmount).toBe(screenTotalExpenses);

    // 4. Comparación directa pantalla vs archivo PDF
    const pdfStored = storage.getStoredObject(
      `reports/history/${user.workspaceId}/${pdfExport.id}.pdf`,
    );
    const pdfText = extractPdfText(pdfStored?.body ?? Buffer.alloc(0));
    expect(pdfText).toContain('$ 900.000');
    expect(pdfText).toContain('$ 47.001');
    expect(pdfText).toContain('$ 947.001');
    expect(pdfText).not.toContain('9.000,00');
    expect(pdfText).not.toContain('9.470,01');
  });

  it('muestra el mismo total de gastos en Panel, Analítica (flujo + categorías) y Reportes cuando hay intereses de deuda (KAN-300)', async () => {
    const user = await registerUser(context, 'kan300@example.com', 'QA Consistencia Gastos');

    const acc = await post(context, ACCOUNTS_API, user.cookie, {
      name: 'Cuenta Principal',
      type: 'CHECKING',
      currency: 'COP',
      initialBalance: 5_000_000,
      openedAt: '2026-01-01T00:00:00.000Z',
    });

    // Gastos regulares: $900.000 + $47.001 = $947.001 (caso exacto QA KAN-300)
    await post(context, TRANSACTIONS_API, user.cookie, {
      type: 'EXPENSE',
      accountId: acc.id,
      categoryId: user.expenseCatId,
      amount: 900_000,
      occurredAt: '2026-06-05T15:00:00.000Z',
      description: 'Arriendo junio',
    });
    await post(context, TRANSACTIONS_API, user.cookie, {
      type: 'EXPENSE',
      accountId: acc.id,
      categoryId: user.secondExpenseCatId,
      amount: 47_001,
      occurredAt: '2026-06-08T15:00:00.000Z',
      description: 'Servicios varios',
    });

    // Pago de deuda con $500.000 de capital (no es gasto) + $240.000 de intereses (sí es gasto)
    // Total esperado de gastos en TODAS las vistas: 947.001 + 240.000 = 1.187.001
    const debt = await post(context, DEBTS_API, user.cookie, {
      name: 'Crédito Libre Inversión',
      creditor: 'Banco Nacional',
      type: 'BANK_LOAN',
      currency: 'COP',
      initialPrincipal: 10_000_000,
      annualRateBps: 1800,
      interestMethod: 'FRENCH',
      frequency: 'MONTHLY',
      totalInstallments: 36,
      startDate: '2026-01-01T12:00:00.000Z',
      nextDueDate: '2026-06-15T12:00:00.000Z',
    });

    await post(context, `${DEBTS_API}/${debt.id}/payments`, user.cookie, {
      sourceAccountId: acc.id,
      principalAmount: 500_000,
      interestAmount: 240_000,
      insuranceAmount: 0,
      feesAmount: 0,
      occurredAt: '2026-06-15T15:00:00.000Z',
      description: 'Cuota junio crédito',
    });

    const q = 'from=2026-06-01&to=2026-06-30';
    const filters = { from: '2026-06-01', to: '2026-06-30' };

    // 1. Panel (/analytics/overview)
    const overviewRes = await request(server(context))
      .get(`${ANALYTICS_API}/overview?${q}`)
      .set('Cookie', user.cookie)
      .expect(200);
    const overviewExpenses = overviewRes.body.data.kpisByCurrency[0].expenses as number;

    // 2. Analítica — Flujo mensual (/analytics/series/monthly-flow)
    const monthlyFlowRes = await request(server(context))
      .get(`${ANALYTICS_API}/series/monthly-flow?${q}`)
      .set('Cookie', user.cookie)
      .expect(200);
    const monthlyFlowExpenses = monthlyFlowRes.body.data.byCurrency[0].totals.expenses as number;

    // 3. Analítica — Distribución por categoría (/analytics/series/category-distribution)
    const catDistRes = await request(server(context))
      .get(`${ANALYTICS_API}/series/category-distribution?${q}&type=EXPENSE`)
      .set('Cookie', user.cookie)
      .expect(200);
    const catDistCop = catDistRes.body.data.byCurrency[0] as {
      totalAmount: number;
      items: Array<{ categoryName: string; amount: number; percentage: number }>;
    };
    const interestCat = catDistCop.items.find((item) => item.categoryName === 'Intereses de deuda');
    expect(interestCat).toBeDefined();
    expect(interestCat?.amount).toBe(240_000);
    expect(catDistCop.items.reduce((sum, item) => sum + item.percentage, 0)).toBeCloseTo(100, 1);

    // 4. Reportes — Historial de transacciones (TRANSACTIONS preview + PDF)
    const txPreview = await post(
      context,
      `${REPORTS_API}/preview`,
      user.cookie,
      { reportType: 'TRANSACTIONS', filters },
      200,
    );
    const txReportExpenses = txPreview.totalsByCurrency[0].metrics.expenses as number;
    const debtPaymentRow = (
      txPreview.sections[0].sampleRows as Array<{ type: string; categoryName: string }>
    ).find((row) => row.type === 'Pago deuda');
    expect(debtPaymentRow?.categoryName).toBe('Intereses de deuda');

    // 5. Reportes — Ingresos y gastos (INCOME_EXPENSES) y Resumen financiero (FINANCIAL_SUMMARY)
    const incExpPreview = await post(
      context,
      `${REPORTS_API}/preview`,
      user.cookie,
      { reportType: 'INCOME_EXPENSES', filters },
      200,
    );
    const incExpExpenses = incExpPreview.totalsByCurrency[0].metrics.expenses as number;

    const finSummaryPreview = await post(
      context,
      `${REPORTS_API}/preview`,
      user.cookie,
      { reportType: 'FINANCIAL_SUMMARY', filters },
      200,
    );
    const finSummaryExpenses = finSummaryPreview.totalsByCurrency[0].metrics.expenses as number;

    // Todas las vistas deben reportar exactamente $1.187.001
    expect(overviewExpenses).toBe(1_187_001);
    expect(monthlyFlowExpenses).toBe(1_187_001);
    expect(catDistCop.totalAmount).toBe(1_187_001);
    expect(txReportExpenses).toBe(1_187_001);
    expect(incExpExpenses).toBe(1_187_001);
    expect(finSummaryExpenses).toBe(1_187_001);
  });
});
