import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from './helpers/test-app.js';

const AUTH_API = '/api/v1/auth';
const ACCOUNTS_API = '/api/v1/accounts';
const CATEGORIES_API = '/api/v1/categories';
const TRANSACTIONS_API = '/api/v1/transactions';
const DEBTS_API = '/api/v1/debts';
const SAVINGS_GOALS_API = '/api/v1/savings-goals';
const NOTIFICATIONS_API = '/api/v1/notifications';
const ANALYTICS_API = '/api/v1/analytics';
const NET_WORTH_API = '/api/v1/net-worth';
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
  if (!found) throw new Error('Falta cookie de sesión.');
  return found.split(';')[0] as string;
}

async function registerUser(context: TestApp, email: string, displayName = 'Ana Analítica') {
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

describe('Analytics Dashboard, Series, Comparison & Anomalies (E4 / KAN-6)', () => {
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

  it('rechaza acceso sin sesión (401) y aísla analítica, movimientos y alertas por workspace', async () => {
    await request(server(context)).get(`${ANALYTICS_API}/overview`).expect(401);
    await request(server(context)).get(`${ANALYTICS_API}/series/monthly-flow`).expect(401);
    await request(server(context)).get(`${ANALYTICS_API}/compare`).expect(401);
    await request(server(context)).get(`${ANALYTICS_API}/anomalies`).expect(401);

    const ana = await registerUser(context, 'ana.iso@example.com', 'Ana A');
    const bob = await registerUser(context, 'bob.iso@example.com', 'Bob B');

    const acc = await post(context, ACCOUNTS_API, ana.cookie, {
      name: 'Corriente Ana',
      type: 'CHECKING',
      initialBalance: 4_000_000,
      openedAt: '2026-01-01T00:00:00.000Z',
    });
    await post(context, TRANSACTIONS_API, ana.cookie, {
      type: 'INCOME',
      accountId: acc.id,
      categoryId: ana.incomeCatId,
      amount: 2_000_000,
      occurredAt: '2026-06-15T15:00:00.000Z',
      description: 'Salario Ana',
    });
    await post(context, NOTIFICATIONS_API, ana.cookie, {
      type: 'PENDING_SYNC',
      severity: 'INFO',
      title: 'Alerta privada de Ana',
      message: 'Solo visible para Ana',
    });

    const bobOverview = await request(server(context))
      .get(`${ANALYTICS_API}/overview?from=2026-06-01&to=2026-06-30`)
      .set('Cookie', bob.cookie)
      .expect(200);

    expect(bobOverview.body.data.isEmpty).toBe(true);
    expect(bobOverview.body.data.kpisByCurrency).toEqual([]);
    expect(bobOverview.body.data.recentTransactions).toEqual([]);
    expect(bobOverview.body.data.alerts.activeCount).toBe(0);
    expect(bobOverview.body.data.alerts.items).toEqual([]);
  });

  it('retorna estados vacíos claros NO_FINANCIAL_DATA y NO_DATA_IN_PERIOD (KAN-168)', async () => {
    const ana = await registerUser(context, 'ana.empty@example.com');

    const emptyRes = await request(server(context))
      .get(`${ANALYTICS_API}/overview?from=2026-06-01&to=2026-06-30`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(emptyRes.body.data.isEmpty).toBe(true);
    expect(emptyRes.body.data.hasDataInPeriod).toBe(false);
    expect(emptyRes.body.data.emptyState?.code).toBe('NO_FINANCIAL_DATA');
    expect(emptyRes.body.data.kpisByCurrency).toEqual([]);
    expect(emptyRes.body.data.recentTransactions).toEqual([]);
    expect(emptyRes.body.data.alerts.items).toEqual([]);

    await post(context, ACCOUNTS_API, ana.cookie, {
      name: 'Cuenta Principal',
      type: 'CHECKING',
      initialBalance: 1_500_000,
      openedAt: '2026-01-01T00:00:00.000Z',
    });

    const noDataRes = await request(server(context))
      .get(`${ANALYTICS_API}/overview?from=2026-06-01&to=2026-06-30`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(noDataRes.body.data.isEmpty).toBe(false);
    expect(noDataRes.body.data.hasDataInPeriod).toBe(false);
    expect(noDataRes.body.data.emptyState?.code).toBe('NO_DATA_IN_PERIOD');
    expect(noDataRes.body.data.kpisByCurrency[0]).toMatchObject({
      currency: 'COP',
      netWorth: 1_500_000,
      availableBalance: 1_500_000,
      income: 0,
      expenses: 0,
      netFlow: 0,
    });
  });

  it('reconcilia KPIs del overview excluyendo DRAFT y transacciones revertidas/REVERSAL (KAN-168, KAN-169, KAN-170)', async () => {
    const ana = await registerUser(context, 'ana.kpis@example.com');

    const checking = await post(context, ACCOUNTS_API, ana.cookie, {
      name: 'Corriente',
      type: 'CHECKING',
      initialBalance: 10_000_000,
      openedAt: '2026-01-01T00:00:00.000Z',
    });
    const savingsAcc = await post(context, ACCOUNTS_API, ana.cookie, {
      name: 'Ahorros Meta',
      type: 'SAVINGS',
      initialBalance: 1_000_000,
      openedAt: '2026-01-01T00:00:00.000Z',
    });
    const cc = await post(context, ACCOUNTS_API, ana.cookie, {
      name: 'Visa Clásica',
      type: 'CREDIT_CARD',
      creditLimit: 5_000_000,
      billingDay: 15,
      paymentDueDay: 5,
      openedAt: '2026-01-01T00:00:00.000Z',
    });

    const debt = await post(context, DEBTS_API, ana.cookie, {
      name: 'Préstamo Personal',
      creditor: 'Banco Nacional',
      type: 'PERSONAL_LOAN',
      initialPrincipal: 2_000_000,
      annualRateBps: 1200,
      interestMethod: 'FRENCH',
      frequency: 'MONTHLY',
      totalInstallments: 24,
      startDate: '2026-01-01T00:00:00.000Z',
      nextDueDate: '2026-07-01T00:00:00.000Z',
    });
    await post(context, `${DEBTS_API}/${debt.id}/payments`, ana.cookie, {
      sourceAccountId: checking.id,
      principalAmount: 500_000,
      interestAmount: 0,
      occurredAt: '2026-06-05T15:00:00.000Z',
    });

    const goal = await post(context, SAVINGS_GOALS_API, ana.cookie, {
      accountId: savingsAcc.id,
      name: 'Fondo Emergencia',
      targetAmount: 3_000_000,
    });
    await post(context, `${SAVINGS_GOALS_API}/${goal.id}/contributions`, ana.cookie, {
      amount: 300_000,
      occurredAt: '2026-06-06T15:00:00.000Z',
    });

    await post(context, TRANSACTIONS_API, ana.cookie, {
      type: 'INCOME',
      accountId: checking.id,
      categoryId: ana.incomeCatId,
      amount: 3_000_000,
      occurredAt: '2026-06-10T15:00:00.000Z',
      description: 'Nómina junio',
    });
    await post(context, TRANSACTIONS_API, ana.cookie, {
      type: 'EXPENSE',
      accountId: checking.id,
      categoryId: ana.expenseCatId,
      amount: 400_000,
      occurredAt: '2026-06-11T15:00:00.000Z',
      description: 'Supermercado',
    });
    await post(context, `${ACCOUNTS_API}/${cc.id}/credit-card/purchase`, ana.cookie, {
      categoryId: ana.secondExpenseCatId,
      amount: 250_000,
      occurredAt: '2026-06-12T15:00:00.000Z',
      description: 'Compra TC',
    });
    const draft = await post(context, TRANSACTIONS_API, ana.cookie, {
      type: 'EXPENSE',
      status: 'DRAFT',
      accountId: checking.id,
      categoryId: ana.expenseCatId,
      amount: 999_000,
      occurredAt: '2026-06-13T15:00:00.000Z',
      description: 'Borrador excluido',
    });
    const orig = await post(context, TRANSACTIONS_API, ana.cookie, {
      type: 'EXPENSE',
      accountId: checking.id,
      categoryId: ana.expenseCatId,
      amount: 150_000,
      occurredAt: '2026-06-14T15:00:00.000Z',
      description: 'Cobro duplicado',
    });
    const rev = await post(
      context,
      `${TRANSACTIONS_API}/${orig.id}/reverse`,
      ana.cookie,
      { reason: 'Duplicado por error' },
      200,
    );
    await post(context, NOTIFICATIONS_API, ana.cookie, {
      type: 'BUDGET_THRESHOLD',
      severity: 'WARNING',
      title: 'Presupuesto al 85%',
      message: 'Te acercas al límite mensual.',
    });

    const overviewRes = await request(server(context))
      .get(`${ANALYTICS_API}/overview?from=2026-06-01&to=2026-06-30&recentLimit=20`)
      .set('Cookie', ana.cookie)
      .expect(200);
    const overview = overviewRes.body.data;
    const cop = overview.kpisByCurrency[0];

    // Nota: la reversión se registra en clock.now() (> 2026-06-30), por lo que al cierre de
    // junio el libro aún refleja el débito original de 150_000 en checking. El patrimonio neto
    // descuenta tanto la tarjeta (250_000) como el capital pendiente del préstamo (1_500_000):
    // 12_950_000 - 1_750_000 = 11_200_000 (idéntico a /net-worth?asOf=period.to).
    expect(cop).toEqual({
      currency: 'COP',
      netWorth: 11_200_000,
      totalAssets: 12_950_000,
      availableBalance: 12_950_000,
      totalLiabilities: 1_750_000,
      creditCardDebt: 250_000,
      activeDebtPrincipal: 1_500_000,
      totalDebt: 1_750_000,
      income: 3_000_000,
      expenses: 650_000,
      netFlow: 2_350_000,
      accumulatedSavings: 300_000,
    });

    const nwRes = await request(server(context))
      .get(`${NET_WORTH_API}?asOf=${encodeURIComponent(overview.period.to)}`)
      .set('Cookie', ana.cookie)
      .expect(200);
    const nwCop = nwRes.body.data.byCurrency.find(
      (c: { currency: string }) => c.currency === 'COP',
    );
    expect(cop.netWorth).toBe(nwCop.netWorth);
    expect(cop.totalAssets).toBe(nwCop.totalAssets);
    expect(cop.totalLiabilities).toBe(nwCop.totalLiabilities);

    const recentIds = (overview.recentTransactions as Array<{ id: string }>).map((t) => t.id);
    expect(recentIds).not.toContain(draft.id);
    expect(recentIds).not.toContain(orig.id);
    expect(recentIds).not.toContain(rev.reversal.id);
    expect(overview.alerts.activeCount).toBe(1);
    expect(overview.alerts.unreadCount).toBe(1);
    expect(overview.alerts.items[0].title).toBe('Presupuesto al 85%');
  });

  it('respeta zona horaria, rechaza rangos inválidos y garantiza consistencia cruzada (KAN-173, KAN-174, KAN-177, KAN-187)', async () => {
    const ana = await registerUser(context, 'ana.tz@example.com');

    const inv = await request(server(context))
      .get(`${ANALYTICS_API}/overview?from=2026-12-31&to=2026-12-01`)
      .set('Cookie', ana.cookie)
      .expect(400);
    expect(inv.body.errors.code).toBe('INVALID_PERIOD_RANGE');

    const mixed = await request(server(context))
      .get(`${ANALYTICS_API}/overview?preset=THIS_MONTH&from=2026-12-01`)
      .set('Cookie', ana.cookie)
      .expect(400);
    expect(mixed.body.errors.code).toBe('INVALID_PERIOD_RANGE');

    const checking = await post(context, ACCOUNTS_API, ana.cookie, {
      name: 'Corriente',
      type: 'CHECKING',
      initialBalance: 5_000_000,
      openedAt: '2026-01-01T00:00:00.000Z',
    });
    const goal = await post(context, SAVINGS_GOALS_API, ana.cookie, {
      accountId: checking.id,
      name: 'Viaje',
      targetAmount: 2_000_000,
    });
    await post(context, `${SAVINGS_GOALS_API}/${goal.id}/contributions`, ana.cookie, {
      amount: 450_000,
      occurredAt: '2026-11-15T15:00:00.000Z',
    });

    // 2026-12-01T02:00:00Z = 2026-11-30 21:00 America/Bogota -> noviembre, NO diciembre
    await post(context, TRANSACTIONS_API, ana.cookie, {
      type: 'EXPENSE',
      accountId: checking.id,
      categoryId: ana.expenseCatId,
      amount: 120_000,
      occurredAt: '2026-12-01T02:00:00.000Z',
      description: 'Cena 30 nov Bogotá',
    });
    await post(context, TRANSACTIONS_API, ana.cookie, {
      type: 'INCOME',
      accountId: checking.id,
      categoryId: ana.incomeCatId,
      amount: 1_000_000,
      occurredAt: '2026-11-10T15:00:00.000Z',
      description: 'Ingreso nov',
    });
    await post(context, TRANSACTIONS_API, ana.cookie, {
      type: 'EXPENSE',
      accountId: checking.id,
      categoryId: ana.secondExpenseCatId,
      amount: 80_000,
      occurredAt: '2026-11-20T15:00:00.000Z',
      description: 'Transporte nov',
    });

    const decOverview = await request(server(context))
      .get(`${ANALYTICS_API}/overview?from=2026-12-01&to=2026-12-31`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(decOverview.body.data.hasDataInPeriod).toBe(false);
    expect(decOverview.body.data.kpisByCurrency[0].expenses).toBe(0);

    const q = 'from=2026-11-01&to=2026-11-30';
    const ovRes = await request(server(context))
      .get(`${ANALYTICS_API}/overview?${q}`)
      .set('Cookie', ana.cookie)
      .expect(200);
    const flRes = await request(server(context))
      .get(`${ANALYTICS_API}/series/monthly-flow?${q}`)
      .set('Cookie', ana.cookie)
      .expect(200);
    const catRes = await request(server(context))
      .get(`${ANALYTICS_API}/series/category-distribution?${q}&type=EXPENSE`)
      .set('Cookie', ana.cookie)
      .expect(200);
    const nwEvoRes = await request(server(context))
      .get(`${ANALYTICS_API}/series/net-worth-evolution?${q}`)
      .set('Cookie', ana.cookie)
      .expect(200);
    const savRes = await request(server(context))
      .get(`${ANALYTICS_API}/series/savings-progress?${q}`)
      .set('Cookie', ana.cookie)
      .expect(200);
    const cmpRes = await request(server(context))
      .get(`${ANALYTICS_API}/compare?${q}&mode=PREVIOUS_PERIOD`)
      .set('Cookie', ana.cookie)
      .expect(200);
    const nwRes = await request(server(context))
      .get(`${NET_WORTH_API}?asOf=${encodeURIComponent(ovRes.body.data.period.to)}`)
      .set('Cookie', ana.cookie)
      .expect(200);

    const kpi = ovRes.body.data.kpisByCurrency[0];
    const flow = flRes.body.data.byCurrency[0];
    const cat = catRes.body.data.byCurrency[0];
    const nw = nwRes.body.data.byCurrency[0];
    const evoPts = nwEvoRes.body.data.byCurrency[0].points;
    const lastEvo = evoPts[evoPts.length - 1];
    const sav = savRes.body.data.byCurrency[0];
    const cmp = cmpRes.body.data.byCurrency[0];

    expect(kpi).toMatchObject({ income: 1_000_000, expenses: 200_000, netFlow: 800_000 });
    expect(flow.totals).toEqual({
      income: kpi.income,
      expenses: kpi.expenses,
      netFlow: kpi.netFlow,
    });
    expect(cat.totalAmount).toBe(kpi.expenses);
    expect(kpi.netWorth).toBe(nw.netWorth);
    expect(kpi.totalAssets).toBe(nw.totalAssets);
    expect(kpi.totalLiabilities).toBe(nw.totalLiabilities);
    expect(lastEvo).toMatchObject({
      netWorth: kpi.netWorth,
      totalAssets: kpi.totalAssets,
      totalLiabilities: kpi.totalLiabilities,
    });
    expect(sav.totalAccumulated).toBe(kpi.accumulatedSavings);
    expect(cmp.income.current).toBe(kpi.income);
    expect(cmp.expenses.current).toBe(kpi.expenses);
    expect(cmp.netFlow.current).toBe(kpi.netFlow);
    expect(cmp.netWorthEnd.current).toBe(kpi.netWorth);
  });

  it('entrega series temporales: monthly-flow zero-fill, category-distribution, net-worth-evolution y savings-progress (KAN-178, KAN-179)', async () => {
    const ana = await registerUser(context, 'ana.series@example.com');
    const acc = await post(context, ACCOUNTS_API, ana.cookie, {
      name: 'Corriente',
      type: 'CHECKING',
      initialBalance: 2_000_000,
      openedAt: '2026-01-01T00:00:00.000Z',
    });
    await post(context, TRANSACTIONS_API, ana.cookie, {
      type: 'INCOME',
      accountId: acc.id,
      categoryId: ana.incomeCatId,
      amount: 1_000_000,
      occurredAt: '2026-10-10T15:00:00.000Z',
      description: 'Ingreso oct',
    });
    await post(context, TRANSACTIONS_API, ana.cookie, {
      type: 'EXPENSE',
      accountId: acc.id,
      categoryId: ana.expenseCatId,
      amount: 300_000,
      occurredAt: '2026-10-15T15:00:00.000Z',
      description: 'Gasto oct',
    });
    await post(context, TRANSACTIONS_API, ana.cookie, {
      type: 'EXPENSE',
      accountId: acc.id,
      categoryId: ana.secondExpenseCatId,
      amount: 100_000,
      occurredAt: '2026-12-10T15:00:00.000Z',
      description: 'Gasto dic',
    });
    const goal = await post(context, SAVINGS_GOALS_API, ana.cookie, {
      accountId: acc.id,
      name: 'Laptop',
      targetAmount: 1_000_000,
    });
    await post(context, `${SAVINGS_GOALS_API}/${goal.id}/contributions`, ana.cookie, {
      amount: 200_000,
      occurredAt: '2026-10-20T15:00:00.000Z',
    });
    await post(context, `${SAVINGS_GOALS_API}/${goal.id}/contributions`, ana.cookie, {
      amount: 300_000,
      occurredAt: '2026-12-05T15:00:00.000Z',
    });

    const flowRes = await request(server(context))
      .get(`${ANALYTICS_API}/series/monthly-flow?from=2026-10-01&to=2026-12-31`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(flowRes.body.data.byCurrency[0].points).toEqual([
      { month: '2026-10', income: 1_000_000, expenses: 300_000, netFlow: 700_000 },
      { month: '2026-11', income: 0, expenses: 0, netFlow: 0 },
      { month: '2026-12', income: 0, expenses: 100_000, netFlow: -100_000 },
    ]);

    const expDist = await request(server(context))
      .get(
        `${ANALYTICS_API}/series/category-distribution?from=2026-10-01&to=2026-12-31&type=EXPENSE`,
      )
      .set('Cookie', ana.cookie)
      .expect(200);
    const expItems = expDist.body.data.byCurrency[0].items as Array<{ percentage: number }>;
    expect(expItems).toHaveLength(2);
    expect(expItems.reduce((s, i) => s + i.percentage, 0)).toBeCloseTo(100, 1);

    const incDist = await request(server(context))
      .get(
        `${ANALYTICS_API}/series/category-distribution?from=2026-10-01&to=2026-12-31&type=INCOME`,
      )
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(incDist.body.data.byCurrency[0].totalAmount).toBe(1_000_000);

    const autoRes = await request(server(context))
      .get(
        `${ANALYTICS_API}/series/net-worth-evolution?from=2026-10-01&to=2026-12-31&granularity=AUTO`,
      )
      .set('Cookie', ana.cookie)
      .expect(200);
    const dayRes = await request(server(context))
      .get(
        `${ANALYTICS_API}/series/net-worth-evolution?from=2026-10-01&to=2026-10-05&granularity=DAY`,
      )
      .set('Cookie', ana.cookie)
      .expect(200);
    const weekRes = await request(server(context))
      .get(
        `${ANALYTICS_API}/series/net-worth-evolution?from=2026-10-01&to=2026-10-31&granularity=WEEK`,
      )
      .set('Cookie', ana.cookie)
      .expect(200);
    const monthRes = await request(server(context))
      .get(
        `${ANALYTICS_API}/series/net-worth-evolution?from=2026-10-01&to=2026-12-31&granularity=MONTH`,
      )
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(autoRes.body.data.granularity).toBe('WEEK');
    expect(dayRes.body.data.byCurrency[0].points).toHaveLength(5);
    expect(weekRes.body.data.granularity).toBe('WEEK');
    expect(monthRes.body.data.byCurrency[0].points).toHaveLength(3);
    expect(monthRes.body.data.byCurrency[0].points[2].netWorth).toBe(2_600_000);

    const savRes = await request(server(context))
      .get(`${ANALYTICS_API}/series/savings-progress?from=2026-10-01&to=2026-12-31`)
      .set('Cookie', ana.cookie)
      .expect(200);
    const savCop = savRes.body.data.byCurrency[0];
    expect(savCop).toMatchObject({
      totalTarget: 1_000_000,
      totalAccumulated: 500_000,
      overallProgressPercent: 50,
    });
    expect(savCop.timeline).toEqual([
      { month: '2026-10', contributed: 200_000, withdrawn: 0, net: 200_000, cumulative: 200_000 },
      { month: '2026-11', contributed: 0, withdrawn: 0, net: 0, cumulative: 200_000 },
      { month: '2026-12', contributed: 300_000, withdrawn: 0, net: 300_000, cumulative: 500_000 },
    ]);
  });

  it('compara periodos MONTH_OVER_MONTH, YEAR_OVER_YEAR y PREVIOUS_PERIOD sin mezclar monedas (KAN-183, KAN-184, KAN-185)', async () => {
    const ana = await registerUser(context, 'ana.compare@example.com');
    const copAcc = await post(context, ACCOUNTS_API, ana.cookie, {
      name: 'Cuenta COP',
      type: 'CHECKING',
      currency: 'COP',
      initialBalance: 1_000_000,
      openedAt: '2025-01-01T00:00:00.000Z',
    });
    const usdAcc = await post(context, ACCOUNTS_API, ana.cookie, {
      name: 'Cuenta USD',
      type: 'CHECKING',
      currency: 'USD',
      initialBalance: 100_00,
      openedAt: '2025-01-01T00:00:00.000Z',
    });

    await post(context, TRANSACTIONS_API, ana.cookie, {
      type: 'EXPENSE',
      accountId: copAcc.id,
      categoryId: ana.expenseCatId,
      amount: 200_000,
      occurredAt: '2025-05-15T15:00:00.000Z',
      description: 'May 25',
    });
    await post(context, TRANSACTIONS_API, ana.cookie, {
      type: 'EXPENSE',
      accountId: copAcc.id,
      categoryId: ana.expenseCatId,
      amount: 400_000,
      occurredAt: '2026-04-15T15:00:00.000Z',
      description: 'Apr 26',
    });
    await post(context, TRANSACTIONS_API, ana.cookie, {
      type: 'EXPENSE',
      accountId: usdAcc.id,
      categoryId: ana.expenseCatId,
      amount: 50_00,
      occurredAt: '2026-04-15T15:00:00.000Z',
      description: 'USD Apr 26',
    });
    await post(context, TRANSACTIONS_API, ana.cookie, {
      type: 'EXPENSE',
      accountId: copAcc.id,
      categoryId: ana.expenseCatId,
      amount: 500_000,
      occurredAt: '2026-05-15T15:00:00.000Z',
      description: 'May 26',
    });
    await post(context, TRANSACTIONS_API, ana.cookie, {
      type: 'EXPENSE',
      accountId: usdAcc.id,
      categoryId: ana.expenseCatId,
      amount: 100_00,
      occurredAt: '2026-05-15T15:00:00.000Z',
      description: 'USD May 26',
    });

    const mom = await request(server(context))
      .get(`${ANALYTICS_API}/compare?from=2026-05-01&to=2026-05-31&mode=MONTH_OVER_MONTH`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(mom.body.data.mode).toBe('MONTH_OVER_MONTH');
    expect(mom.body.data.byCurrency).toHaveLength(2);
    const momCop = mom.body.data.byCurrency.find((c: { currency: string }) => c.currency === 'COP');
    const momUsd = mom.body.data.byCurrency.find((c: { currency: string }) => c.currency === 'USD');
    expect(momCop.expenses).toMatchObject({
      current: 500_000,
      previous: 400_000,
      absoluteDelta: 100_000,
      percentageDelta: 25,
      direction: 'UP',
    });
    expect(momUsd.expenses).toMatchObject({
      current: 100_00,
      previous: 50_00,
      absoluteDelta: 50_00,
      percentageDelta: 100,
      direction: 'UP',
    });
    expect(mom.body.data.byCategory).toHaveLength(2);

    const yoy = await request(server(context))
      .get(`${ANALYTICS_API}/compare?from=2026-05-01&to=2026-05-31&mode=YEAR_OVER_YEAR`)
      .set('Cookie', ana.cookie)
      .expect(200);
    const yoyCop = yoy.body.data.byCurrency.find((c: { currency: string }) => c.currency === 'COP');
    expect(yoyCop.expenses).toMatchObject({
      current: 500_000,
      previous: 200_000,
      absoluteDelta: 300_000,
      percentageDelta: 150,
      direction: 'UP',
    });

    const prev = await request(server(context))
      .get(`${ANALYTICS_API}/compare?from=2026-05-11&to=2026-05-20&mode=PREVIOUS_PERIOD`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(prev.body.data.mode).toBe('PREVIOUS_PERIOD');
    expect(prev.body.data.previousPeriod.daysCount).toBe(10);
    expect(prev.body.data.previousPeriod.fromLocalDate).toBe('2026-05-01');
    expect(prev.body.data.previousPeriod.toLocalDate).toBe('2026-05-10');
  });

  it('detecta gastos inusuales explicables sin falsos positivos en categorías nuevas ni mutación (KAN-188, KAN-189, KAN-190, KAN-191)', async () => {
    const ana = await registerUser(context, 'ana.anomalies@example.com');
    const acc = await post(context, ACCOUNTS_API, ana.cookie, {
      name: 'Corriente',
      type: 'CHECKING',
      initialBalance: 5_000_000,
      openedAt: '2026-01-01T00:00:00.000Z',
    });

    for (const [i, amount] of [15_000, 65_000, 20_000, 60_000].entries()) {
      await post(context, TRANSACTIONS_API, ana.cookie, {
        type: 'EXPENSE',
        accountId: acc.id,
        categoryId: ana.expenseCatId,
        amount,
        occurredAt: `2026-06-0${i + 2}T15:00:00.000Z`,
        description: `Normal ${i + 1}`,
      });
    }
    const spike = await post(context, TRANSACTIONS_API, ana.cookie, {
      type: 'EXPENSE',
      accountId: acc.id,
      categoryId: ana.expenseCatId,
      amount: 250_000,
      occurredAt: '2026-06-15T15:00:00.000Z',
      description: 'Pico inusual',
    });
    await post(context, TRANSACTIONS_API, ana.cookie, {
      type: 'EXPENSE',
      accountId: acc.id,
      categoryId: ana.secondExpenseCatId,
      amount: 900_000,
      occurredAt: '2026-06-16T15:00:00.000Z',
      description: 'Categoría nueva sin historial',
    });

    const before = await request(server(context))
      .get(`${TRANSACTIONS_API}?limit=50`)
      .set('Cookie', ana.cookie)
      .expect(200);

    const res = await request(server(context))
      .get(`${ANALYTICS_API}/anomalies?from=2026-06-01&to=2026-06-30`)
      .set('Cookie', ana.cookie)
      .expect(200);
    const report = res.body.data;
    expect(report.categoryStats.length).toBeGreaterThanOrEqual(2);
    expect(report.trends.length).toBeGreaterThanOrEqual(2);
    expect(report.anomalies).toHaveLength(1);
    expect(report.anomalies[0].transactionId).toBe(spike.id);
    expect(report.anomalies[0].explanation).toMatchObject({
      mean: expect.any(Number),
      median: expect.any(Number),
      stdDev: expect.any(Number),
      thresholdAmount: expect.any(Number),
      deviationMultiple: expect.any(Number),
      summary: expect.any(String),
    });
    expect(report.anomalies[0].explanation.summary.length).toBeGreaterThan(10);

    const strict = await request(server(context))
      .get(`${ANALYTICS_API}/anomalies?from=2026-06-01&to=2026-06-30&stdDevMultiplier=10`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(strict.body.data.anomalies).toHaveLength(0);

    const page1 = await request(server(context))
      .get(`${ANALYTICS_API}/anomalies?from=2026-06-01&to=2026-06-30&limit=1&offset=0`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(page1.body.data.pagination).toEqual({ total: 1, limit: 1, offset: 0, hasMore: false });

    const page2 = await request(server(context))
      .get(`${ANALYTICS_API}/anomalies?from=2026-06-01&to=2026-06-30&limit=1&offset=1`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(page2.body.data.anomalies).toHaveLength(0);
    expect(page2.body.data.pagination).toEqual({ total: 1, limit: 1, offset: 1, hasMore: false });

    const after = await request(server(context))
      .get(`${TRANSACTIONS_API}?limit=50`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(after.body.data.items).toEqual(before.body.data.items);
  }, 120_000);

  it('descuenta préstamos activos en patrimonio neto de overview, /net-worth, evolución y comparación (KAN-299)', async () => {
    const ana = await registerUser(context, 'ana.kan299@example.com');

    const bank = await post(context, ACCOUNTS_API, ana.cookie, {
      name: 'Cuenta Principal',
      type: 'CHECKING',
      initialBalance: 5_062_999,
      openedAt: '2026-01-01T00:00:00.000Z',
    });
    await post(context, ACCOUNTS_API, ana.cookie, {
      name: 'Tarjeta Oro',
      type: 'CREDIT_CARD',
      initialBalance: 500_000,
      creditLimit: 5_000_000,
      billingDay: 15,
      paymentDueDay: 28,
      openedAt: '2026-01-01T00:00:00.000Z',
    });

    // Préstamo de $22.000.000 desde junio + abono de $900.000 a capital en junio -> deuda préstamos $21.100.000
    // Para replicar exacto el caso QA: activos = 5_062_999 (sumamos ingreso de 900k para mantener 5_062_999 tras pago)
    await post(context, TRANSACTIONS_API, ana.cookie, {
      type: 'INCOME',
      accountId: bank.id,
      categoryId: ana.incomeCatId,
      amount: 900_000,
      occurredAt: '2026-06-01T15:00:00.000Z',
      description: 'Reposición para abono',
    });

    const loan = await post(context, DEBTS_API, ana.cookie, {
      name: 'Crédito Libre Inversión',
      creditor: 'Banco Central',
      type: 'BANK_LOAN',
      initialPrincipal: 22_000_000,
      annualRateBps: 1400,
      interestMethod: 'FRENCH',
      frequency: 'MONTHLY',
      totalInstallments: 48,
      startDate: '2026-06-01T12:00:00.000Z',
      nextDueDate: '2026-07-01T12:00:00.000Z',
    });

    await post(context, `${DEBTS_API}/${loan.id}/payments`, ana.cookie, {
      sourceAccountId: bank.id,
      principalAmount: 900_000,
      interestAmount: 0,
      occurredAt: '2026-06-15T15:00:00.000Z',
    });

    // Al cierre de junio: activos = 5_062_999, tarjeta = 500_000, préstamo = 21_100_000
    // totalLiabilities = totalDebt = 21_600_000, netWorth = 5_062_999 - 21_600_000 = -16_537_001
    const q = 'from=2026-06-01&to=2026-06-30';
    const ovRes = await request(server(context))
      .get(`${ANALYTICS_API}/overview?${q}`)
      .set('Cookie', ana.cookie)
      .expect(200);
    const kpi = ovRes.body.data.kpisByCurrency[0];
    expect(kpi).toMatchObject({
      totalAssets: 5_062_999,
      creditCardDebt: 500_000,
      activeDebtPrincipal: 21_100_000,
      totalLiabilities: 21_600_000,
      totalDebt: 21_600_000,
      netWorth: -16_537_001,
    });

    // /net-worth cuadra exactamente
    const nwRes = await request(server(context))
      .get(`${NET_WORTH_API}?asOf=${encodeURIComponent(ovRes.body.data.period.to)}`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(nwRes.body.data.byCurrency[0]).toMatchObject({
      totalAssets: 5_062_999,
      totalLiabilities: 21_600_000,
      netWorth: -16_537_001,
    });

    // Evolución mayo -> junio: en mayo el préstamo aún no existe (+4_562_999); en junio sí (-16_537_001)
    const evoRes = await request(server(context))
      .get(
        `${ANALYTICS_API}/series/net-worth-evolution?from=2026-05-01&to=2026-06-30&granularity=MONTH`,
      )
      .set('Cookie', ana.cookie)
      .expect(200);
    const points = evoRes.body.data.byCurrency[0].points as Array<{
      date: string;
      totalAssets: number;
      totalLiabilities: number;
      netWorth: number;
    }>;
    expect(points).toHaveLength(2);
    expect(points[0]).toMatchObject({
      totalAssets: 5_062_999,
      totalLiabilities: 500_000,
      netWorth: 4_562_999,
    });
    expect(points[1]).toMatchObject({
      totalAssets: 5_062_999,
      totalLiabilities: 21_600_000,
      netWorth: -16_537_001,
    });

    // Comparación mes a mes refleja el mismo patrimonio de cierre
    const cmpRes = await request(server(context))
      .get(`${ANALYTICS_API}/compare?${q}&mode=MONTH_OVER_MONTH`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(cmpRes.body.data.byCurrency[0].netWorthEnd).toMatchObject({
      previous: 4_562_999,
      current: -16_537_001,
    });

    // Pagar $1.000.000 solo de capital (0 interés) en julio mantiene neutro el patrimonio neto
    await post(context, `${DEBTS_API}/${loan.id}/payments`, ana.cookie, {
      sourceAccountId: bank.id,
      principalAmount: 1_000_000,
      interestAmount: 0,
      occurredAt: '2026-07-05T15:00:00.000Z',
    });

    const julOv = await request(server(context))
      .get(`${ANALYTICS_API}/overview?from=2026-07-01&to=2026-07-31`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(julOv.body.data.kpisByCurrency[0]).toMatchObject({
      totalAssets: 4_062_999,
      activeDebtPrincipal: 20_100_000,
      totalLiabilities: 20_600_000,
      netWorth: -16_537_001,
    });
  }, 120_000);

  it('conserva el historial de patrimonio neto al saldar una deuda (PAID_OFF) y excluye deudas canceladas (KAN-299)', async () => {
    const ana = await registerUser(context, 'ana.kan299.paidoff@example.com');

    const bank = await post(context, ACCOUNTS_API, ana.cookie, {
      name: 'Cuenta Principal',
      type: 'CHECKING',
      initialBalance: 5_000_000,
      openedAt: '2026-01-01T00:00:00.000Z',
    });

    await post(context, DEBTS_API, ana.cookie, {
      name: 'Préstamo Largo Plazo',
      creditor: 'Banco A',
      type: 'BANK_LOAN',
      initialPrincipal: 10_000_000,
      annualRateBps: 1200,
      interestMethod: 'FRENCH',
      frequency: 'MONTHLY',
      totalInstallments: 24,
      startDate: '2026-12-01T12:00:00.000Z',
      nextDueDate: '2027-01-01T12:00:00.000Z',
    });

    const shortLoan = await post(context, DEBTS_API, ana.cookie, {
      name: 'Préstamo Corto',
      creditor: 'Banco B',
      type: 'PERSONAL_LOAN',
      initialPrincipal: 1_000_000,
      annualRateBps: 0,
      interestMethod: 'ZERO_INTEREST',
      frequency: 'MONTHLY',
      totalInstallments: 1,
      startDate: '2026-12-01T12:00:00.000Z',
      nextDueDate: '2026-12-27T12:00:00.000Z',
    });

    const cancelledLoan = await post(context, DEBTS_API, ana.cookie, {
      name: 'Préstamo Anulado',
      creditor: 'Banco C',
      type: 'PERSONAL_LOAN',
      initialPrincipal: 500_000,
      annualRateBps: 0,
      interestMethod: 'ZERO_INTEREST',
      frequency: 'MONTHLY',
      totalInstallments: 1,
      startDate: '2026-12-01T12:00:00.000Z',
      nextDueDate: '2026-12-27T12:00:00.000Z',
    });

    await request(server(context))
      .patch(`${DEBTS_API}/${cancelledLoan.id}`)
      .set('Cookie', ana.cookie)
      .send({ status: 'CANCELLED' })
      .expect(200);

    // 1. Antes de saldar el préstamo corto: 1/12/2026 debe tener pasivos $11.000.000 y patrimonio -$6.000.000
    const evoBefore = await request(server(context))
      .get(
        `${ANALYTICS_API}/series/net-worth-evolution?from=2026-12-01&to=2026-12-27&granularity=DAY`,
      )
      .set('Cookie', ana.cookie)
      .expect(200);
    const pointsBefore = evoBefore.body.data.byCurrency[0].points as Array<{
      date: string;
      totalAssets: number;
      totalLiabilities: number;
      netWorth: number;
    }>;
    const dec1Before = pointsBefore.find((point) => point.date === '2026-12-01');
    expect(dec1Before).toMatchObject({
      totalAssets: 5_000_000,
      totalLiabilities: 11_000_000,
      netWorth: -6_000_000,
    });

    // 2. Saldar el 100% del capital el 27/12/2026 -> pasa a estado PAID_OFF
    await post(context, `${DEBTS_API}/${shortLoan.id}/payments`, ana.cookie, {
      sourceAccountId: bank.id,
      principalAmount: 1_000_000,
      interestAmount: 0,
      occurredAt: '2026-12-27T15:00:00.000Z',
    });

    const paidOffDebtRes = await request(server(context))
      .get(`${DEBTS_API}/${shortLoan.id}`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(paidOffDebtRes.body.data.status).toBe('PAID_OFF');

    // 3. Después de saldar: los días anteriores NO cambian y el día del pago NO dibuja caída fantasma
    const evoAfter = await request(server(context))
      .get(
        `${ANALYTICS_API}/series/net-worth-evolution?from=2026-12-01&to=2026-12-27&granularity=DAY`,
      )
      .set('Cookie', ana.cookie)
      .expect(200);
    const pointsAfter = evoAfter.body.data.byCurrency[0].points as Array<{
      date: string;
      totalAssets: number;
      totalLiabilities: number;
      netWorth: number;
    }>;
    const dec1After = pointsAfter.find((point) => point.date === '2026-12-01');
    const dec26After = pointsAfter.find((point) => point.date === '2026-12-26');
    const dec27After = pointsAfter.find((point) => point.date === '2026-12-27');

    expect(dec1After).toMatchObject({
      totalAssets: 5_000_000,
      totalLiabilities: 11_000_000,
      netWorth: -6_000_000,
    });
    expect(dec26After).toMatchObject({
      totalAssets: 5_000_000,
      totalLiabilities: 11_000_000,
      netWorth: -6_000_000,
    });
    expect(dec27After).toMatchObject({
      totalAssets: 4_000_000,
      totalLiabilities: 10_000_000,
      netWorth: -6_000_000,
    });

    // 4. Corte histórico en /net-worth y /analytics/overview + /compare también son consistentes
    const historicalNw = await request(server(context))
      .get(`${NET_WORTH_API}?asOf=${encodeURIComponent('2026-12-15T23:59:59.000Z')}`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(historicalNw.body.data.byCurrency[0]).toMatchObject({
      totalAssets: 5_000_000,
      totalLiabilities: 11_000_000,
      netWorth: -6_000_000,
    });

    const ovAfter = await request(server(context))
      .get(`${ANALYTICS_API}/overview?from=2026-12-01&to=2026-12-31`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(ovAfter.body.data.kpisByCurrency[0]).toMatchObject({
      totalAssets: 4_000_000,
      activeDebtPrincipal: 10_000_000,
      totalLiabilities: 10_000_000,
      netWorth: -6_000_000,
    });

    const cmpAfter = await request(server(context))
      .get(`${ANALYTICS_API}/compare?from=2026-12-27&to=2026-12-27&mode=PREVIOUS_PERIOD`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(cmpAfter.body.data.byCurrency[0].netWorthEnd).toMatchObject({
      previous: -6_000_000,
      current: -6_000_000,
    });
  }, 120_000);
});
