import { eq } from 'drizzle-orm';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  auditLogs,
  transactionAttachments,
} from '../src/shared/infrastructure/database/schema/index.js';
import { InMemoryObjectStorageAdapter } from '../src/shared/infrastructure/storage/in-memory-object-storage.adapter.js';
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

async function makeCleanPng(): Promise<Buffer> {
  return sharp({
    create: { width: 80, height: 80, channels: 3, background: { r: 25, g: 145, b: 95 } },
  })
    .png()
    .toBuffer();
}

function makeMinimalPdf(extra = ''): Buffer {
  return Buffer.from(
    `%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R ${extra} >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n`,
    'latin1',
  );
}

interface WorkspaceFixture {
  cookie: string;
  userId: string;
  workspaceId: string;
  checkingId: string;
  savingsId: string;
  expenseCatId: string;
  incomeCatId: string;
}

async function setupWorkspaceFixture(
  context: TestApp,
  email: string,
  displayName: string,
): Promise<WorkspaceFixture> {
  const reg = await request(server(context))
    .post(`${AUTH_API}/register`)
    .send({ email, password: 'secreto-seguro-123', displayName })
    .expect(201);
  const cookie = sessionCookieOf(reg);
  const workspaceId = reg.body.data.workspace.id as string;
  const userId = reg.body.data.user.id as string;

  const checking = await request(server(context))
    .post(ACCOUNTS_API)
    .set('Cookie', cookie)
    .send({ name: 'Cuenta Corriente', type: 'CHECKING', initialBalance: 2_000_000 })
    .expect(201);

  const savings = await request(server(context))
    .post(ACCOUNTS_API)
    .set('Cookie', cookie)
    .send({ name: 'Ahorros', type: 'SAVINGS', initialBalance: 500_000 })
    .expect(201);

  const cats = await request(server(context)).get(CATEGORIES_API).set('Cookie', cookie).expect(200);
  const items = cats.body.data.items as Array<{ id: string; type: string }>;
  const expenseCat = items.find((c) => c.type === 'EXPENSE');
  const incomeCat = items.find((c) => c.type === 'INCOME');
  if (!expenseCat || !incomeCat) {
    throw new Error('No se encontraron categorías por defecto.');
  }

  return {
    cookie,
    userId,
    workspaceId,
    checkingId: checking.body.data.id as string,
    savingsId: savings.body.data.id as string,
    expenseCatId: expenseCat.id,
    incomeCatId: incomeCat.id,
  };
}

async function uploadAndConfirmAttachment(
  context: TestApp,
  storage: InMemoryObjectStorageAdapter,
  input: {
    cookie: string;
    workspaceId: string;
    transactionId: string;
    filename: string;
    contentType: string;
    body: Buffer;
  },
) {
  const intent = await request(server(context))
    .post(`${TRANSACTIONS_API}/${input.transactionId}/attachments/upload-intent`)
    .set('Cookie', input.cookie)
    .send({
      filename: input.filename,
      contentType: input.contentType,
      sizeBytes: input.body.byteLength,
    })
    .expect(201);

  const attachmentId = intent.body.data.attachmentId as string;
  const stagingKey = `staging/attachments/${input.workspaceId}/${attachmentId}`;
  expect(intent.body.data.uploadUrl).toContain(encodeURIComponent(stagingKey));

  await storage.putObject({
    key: stagingKey,
    body: input.body,
    contentType: input.contentType,
  });

  const confirmed = await request(server(context))
    .post(`${TRANSACTIONS_API}/${input.transactionId}/attachments/${attachmentId}/confirm`)
    .set('Cookie', input.cookie)
    .expect(200);

  return {
    attachmentId,
    stagingKey,
    confirmed: confirmed.body.data,
  };
}

describe('Transaction Attachments (PostgreSQL + R2 Quarantine)', () => {
  let context: TestApp;
  let storage: InMemoryObjectStorageAdapter;

  beforeAll(async () => {
    storage = new InMemoryObjectStorageAdapter();
    context = await createTestApp({ objectStorage: storage });
  });

  beforeEach(async () => {
    storage.clear();
    await context.reset();
  });

  afterAll(async () => {
    await (context as TestApp | undefined)?.close();
  });

  it('adjunta múltiples evidencias (PNG sanitizado + PDF limpio) en INCOME, EXPENSE (DRAFT/POSTED), TRANSFER y ADJUSTMENT', async () => {
    const ana = await setupWorkspaceFixture(context, 'ana.att@example.com', 'Ana Adjuntos');
    const cleanPng = await makeCleanPng();
    const polyglotPng = Buffer.concat([cleanPng, Buffer.from('<script>alert(1)</script>', 'utf8')]);
    const cleanPdf = makeMinimalPdf();

    // 1. EXPENSE en DRAFT y luego POSTED
    const draftExpense = await request(server(context))
      .post(TRANSACTIONS_API)
      .set('Cookie', ana.cookie)
      .send({
        type: 'EXPENSE',
        status: 'DRAFT',
        accountId: ana.checkingId,
        categoryId: ana.expenseCatId,
        amount: 120_000,
        occurredAt: '2026-12-16T10:00:00.000Z',
        description: 'Factura proveedor',
      })
      .expect(201);
    const expenseId = draftExpense.body.data.id as string;

    const first = await uploadAndConfirmAttachment(context, storage, {
      cookie: ana.cookie,
      workspaceId: ana.workspaceId,
      transactionId: expenseId,
      filename: 'recibo-foto.png',
      contentType: 'image/png',
      body: polyglotPng,
    });
    expect(first.confirmed.contentType).toBe('image/png');
    expect(first.confirmed.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(first.confirmed.canDelete).toBe(true);
    expect(storage.getStoredObject(first.stagingKey)).toBeUndefined();

    const finalPngKey = `workspaces/${ana.workspaceId}/attachments/${first.attachmentId}.png`;
    const storedPng = storage.getStoredObject(finalPngKey);
    expect(storedPng).toBeDefined();
    expect(storedPng?.body.toString('utf8')).not.toContain('<script>');

    // Publicar el movimiento y adjuntar un segundo archivo PDF
    await request(server(context))
      .post(`${TRANSACTIONS_API}/${expenseId}/publish`)
      .set('Cookie', ana.cookie)
      .expect(200);

    const second = await uploadAndConfirmAttachment(context, storage, {
      cookie: ana.cookie,
      workspaceId: ana.workspaceId,
      transactionId: expenseId,
      filename: 'factura-dian.pdf',
      contentType: 'application/pdf',
      body: cleanPdf,
    });
    expect(second.confirmed.contentType).toBe('application/pdf');

    // GET /transactions/:id expone attachments[] y attachmentCount
    const detail = await request(server(context))
      .get(`${TRANSACTIONS_API}/${expenseId}`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(detail.body.data.attachmentCount).toBe(2);
    expect(detail.body.data.attachments).toHaveLength(2);

    // GET /transactions expone attachmentCount agregado
    const listed = await request(server(context))
      .get(TRANSACTIONS_API)
      .set('Cookie', ana.cookie)
      .expect(200);
    const foundInList = (
      listed.body.data.items as Array<{ id: string; attachmentCount?: number }>
    ).find((tx) => tx.id === expenseId);
    expect(foundInList?.attachmentCount).toBe(2);

    // GET /transactions/:id/attachments/:attachmentId/download devuelve URL con disposition=attachment
    const download = await request(server(context))
      .get(`${TRANSACTIONS_API}/${expenseId}/attachments/${second.attachmentId}/download`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(download.body.data.downloadUrl).toContain('disposition=attachment');
    expect(download.body.data.originalFilename).toBe('factura-dian.pdf');

    // 2. INCOME
    const income = await request(server(context))
      .post(TRANSACTIONS_API)
      .set('Cookie', ana.cookie)
      .send({
        type: 'INCOME',
        accountId: ana.checkingId,
        categoryId: ana.incomeCatId,
        amount: 500_000,
        occurredAt: '2026-12-16T11:00:00.000Z',
        description: 'Pago cliente',
      })
      .expect(201);
    await uploadAndConfirmAttachment(context, storage, {
      cookie: ana.cookie,
      workspaceId: ana.workspaceId,
      transactionId: income.body.data.id as string,
      filename: 'soporte-ingreso.pdf',
      contentType: 'application/pdf',
      body: cleanPdf,
    });

    // 3. TRANSFER
    const transfer = await request(server(context))
      .post(TRANSACTIONS_API)
      .set('Cookie', ana.cookie)
      .send({
        type: 'TRANSFER',
        accountId: ana.checkingId,
        destinationAccountId: ana.savingsId,
        amount: 200_000,
        occurredAt: '2026-12-16T12:00:00.000Z',
        description: 'Traslado ahorro',
      })
      .expect(201);
    await uploadAndConfirmAttachment(context, storage, {
      cookie: ana.cookie,
      workspaceId: ana.workspaceId,
      transactionId: transfer.body.data.id as string,
      filename: 'comprobante-transferencia.png',
      contentType: 'image/png',
      body: cleanPng,
    });

    // 4. ADJUSTMENT
    const adjustment = await request(server(context))
      .post(`${ACCOUNTS_API}/${ana.checkingId}/adjust`)
      .set('Cookie', ana.cookie)
      .send({ targetBalance: 2_250_000, reason: 'Conciliación extracto bancario' })
      .expect(200);
    await uploadAndConfirmAttachment(context, storage, {
      cookie: ana.cookie,
      workspaceId: ana.workspaceId,
      transactionId: adjustment.body.data.id as string,
      filename: 'extracto-bancario.pdf',
      contentType: 'application/pdf',
      body: cleanPdf,
    });

    const logs = await context.db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.actorUserId, ana.userId));
    const uploadLogs = logs.filter((log) => log.action === 'attachments:upload');
    expect(uploadLogs).toHaveLength(5);
  }, 120_000);

  it('bloquea PDFs maliciosos, SVG disfrazados, exceso de tamaño y aísla por workspace', async () => {
    const ana = await setupWorkspaceFixture(context, 'ana.sec@example.com', 'Ana Sec');
    const bob = await setupWorkspaceFixture(context, 'bob.sec@example.com', 'Bob Sec');

    const tx = await request(server(context))
      .post(TRANSACTIONS_API)
      .set('Cookie', ana.cookie)
      .send({
        type: 'EXPENSE',
        accountId: ana.checkingId,
        categoryId: ana.expenseCatId,
        amount: 50_000,
        occurredAt: '2026-12-16T10:00:00.000Z',
        description: 'Prueba seguridad',
      })
      .expect(201);
    const txId = tx.body.data.id as string;

    // Aislamiento multi-tenant: Bob no puede listar ni subir en el movimiento de Ana
    await request(server(context))
      .get(`${TRANSACTIONS_API}/${txId}/attachments`)
      .set('Cookie', bob.cookie)
      .expect(404);

    await request(server(context))
      .post(`${TRANSACTIONS_API}/${txId}/attachments/upload-intent`)
      .set('Cookie', bob.cookie)
      .send({ filename: 'test.pdf', contentType: 'application/pdf', sizeBytes: 512 })
      .expect(404);

    // Exceso de tamaño (> 10 MB) -> 422 FILE_TOO_LARGE
    const tooBig = await request(server(context))
      .post(`${TRANSACTIONS_API}/${txId}/attachments/upload-intent`)
      .set('Cookie', ana.cookie)
      .send({
        filename: 'grande.pdf',
        contentType: 'application/pdf',
        sizeBytes: 11 * 1024 * 1024,
      })
      .expect(422);
    expect(tooBig.body.errors.code).toBe('FILE_TOO_LARGE');

    // PDF con /JavaScript -> 422 MALICIOUS_FILE_DETECTED, staging limpiado, status REJECTED
    const evilPdf = makeMinimalPdf('/OpenAction << /S /JavaScript /JS (app.alert(1)) >>');
    const pdfIntent = await request(server(context))
      .post(`${TRANSACTIONS_API}/${txId}/attachments/upload-intent`)
      .set('Cookie', ana.cookie)
      .send({
        filename: 'malicioso.pdf',
        contentType: 'application/pdf',
        sizeBytes: evilPdf.byteLength,
      })
      .expect(201);
    const pdfAttachmentId = pdfIntent.body.data.attachmentId as string;
    const pdfStagingKey = `staging/attachments/${ana.workspaceId}/${pdfAttachmentId}`;

    await storage.putObject({
      key: pdfStagingKey,
      body: evilPdf,
      contentType: 'application/pdf',
    });

    const rejectedPdf = await request(server(context))
      .post(`${TRANSACTIONS_API}/${txId}/attachments/${pdfAttachmentId}/confirm`)
      .set('Cookie', ana.cookie)
      .expect(422);
    expect(rejectedPdf.body.errors.code).toBe('MALICIOUS_FILE_DETECTED');
    expect(storage.getStoredObject(pdfStagingKey)).toBeUndefined();

    const [row] = await context.db
      .select()
      .from(transactionAttachments)
      .where(eq(transactionAttachments.id, pdfAttachmentId));
    expect(row?.status).toBe('REJECTED');

    // SVG disfrazado de PNG -> 422 MALICIOUS_FILE_DETECTED
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>x()</script></svg>');
    const svgIntent = await request(server(context))
      .post(`${TRANSACTIONS_API}/${txId}/attachments/upload-intent`)
      .set('Cookie', ana.cookie)
      .send({
        filename: 'trampa.png',
        contentType: 'image/png',
        sizeBytes: svg.byteLength,
      })
      .expect(201);
    const svgAttachmentId = svgIntent.body.data.attachmentId as string;
    const svgStagingKey = `staging/attachments/${ana.workspaceId}/${svgAttachmentId}`;
    await storage.putObject({ key: svgStagingKey, body: svg, contentType: 'image/png' });

    const rejectedSvg = await request(server(context))
      .post(`${TRANSACTIONS_API}/${txId}/attachments/${svgAttachmentId}/confirm`)
      .set('Cookie', ana.cookie)
      .expect(422);
    expect(rejectedSvg.body.errors.code).toBe('MALICIOUS_FILE_DETECTED');
    expect(storage.getStoredObject(svgStagingKey)).toBeUndefined();

    // Confirmar sin haber subido archivo a staging/ -> 410 ATTACHMENT_UPLOAD_EXPIRED
    const missingIntent = await request(server(context))
      .post(`${TRANSACTIONS_API}/${txId}/attachments/upload-intent`)
      .set('Cookie', ana.cookie)
      .send({ filename: 'nunca-subido.pdf', contentType: 'application/pdf', sizeBytes: 120 })
      .expect(201);
    const expired = await request(server(context))
      .post(
        `${TRANSACTIONS_API}/${txId}/attachments/${missingIntent.body.data.attachmentId}/confirm`,
      )
      .set('Cookie', ana.cookie)
      .expect(410);
    expect(expired.body.errors.code).toBe('ATTACHMENT_UPLOAD_EXPIRED');
  });

  it('aplica límite de 5 adjuntos, permite eliminar y bloquea mutaciones al revertir (o sobre REVERSAL)', async () => {
    const ana = await setupWorkspaceFixture(context, 'ana.rules@example.com', 'Ana Reglas');
    const cleanPdf = makeMinimalPdf();

    const tx = await request(server(context))
      .post(TRANSACTIONS_API)
      .set('Cookie', ana.cookie)
      .send({
        type: 'EXPENSE',
        accountId: ana.checkingId,
        categoryId: ana.expenseCatId,
        amount: 100_000,
        occurredAt: '2026-12-16T10:00:00.000Z',
        description: 'Gasto con límite de evidencias',
      })
      .expect(201);
    const txId = tx.body.data.id as string;

    const attachmentIds: string[] = [];
    for (let i = 1; i <= 5; i++) {
      const uploaded = await uploadAndConfirmAttachment(context, storage, {
        cookie: ana.cookie,
        workspaceId: ana.workspaceId,
        transactionId: txId,
        filename: `evidencia-${i}.pdf`,
        contentType: 'application/pdf',
        body: cleanPdf,
      });
      attachmentIds.push(uploaded.attachmentId);
    }

    // 6.º adjunto bloqueado con 422 ATTACHMENT_LIMIT_EXCEEDED
    const sixth = await request(server(context))
      .post(`${TRANSACTIONS_API}/${txId}/attachments/upload-intent`)
      .set('Cookie', ana.cookie)
      .send({
        filename: 'evidencia-6.pdf',
        contentType: 'application/pdf',
        sizeBytes: cleanPdf.byteLength,
      })
      .expect(422);
    expect(sixth.body.errors.code).toBe('ATTACHMENT_LIMIT_EXCEEDED');

    // Eliminar uno libera el cupo y borra el objeto en R2 + registra auditoría
    const removedId = attachmentIds[0] as string;
    const removedKey = `workspaces/${ana.workspaceId}/attachments/${removedId}.pdf`;
    expect(storage.getStoredObject(removedKey)).toBeDefined();

    await request(server(context))
      .delete(`${TRANSACTIONS_API}/${txId}/attachments/${removedId}`)
      .set('Cookie', ana.cookie)
      .expect(204);
    expect(storage.getStoredObject(removedKey)).toBeUndefined();

    const logsAfterDelete = await context.db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.actorUserId, ana.userId));
    expect(logsAfterDelete.some((log) => log.action === 'attachments:delete')).toBe(true);

    // Revertir el movimiento: adjuntos existentes quedan en solo lectura (canDelete: false)
    const reversed = await request(server(context))
      .post(`${TRANSACTIONS_API}/${txId}/reverse`)
      .set('Cookie', ana.cookie)
      .send({ reason: 'Duplicado contable' })
      .expect(200);
    const reversalId = reversed.body.data.reversal.id as string;

    const listAfterReverse = await request(server(context))
      .get(`${TRANSACTIONS_API}/${txId}/attachments`)
      .set('Cookie', ana.cookie)
      .expect(200);
    expect(listAfterReverse.body.data).toHaveLength(4);
    expect(
      (listAfterReverse.body.data as Array<{ canDelete: boolean }>).every(
        (item) => item.canDelete === false,
      ),
    ).toBe(true);

    // Subir o eliminar en movimiento revertido -> 409 ATTACHMENT_TRANSACTION_REVERSED
    const uploadOnReversed = await request(server(context))
      .post(`${TRANSACTIONS_API}/${txId}/attachments/upload-intent`)
      .set('Cookie', ana.cookie)
      .send({
        filename: 'tardio.pdf',
        contentType: 'application/pdf',
        sizeBytes: cleanPdf.byteLength,
      })
      .expect(409);
    expect(uploadOnReversed.body.errors.code).toBe('ATTACHMENT_TRANSACTION_REVERSED');

    const remainingId = attachmentIds[1] as string;
    const deleteOnReversed = await request(server(context))
      .delete(`${TRANSACTIONS_API}/${txId}/attachments/${remainingId}`)
      .set('Cookie', ana.cookie)
      .expect(409);
    expect(deleteOnReversed.body.errors.code).toBe('ATTACHMENT_TRANSACTION_REVERSED');

    // Descarga sigue permitida para trazabilidad contable
    await request(server(context))
      .get(`${TRANSACTIONS_API}/${txId}/attachments/${remainingId}/download`)
      .set('Cookie', ana.cookie)
      .expect(200);

    // Movimiento tipo REVERSAL nunca admite adjuntos -> 422 ATTACHMENT_NOT_ALLOWED_FOR_TRANSACTION
    const onReversal = await request(server(context))
      .post(`${TRANSACTIONS_API}/${reversalId}/attachments/upload-intent`)
      .set('Cookie', ana.cookie)
      .send({
        filename: 'en-reversion.pdf',
        contentType: 'application/pdf',
        sizeBytes: cleanPdf.byteLength,
      })
      .expect(422);
    expect(onReversal.body.errors.code).toBe('ATTACHMENT_NOT_ALLOWED_FOR_TRANSACTION');
  }, 120_000);
});
