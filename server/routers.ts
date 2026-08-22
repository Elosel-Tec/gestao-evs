import { COOKIE_NAME } from "@shared/const";
import { and, asc, desc, eq, gt, gte, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { TRPCError } from "@trpc/server";
import PDFDocument from "pdfkit";
import { protectedProcedure, publicProcedure, router } from "./_core/trpc";
import { getDb, getRequiredDb } from "./db";
import { storagePut } from "./storage";
import { auditLogs, bioimpedanceAssessmentVersions, bioimpedanceAssessments, clientFollowUps, clients, expenses, inventoryLots, memberships, products, purchaseDocuments, purchaseItems, saleItems, sales, suppliers, units } from "../drizzle/schema";
import { processamento_papelPermitido, type EvsRole } from "../shared/access";
import { processamento_alocarLotes } from "../shared/inventory";
import { calcularIntervaloMedio, calcularStatusRisco } from "../shared/recurrence";
import { processamento_receitaEquilibrio } from "../shared/metrics";
import { processamento_compraPodeAprovar } from "../shared/purchases";

const unitInput = z.object({ organizationId: z.number().int().positive(), unitId: z.number().int().positive() });
const money = z.number().finite().nonnegative();
const processamento_csv = (value: unknown) => JSON.stringify(value ?? "");

async function processamento_gerarRelatorioBioimpedanciaPdf(clientName: string, rows: Array<Record<string, unknown>>, versionsByAssessment: Map<number, number>) {
  return await new Promise<Buffer>((resolve, reject) => {
    const document = new PDFDocument({ size: "A4", margin: 42 });
    const chunks: Buffer[] = [];
    document.on("data", chunk => chunks.push(Buffer.from(chunk)));
    document.on("end", () => resolve(Buffer.concat(chunks)));
    document.on("error", reject);
    document.fontSize(18).fillColor("#2f5133").text("Histórico de bioimpedância", { align: "left" });
    document.moveDown(0.25).fontSize(11).fillColor("#4f5f4f").text(`Cliente: ${clientName}`);
    document.fontSize(8).fillColor("#8a6f4e").text("Relatório informativo. Não substitui avaliação ou orientação profissional de saúde.");
    document.moveDown(1);
    document.fontSize(9).fillColor("#2f5133").text("Data | Peso | Gordura | Músculo | Água | IMC | Cintura | Versões", { continued: false });
    document.moveTo(42, document.y + 4).lineTo(553, document.y + 4).strokeColor("#dfe8db").stroke();
    document.moveDown(0.4);
    rows.forEach(row => {
      if (document.y > 755) document.addPage();
      const date = row.measuredAt instanceof Date ? row.measuredAt.toLocaleDateString("pt-BR") : new Date(String(row.measuredAt)).toLocaleDateString("pt-BR");
      const value = (key: string, suffix = "") => row[key] === null || row[key] === undefined ? "—" : `${Number(row[key]).toFixed(1)}${suffix}`;
      document.fontSize(8).fillColor("#5f705f").text(`${date} | ${value("weightKg", " kg")} | ${value("bodyFatPct", "%")} | ${value("muscleMassKg", " kg")} | ${value("waterPct", "%")} | ${value("bmi")} | ${value("waistCm", " cm")} | ${versionsByAssessment.get(Number(row.id)) ?? 0}`, { width: 511 });
    });
    document.moveDown(1);
    document.fontSize(9).fillColor("#2f5133").text("Observações");
    rows.forEach(row => { if (row.notes) document.fontSize(8).fillColor("#5f705f").text(`${new Date(String(row.measuredAt)).toLocaleDateString("pt-BR")}: ${String(row.notes)}`); });
    document.fontSize(8).fillColor("#8a9989").text(`Gerado em ${new Date().toLocaleString("pt-BR")}`, 42, 790, { align: "left" });
    document.end();
  });
}

async function processamento_registrarAuditoria(db: Awaited<ReturnType<typeof getDb>>, userId: number, organizationId: number, unitId: number | null, action: string, entity: string, entityId: number, metadata?: Record<string, unknown>) {
  if (!db) return;
  const { auditLogs } = await import("../drizzle/schema");
  await db.insert(auditLogs).values({ organizationId, unitId, userId, action, entity, entityId, metadata: metadata ? JSON.stringify(metadata) : null });
}

export async function processamento_verificarAcesso(db: Awaited<ReturnType<typeof getDb>>, userId: number, organizationId: number, unitId: number | null, allowedRoles?: EvsRole[]) {
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Banco de dados indisponível" });
  const rows = await db.select({ role: memberships.role, unitId: memberships.unitId }).from(memberships).where(and(eq(memberships.userId, userId), eq(memberships.organizationId, organizationId), eq(memberships.status, "active")));
  const membership = rows.find(row => unitId === null || row.unitId === null || row.unitId === unitId);
  if (!membership) throw new TRPCError({ code: "FORBIDDEN", message: "Usuário sem acesso a esta organização/unidade" });
  if (!processamento_papelPermitido(membership.role, allowedRoles)) throw new TRPCError({ code: "FORBIDDEN", message: "Permissão insuficiente para esta ação" });
  return membership;
}

export const appRouter = router({
  system: systemRouter,
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true } as const;
    }),
  }),
  workspace: router({
    suppliers: protectedProcedure.input(unitInput).query(async ({ input, ctx }) => {
      const db = await getDb();
      await processamento_verificarAcesso(db, ctx.user.id, input.organizationId, input.unitId);
      if (!db) return [];
      return db.select().from(suppliers).where(eq(suppliers.organizationId, input.organizationId)).orderBy(asc(suppliers.name));
    }),
    createSupplier: protectedProcedure.input(unitInput.extend({ name: z.string().min(2).max(160), document: z.string().max(32).optional() })).mutation(async ({ input, ctx }) => {
      const db = await getDb();
      await processamento_verificarAcesso(db, ctx.user.id, input.organizationId, input.unitId, ["gestor"]);
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const result = await db.insert(suppliers).values({ organizationId: input.organizationId, name: input.name.trim(), document: input.document?.trim() || null });
      await processamento_registrarAuditoria(db, ctx.user.id, input.organizationId, input.unitId, "create", "supplier", Number(result[0].insertId), { name: input.name.trim() });
      return { id: Number(result[0].insertId) };
    }),
    updateSupplier: protectedProcedure.input(unitInput.extend({ supplierId: z.number().int().positive(), name: z.string().min(2).max(160), document: z.string().max(32).optional() })).mutation(async ({ input, ctx }) => {
      const db = await getDb();
      await processamento_verificarAcesso(db, ctx.user.id, input.organizationId, input.unitId, ["gestor"]);
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const current = await db.select().from(suppliers).where(and(eq(suppliers.id, input.supplierId), eq(suppliers.organizationId, input.organizationId))).limit(1);
      if (!current[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Fornecedor não encontrado" });
      await db.update(suppliers).set({ name: input.name.trim(), document: input.document?.trim() || null }).where(eq(suppliers.id, input.supplierId));
      await processamento_registrarAuditoria(db, ctx.user.id, input.organizationId, input.unitId, "update", "supplier", input.supplierId, { name: input.name.trim() });
      return { success: true } as const;
    }),
    access: protectedProcedure.input(unitInput).query(async ({ input, ctx }) => {
      const db = await getDb();
      const membership = await processamento_verificarAcesso(db, ctx.user.id, input.organizationId, input.unitId);
      return { role: membership.role, unitId: membership.unitId, organizationId: input.organizationId };
    }),
    summary: protectedProcedure.input(unitInput).query(async ({ input, ctx }) => {
      const db = await getRequiredDb();
      await processamento_verificarAcesso(db, ctx.user.id, input.organizationId, input.unitId);
      const [salesTotal, clientsTotal, stockCritical, expensesTotal, recentSales, marginRows] = await Promise.all([
        db.select({ total: sql<string>`coalesce(sum(${sales.total}), 0)` }).from(sales).where(and(eq(sales.organizationId, input.organizationId), eq(sales.unitId, input.unitId), eq(sales.status, "paid"))),
        db.select({ total: sql<number>`count(*)` }).from(clients).where(and(eq(clients.organizationId, input.organizationId), eq(clients.status, "active"))),
        db.select({ total: sql<number>`count(*)` }).from(inventoryLots).innerJoin(products, eq(inventoryLots.productId, products.id)).where(and(eq(inventoryLots.unitId, input.unitId), sql`${inventoryLots.quantity} <= ${products.minimumStock}`)),
        db.select({ total: sql<string>`coalesce(sum(${expenses.amount}), 0)` }).from(expenses).where(and(eq(expenses.organizationId, input.organizationId), eq(expenses.unitId, input.unitId), eq(expenses.status, "planned"))),
        db.select({ id: sales.id, total: sales.total, paymentMethod: sales.paymentMethod, status: sales.status, createdAt: sales.createdAt }).from(sales).where(and(eq(sales.organizationId, input.organizationId), eq(sales.unitId, input.unitId))).orderBy(desc(sales.createdAt)).limit(8),
        db.select({ revenue: sql<string>`coalesce(sum(${saleItems.quantity} * ${saleItems.unitPrice}), 0)`, cost: sql<string>`coalesce(sum(${saleItems.quantity} * ${saleItems.unitCost}), 0)` }).from(saleItems).innerJoin(sales, eq(saleItems.saleId, sales.id)).where(and(eq(sales.organizationId, input.organizationId), eq(sales.unitId, input.unitId), eq(sales.status, "paid"))),
      ]);
      const revenue = Number(marginRows[0]?.revenue ?? 0);
      const cost = Number(marginRows[0]?.cost ?? 0);
      const salesTotalValue = Number(salesTotal[0]?.total ?? 0);
      const expensesTotalValue = Number(expensesTotal[0]?.total ?? 0);
      const contributionMargin = revenue > 0 ? (revenue - cost) / revenue : 0;
      return { sales: salesTotalValue, clients: Number(clientsTotal[0]?.total ?? 0), stockCritical: Number(stockCritical[0]?.total ?? 0), expenses: expensesTotalValue, breakEvenRevenue: processamento_receitaEquilibrio(expensesTotalValue, contributionMargin), contributionMargin, recentSales, alerts: [] };
    }),
    sales: protectedProcedure.input(unitInput).query(async ({ input, ctx }) => {
      const db = await getDb();
      await processamento_verificarAcesso(db, ctx.user.id, input.organizationId, input.unitId);
      if (!db) return [];
      return db.select({ sale: sales, clientName: clients.name, itemCount: sql<number>`count(${saleItems.id})` }).from(sales).leftJoin(clients, eq(sales.clientId, clients.id)).leftJoin(saleItems, eq(sales.id, saleItems.saleId)).where(and(eq(sales.organizationId, input.organizationId), eq(sales.unitId, input.unitId))).groupBy(sales.id, clients.name).orderBy(desc(sales.createdAt)).limit(100);
    }),
    products: protectedProcedure.input(unitInput).query(async ({ input, ctx }) => {
      const db = await getDb();
      await processamento_verificarAcesso(db, ctx.user.id, input.organizationId, input.unitId);
      if (!db) return [];
      return db.select({ product: products, lot: inventoryLots }).from(inventoryLots).innerJoin(products, eq(inventoryLots.productId, products.id)).where(and(eq(products.organizationId, input.organizationId), eq(inventoryLots.unitId, input.unitId))).orderBy(asc(products.name));
    }),
    clients: protectedProcedure.input(unitInput).query(async ({ input, ctx }) => {
      const db = await getRequiredDb();
      await processamento_verificarAcesso(db, ctx.user.id, input.organizationId, input.unitId);
      if (!db) return [];
      return db.select().from(clients).where(and(eq(clients.organizationId, input.organizationId), sql`(${clients.unitId} = ${input.unitId} OR ${clients.unitId} IS NULL)`)).orderBy(desc(clients.createdAt)).limit(100);
    }),
    clientInsights: protectedProcedure.input(unitInput).query(async ({ input, ctx }) => {
      const db = await getRequiredDb();
      await processamento_verificarAcesso(db, ctx.user.id, input.organizationId, input.unitId);
      if (!db) return [];
      const clientRows = await db.select().from(clients).where(and(eq(clients.organizationId, input.organizationId), sql`(${clients.unitId} = ${input.unitId} OR ${clients.unitId} IS NULL)`)).limit(200);
      const salesRows = await db.select({ clientId: sales.clientId, createdAt: sales.createdAt }).from(sales).where(and(eq(sales.organizationId, input.organizationId), eq(sales.unitId, input.unitId), eq(sales.status, "paid"), sql`${sales.clientId} IS NOT NULL`)).orderBy(asc(sales.createdAt));
      const byClient = new Map<number, Date[]>();
      for (const sale of salesRows) { if (sale.clientId) byClient.set(sale.clientId, [...(byClient.get(sale.clientId) ?? []), sale.createdAt]); }
      const now = Date.now();
      return Promise.all(clientRows.map(async client => { const dates = byClient.get(client.id) ?? []; const averageIntervalDays = calcularIntervaloMedio(dates); const daysSinceLastPurchase = dates.length ? Math.floor((now - dates[dates.length - 1]!.getTime()) / 86400000) : null; const riskStatus = calcularStatusRisco(daysSinceLastPurchase, client.status); if (dates.length !== client.purchaseCount || (averageIntervalDays !== null && Math.abs(Number(client.averagePurchaseIntervalDays ?? 0) - averageIntervalDays) > 0.01) || client.status !== riskStatus) await db.update(clients).set({ purchaseCount: dates.length, averagePurchaseIntervalDays: averageIntervalDays === null ? null : averageIntervalDays.toFixed(2), status: riskStatus }).where(eq(clients.id, client.id)); return { ...client, purchaseCount: dates.length, averageIntervalDays, daysSinceLastPurchase, riskStatus }; }));
    }),
    followUps: protectedProcedure.input(unitInput).query(async ({ input, ctx }) => {
      const db = await getRequiredDb();
      await processamento_verificarAcesso(db, ctx.user.id, input.organizationId, input.unitId);
      if (!db) return [];
      return db.select({ followUp: clientFollowUps, clientName: clients.name, clientStatus: clients.status, lastPurchaseAt: clients.lastPurchaseAt }).from(clientFollowUps).innerJoin(clients, eq(clientFollowUps.clientId, clients.id)).where(and(eq(clientFollowUps.organizationId, input.organizationId), sql`(${clientFollowUps.unitId} = ${input.unitId} OR ${clientFollowUps.unitId} IS NULL)`)).orderBy(asc(clientFollowUps.nextActionAt)).limit(100);
    }),
    createFollowUp: protectedProcedure.input(z.object({ organizationId: z.number().int().positive(), unitId: z.number().int().positive(), clientId: z.number().int().positive(), nextAction: z.string().min(2).max(180), nextActionAt: z.coerce.date().optional(), notes: z.string().max(500).optional() })).mutation(async ({ input, ctx }) => {
      const db = await getDb();
      await processamento_verificarAcesso(db, ctx.user.id, input.organizationId, input.unitId, ["gestor", "atendente", "distribuidor", "consultor"]);
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const client = await db.select({ id: clients.id }).from(clients).where(and(eq(clients.id, input.clientId), eq(clients.organizationId, input.organizationId), sql`(${clients.unitId} = ${input.unitId} OR ${clients.unitId} IS NULL)`)).limit(1);
      if (!client[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Cliente não encontrado nesta unidade" });
      const result = await db.insert(clientFollowUps).values({ organizationId: input.organizationId, unitId: input.unitId, clientId: input.clientId, lastInteractionAt: new Date(), nextActionAt: input.nextActionAt ?? null, nextAction: input.nextAction, notes: input.notes ?? null });
      await processamento_registrarAuditoria(db, ctx.user.id, input.organizationId, input.unitId, "create", "client_follow_up", Number(result[0].insertId), { clientId: input.clientId });
      return { id: result[0].insertId };
    }),
    updateFollowUp: protectedProcedure.input(z.object({ organizationId: z.number().int().positive(), unitId: z.number().int().positive(), followUpId: z.number().int().positive(), status: z.enum(["open", "done", "cancelled"]).optional(), nextAction: z.string().min(2).max(180).optional(), nextActionAt: z.coerce.date().nullable().optional(), lastInteractionAt: z.coerce.date().nullable().optional(), notes: z.string().max(500).nullable().optional() })).mutation(async ({ input, ctx }) => {
      const db = await getDb();
      await processamento_verificarAcesso(db, ctx.user.id, input.organizationId, input.unitId, ["gestor", "atendente", "distribuidor", "consultor"]);
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await db.update(clientFollowUps).set({ status: input.status, nextAction: input.nextAction, nextActionAt: input.nextActionAt, lastInteractionAt: input.lastInteractionAt, notes: input.notes }).where(and(eq(clientFollowUps.id, input.followUpId), eq(clientFollowUps.organizationId, input.organizationId), eq(clientFollowUps.unitId, input.unitId)));
      await processamento_registrarAuditoria(db, ctx.user.id, input.organizationId, input.unitId, "update", "client_follow_up", input.followUpId, { status: input.status });
      return { success: true } as const;
    }),
    bioimpedanceHistory: protectedProcedure.input(z.object({ organizationId: z.number().int().positive(), unitId: z.number().int().positive(), clientId: z.number().int().positive() })).query(async ({ input, ctx }) => {
      const db = await getRequiredDb();
      await processamento_verificarAcesso(db, ctx.user.id, input.organizationId, input.unitId);
      const client = await db.select({ id: clients.id }).from(clients).where(and(eq(clients.id, input.clientId), eq(clients.organizationId, input.organizationId), sql`(${clients.unitId} = ${input.unitId} OR ${clients.unitId} IS NULL)`)).limit(1);
      if (!client[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Cliente não encontrado nesta unidade" });
      const rows = await db.select().from(bioimpedanceAssessments).where(and(eq(bioimpedanceAssessments.organizationId, input.organizationId), eq(bioimpedanceAssessments.unitId, input.unitId), eq(bioimpedanceAssessments.clientId, input.clientId))).orderBy(desc(bioimpedanceAssessments.measuredAt)).limit(100);
      return rows.map((row, index) => { const previous = rows[index + 1]; return { ...row, deltaWeightKg: previous ? Number(row.weightKg) - Number(previous.weightKg) : null, deltaBodyFatPct: previous && row.bodyFatPct !== null && previous.bodyFatPct !== null ? Number(row.bodyFatPct) - Number(previous.bodyFatPct) : null, deltaMuscleMassKg: previous && row.muscleMassKg !== null && previous.muscleMassKg !== null ? Number(row.muscleMassKg) - Number(previous.muscleMassKg) : null }; });
    }),
    createBioimpedance: protectedProcedure.input(z.object({ organizationId: z.number().int().positive(), unitId: z.number().int().positive(), clientId: z.number().int().positive(), measuredAt: z.coerce.date().optional(), weightKg: z.number().finite().positive(), bodyFatPct: z.number().finite().min(0).max(100).nullable().optional(), muscleMassKg: z.number().finite().nonnegative().nullable().optional(), visceralFatLevel: z.number().finite().nonnegative().nullable().optional(), bmi: z.number().finite().positive().nullable().optional(), waterPct: z.number().finite().min(0).max(100).nullable().optional(), basalMetabolicRate: z.number().finite().positive().nullable().optional(), waistCm: z.number().finite().positive().nullable().optional(), notes: z.string().max(500).nullable().optional() })).mutation(async ({ input, ctx }) => {
      const db = await getRequiredDb();
      await processamento_verificarAcesso(db, ctx.user.id, input.organizationId, input.unitId, ["gestor", "atendente", "consultor"]);
      const client = await db.select({ id: clients.id }).from(clients).where(and(eq(clients.id, input.clientId), eq(clients.organizationId, input.organizationId), sql`(${clients.unitId} = ${input.unitId} OR ${clients.unitId} IS NULL)`)).limit(1);
      if (!client[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Cliente não encontrado nesta unidade" });
      const result = await db.insert(bioimpedanceAssessments).values({ organizationId: input.organizationId, unitId: input.unitId, clientId: input.clientId, measuredBy: ctx.user.id, measuredAt: input.measuredAt ?? new Date(), weightKg: input.weightKg.toFixed(2), bodyFatPct: input.bodyFatPct?.toFixed(2) ?? null, muscleMassKg: input.muscleMassKg?.toFixed(2) ?? null, visceralFatLevel: input.visceralFatLevel?.toFixed(2) ?? null, bmi: input.bmi?.toFixed(2) ?? null, waterPct: input.waterPct?.toFixed(2) ?? null, basalMetabolicRate: input.basalMetabolicRate?.toFixed(2) ?? null, waistCm: input.waistCm?.toFixed(2) ?? null, notes: input.notes ?? null });
      await processamento_registrarAuditoria(db, ctx.user.id, input.organizationId, input.unitId, "create", "bioimpedance_assessment", Number(result[0].insertId), { clientId: input.clientId, measuredAt: (input.measuredAt ?? new Date()).toISOString() });
      return { id: Number(result[0].insertId) };
    }),
    bioimpedanceVersions: protectedProcedure.input(z.object({ organizationId: z.number().int().positive(), unitId: z.number().int().positive(), assessmentId: z.number().int().positive() })).query(async ({ input, ctx }) => {
      const db = await getRequiredDb();
      await processamento_verificarAcesso(db, ctx.user.id, input.organizationId, input.unitId);
      return db.select().from(bioimpedanceAssessmentVersions).where(and(eq(bioimpedanceAssessmentVersions.organizationId, input.organizationId), eq(bioimpedanceAssessmentVersions.unitId, input.unitId), eq(bioimpedanceAssessmentVersions.assessmentId, input.assessmentId))).orderBy(desc(bioimpedanceAssessmentVersions.versionNumber));
    }),
    updateBioimpedance: protectedProcedure.input(z.object({ organizationId: z.number().int().positive(), unitId: z.number().int().positive(), assessmentId: z.number().int().positive(), measuredAt: z.coerce.date(), weightKg: z.number().finite().positive(), bodyFatPct: z.number().finite().min(0).max(100).nullable().optional(), muscleMassKg: z.number().finite().nonnegative().nullable().optional(), visceralFatLevel: z.number().finite().nonnegative().nullable().optional(), bmi: z.number().finite().positive().nullable().optional(), waterPct: z.number().finite().min(0).max(100).nullable().optional(), basalMetabolicRate: z.number().finite().positive().nullable().optional(), waistCm: z.number().finite().positive().nullable().optional(), notes: z.string().max(500).nullable().optional(), changeReason: z.string().trim().min(3).max(240) })).mutation(async ({ input, ctx }) => {
      const db = await getRequiredDb();
      await processamento_verificarAcesso(db, ctx.user.id, input.organizationId, input.unitId, ["gestor", "atendente", "consultor"]);
      const current = await db.select().from(bioimpedanceAssessments).where(and(eq(bioimpedanceAssessments.id, input.assessmentId), eq(bioimpedanceAssessments.organizationId, input.organizationId), eq(bioimpedanceAssessments.unitId, input.unitId))).limit(1);
      if (!current[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Avaliação não encontrada nesta unidade" });
      const latest = await db.select({ versionNumber: bioimpedanceAssessmentVersions.versionNumber }).from(bioimpedanceAssessmentVersions).where(eq(bioimpedanceAssessmentVersions.assessmentId, input.assessmentId)).orderBy(desc(bioimpedanceAssessmentVersions.versionNumber)).limit(1);
      const previous = current[0];
      await db.insert(bioimpedanceAssessmentVersions).values({ assessmentId: previous.id, organizationId: previous.organizationId, unitId: previous.unitId, clientId: previous.clientId, versionNumber: (latest[0]?.versionNumber ?? 0) + 1, changedBy: ctx.user.id, changeReason: input.changeReason, measuredAt: previous.measuredAt, weightKg: previous.weightKg, bodyFatPct: previous.bodyFatPct, muscleMassKg: previous.muscleMassKg, visceralFatLevel: previous.visceralFatLevel, bmi: previous.bmi, waterPct: previous.waterPct, basalMetabolicRate: previous.basalMetabolicRate, waistCm: previous.waistCm, notes: previous.notes });
      await db.update(bioimpedanceAssessments).set({ measuredAt: input.measuredAt, weightKg: input.weightKg.toFixed(2), bodyFatPct: input.bodyFatPct?.toFixed(2) ?? null, muscleMassKg: input.muscleMassKg?.toFixed(2) ?? null, visceralFatLevel: input.visceralFatLevel?.toFixed(2) ?? null, bmi: input.bmi?.toFixed(2) ?? null, waterPct: input.waterPct?.toFixed(2) ?? null, basalMetabolicRate: input.basalMetabolicRate?.toFixed(2) ?? null, waistCm: input.waistCm?.toFixed(2) ?? null, notes: input.notes ?? null }).where(eq(bioimpedanceAssessments.id, input.assessmentId));
      await processamento_registrarAuditoria(db, ctx.user.id, input.organizationId, input.unitId, "update", "bioimpedance_assessment", input.assessmentId, { changeReason: input.changeReason, versionNumber: (latest[0]?.versionNumber ?? 0) + 1 });
      return { success: true } as const;
    }),
    exportBioimpedancePdf: protectedProcedure.input(z.object({ organizationId: z.number().int().positive(), unitId: z.number().int().positive(), clientId: z.number().int().positive() })).query(async ({ input, ctx }) => {
      const db = await getRequiredDb();
      await processamento_verificarAcesso(db, ctx.user.id, input.organizationId, input.unitId);
      const client = await db.select({ id: clients.id, name: clients.name }).from(clients).where(and(eq(clients.id, input.clientId), eq(clients.organizationId, input.organizationId), sql`(${clients.unitId} = ${input.unitId} OR ${clients.unitId} IS NULL)`)).limit(1);
      if (!client[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Cliente não encontrado nesta unidade" });
      const rows = await db.select().from(bioimpedanceAssessments).where(and(eq(bioimpedanceAssessments.organizationId, input.organizationId), eq(bioimpedanceAssessments.unitId, input.unitId), eq(bioimpedanceAssessments.clientId, input.clientId))).orderBy(asc(bioimpedanceAssessments.measuredAt));
      const versions = await db.select({ assessmentId: bioimpedanceAssessmentVersions.assessmentId }).from(bioimpedanceAssessmentVersions).where(and(eq(bioimpedanceAssessmentVersions.organizationId, input.organizationId), eq(bioimpedanceAssessmentVersions.unitId, input.unitId), eq(bioimpedanceAssessmentVersions.clientId, input.clientId)));
      const versionsByAssessment = new Map<number, number>();
      versions.forEach(version => versionsByAssessment.set(version.assessmentId, (versionsByAssessment.get(version.assessmentId) ?? 0) + 1));
      const pdf = await processamento_gerarRelatorioBioimpedanciaPdf(client[0].name, rows as Array<Record<string, unknown>>, versionsByAssessment);
      return { filename: `bioimpedancia-${client[0].name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.pdf`, contentBase64: pdf.toString("base64"), assessmentCount: rows.length };
    }),
    purchases: protectedProcedure.input(unitInput).query(async ({ input, ctx }) => {
      const db = await getDb();
      await processamento_verificarAcesso(db, ctx.user.id, input.organizationId, input.unitId);
      if (!db) return [];
      return db.select({ id: purchaseDocuments.id, organizationId: purchaseDocuments.organizationId, unitId: purchaseDocuments.unitId, supplierId: purchaseDocuments.supplierId, supplierName: suppliers.name, documentNumber: purchaseDocuments.documentNumber, sourceKey: purchaseDocuments.sourceKey, status: purchaseDocuments.status, extractedConfidence: purchaseDocuments.extractedConfidence, reviewedBy: purchaseDocuments.reviewedBy, reviewedAt: purchaseDocuments.reviewedAt, total: purchaseDocuments.total, createdAt: purchaseDocuments.createdAt }).from(purchaseDocuments).leftJoin(suppliers, eq(purchaseDocuments.supplierId, suppliers.id)).where(and(eq(purchaseDocuments.organizationId, input.organizationId), eq(purchaseDocuments.unitId, input.unitId))).orderBy(desc(purchaseDocuments.createdAt)).limit(100);
    }),
    purchaseItems: protectedProcedure.input(z.object({ organizationId: z.number().int().positive(), unitId: z.number().int().positive(), purchaseId: z.number().int().positive() })).query(async ({ input, ctx }) => {
      const db = await getDb();
      await processamento_verificarAcesso(db, ctx.user.id, input.organizationId, input.unitId);
      if (!db) return [];
      return db.select().from(purchaseItems).where(eq(purchaseItems.purchaseDocumentId, input.purchaseId)).orderBy(asc(purchaseItems.id));
    }),
    team: protectedProcedure.input(unitInput).query(async ({ input, ctx }) => {
      const db = await getRequiredDb();
      await processamento_verificarAcesso(db, ctx.user.id, input.organizationId, input.unitId);
      if (!db) return [];
      const { users } = await import("../drizzle/schema");
      const members = await db.select({ userId: memberships.userId, name: users.name, email: users.email, role: memberships.role, status: memberships.status }).from(memberships).innerJoin(users, eq(memberships.userId, users.id)).where(and(eq(memberships.organizationId, input.organizationId), sql`(${memberships.unitId} = ${input.unitId} OR ${memberships.unitId} IS NULL)`, eq(memberships.status, "active"))).orderBy(asc(users.name));
      const performance = await db.select({ sellerId: sales.sellerId, total: sql<string>`coalesce(sum(${sales.total}), 0)`, clientCount: sql<number>`count(distinct ${sales.clientId})` }).from(sales).where(and(eq(sales.organizationId, input.organizationId), eq(sales.unitId, input.unitId), eq(sales.status, "paid"))).groupBy(sales.sellerId);
      const clientSales = await db.select({ sellerId: sales.sellerId, clientId: sales.clientId }).from(sales).where(and(eq(sales.organizationId, input.organizationId), eq(sales.unitId, input.unitId), eq(sales.status, "paid"), sql`${sales.clientId} IS NOT NULL`));
      const repeatBySeller = new Map<number, { total: number; repeat: number }>();
      const clientsBySeller = new Map<number, Map<number, number>>();
      for (const row of clientSales) { if (!row.clientId) continue; const byClient = clientsBySeller.get(row.sellerId) ?? new Map<number, number>(); byClient.set(row.clientId, (byClient.get(row.clientId) ?? 0) + 1); clientsBySeller.set(row.sellerId, byClient); }
      clientsBySeller.forEach((byClient, sellerId) => { let repeat = 0; byClient.forEach(count => { if (count > 1) repeat += 1; }); repeatBySeller.set(sellerId, { total: byClient.size, repeat }); });
      const bySeller = new Map(performance.map(row => [row.sellerId, row]));
      return members.map(member => { const performanceRow = bySeller.get(member.userId); const retention = repeatBySeller.get(member.userId); return { ...member, salesTotal: performanceRow?.total ?? "0", externalClientCount: Number(performanceRow?.clientCount ?? 0), retentionRate: retention && retention.total > 0 ? Math.round((retention.repeat / retention.total) * 100) : null }; });
    }),
    expenses: protectedProcedure.input(unitInput).query(async ({ input, ctx }) => {
      const db = await getRequiredDb();
      await processamento_verificarAcesso(db, ctx.user.id, input.organizationId, input.unitId, ["gestor"]);
      if (!db) return [];
      return db.select().from(expenses).where(and(eq(expenses.organizationId, input.organizationId), eq(expenses.unitId, input.unitId))).orderBy(desc(expenses.createdAt)).limit(100);
    }),
    units: protectedProcedure.input(z.object({ organizationId: z.number().int().positive() })).query(async ({ input, ctx }) => {
      const db = await getDb();
      await processamento_verificarAcesso(db, ctx.user.id, input.organizationId, null);
      if (!db) return [];
      return db.select().from(units).where(eq(units.organizationId, input.organizationId)).orderBy(asc(units.name));
    }),
    receiveInventoryLot: protectedProcedure.input(z.object({ organizationId: z.number().int().positive(), unitId: z.number().int().positive(), productId: z.number().int().positive(), quantity: z.number().positive(), averageCost: money, lotCode: z.string().max(80).optional(), expiresAt: z.coerce.date().optional() })).mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await processamento_verificarAcesso(db, ctx.user.id, input.organizationId, input.unitId, ["gestor", "atendente"]);
      const product = await db.select().from(products).where(and(eq(products.id, input.productId), eq(products.organizationId, input.organizationId))).limit(1);
      if (!product[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Produto não encontrado nesta organização" });
      const result = await db.insert(inventoryLots).values({ unitId: input.unitId, productId: input.productId, quantity: input.quantity.toString(), averageCost: input.averageCost.toString(), lotCode: input.lotCode ?? null, expiresAt: input.expiresAt ?? null });
      await processamento_registrarAuditoria(db, ctx.user.id, input.organizationId, input.unitId, "receive", "inventory_lot", Number(result[0].insertId), { productId: input.productId, quantity: input.quantity, averageCost: input.averageCost });
      return { id: result[0].insertId };
    }),
    recordInventoryLoss: protectedProcedure.input(z.object({ organizationId: z.number().int().positive(), unitId: z.number().int().positive(), lotId: z.number().int().positive(), quantity: z.number().positive(), reason: z.string().min(2).max(180) })).mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await processamento_verificarAcesso(db, ctx.user.id, input.organizationId, input.unitId, ["gestor", "atendente"]);
      const lot = await db.select().from(inventoryLots).innerJoin(products, eq(inventoryLots.productId, products.id)).where(and(eq(inventoryLots.id, input.lotId), eq(inventoryLots.unitId, input.unitId), eq(products.organizationId, input.organizationId))).limit(1);
      if (!lot[0] || Number(lot[0].inventory_lots.quantity) < input.quantity) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Quantidade de perda maior que o saldo disponível" });
      await db.update(inventoryLots).set({ quantity: sql`${inventoryLots.quantity} - ${input.quantity}` }).where(and(eq(inventoryLots.id, input.lotId), gte(inventoryLots.quantity, input.quantity.toString())));
      await processamento_registrarAuditoria(db, ctx.user.id, input.organizationId, input.unitId, "loss", "inventory_lot", input.lotId, { quantity: input.quantity, reason: input.reason });
      return { success: true } as const;
    }),
    updateInventoryLot: protectedProcedure.input(z.object({ organizationId: z.number().int().positive(), unitId: z.number().int().positive(), lotId: z.number().int().positive(), quantity: z.number().finite().nonnegative(), averageCost: money, lotCode: z.string().max(80).optional(), expiresAt: z.coerce.date().nullable().optional() })).mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await processamento_verificarAcesso(db, ctx.user.id, input.organizationId, input.unitId, ["gestor", "atendente"]);
      const rows = await db.select({ lot: inventoryLots, product: products }).from(inventoryLots).innerJoin(products, eq(inventoryLots.productId, products.id)).where(and(eq(inventoryLots.id, input.lotId), eq(inventoryLots.unitId, input.unitId), eq(products.organizationId, input.organizationId))).limit(1);
      if (!rows[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Lote não encontrado" });
      await db.update(inventoryLots).set({ quantity: input.quantity.toString(), averageCost: input.averageCost.toString(), lotCode: input.lotCode?.trim() || null, expiresAt: input.expiresAt ?? null }).where(eq(inventoryLots.id, input.lotId));
      await processamento_registrarAuditoria(db, ctx.user.id, input.organizationId, input.unitId, "update", "inventory_lot", input.lotId, { quantity: input.quantity, averageCost: input.averageCost });
      return { success: true } as const;
    }),
    deleteInventoryLot: protectedProcedure.input(z.object({ organizationId: z.number().int().positive(), unitId: z.number().int().positive(), lotId: z.number().int().positive() })).mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await processamento_verificarAcesso(db, ctx.user.id, input.organizationId, input.unitId, ["gestor"]);
      const lot = await db.select().from(inventoryLots).where(and(eq(inventoryLots.id, input.lotId), eq(inventoryLots.unitId, input.unitId))).limit(1);
      if (!lot[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Lote não encontrado" });
      if (Number(lot[0].quantity) > 0) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Somente lotes sem saldo podem ser removidos" });
      await db.delete(inventoryLots).where(and(eq(inventoryLots.id, input.lotId), eq(inventoryLots.unitId, input.unitId)));
      await processamento_registrarAuditoria(db, ctx.user.id, input.organizationId, input.unitId, "delete", "inventory_lot", input.lotId);
      return { success: true } as const;
    }),
    createProduct: protectedProcedure.input(z.object({ organizationId: z.number().int().positive(), name: z.string().min(2).max(180), sku: z.string().min(1).max(64), category: z.string().max(100).optional(), salePrice: money, averageCost: money, minimumStock: z.number().finite().nonnegative(), volumePoints: z.number().finite().nonnegative().nullable().optional() })).mutation(async ({ input, ctx }) => {
      const db = await getDb();
      await processamento_verificarAcesso(db, ctx.user.id, input.organizationId, null, ["gestor"]);
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const result = await db.insert(products).values({ ...input, category: input.category ?? null, volumePoints: input.volumePoints?.toString() ?? null, salePrice: input.salePrice.toString(), averageCost: input.averageCost.toString(), minimumStock: input.minimumStock.toString() });
      return { id: result[0].insertId };
    }),
    updateProduct: protectedProcedure.input(z.object({ organizationId: z.number().int().positive(), productId: z.number().int().positive(), name: z.string().min(2).max(180), sku: z.string().min(1).max(64), salePrice: money, averageCost: money, minimumStock: z.number().finite().nonnegative() })).mutation(async ({ input, ctx }) => {
      const db = await getDb();
      await processamento_verificarAcesso(db, ctx.user.id, input.organizationId, null, ["gestor"]);
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const existing = await db.select().from(products).where(and(eq(products.id, input.productId), eq(products.organizationId, input.organizationId))).limit(1);
      if (!existing[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Produto não encontrado" });
      await db.update(products).set({ name: input.name, sku: input.sku, salePrice: input.salePrice.toString(), averageCost: input.averageCost.toString(), minimumStock: input.minimumStock.toString() }).where(eq(products.id, input.productId));
      await processamento_registrarAuditoria(db, ctx.user.id, input.organizationId, null, "update", "product", input.productId, { salePrice: input.salePrice, averageCost: input.averageCost, minimumStock: input.minimumStock });
      return { success: true } as const;
    }),
    createClient: protectedProcedure.input(z.object({ organizationId: z.number().int().positive(), unitId: z.number().int().positive().optional(), name: z.string().min(2).max(160), phone: z.string().max(32).optional(), email: z.string().email().optional(), category: z.enum(["cliente_externo", "membro_consumo", "afiliado", "lead"]), consentMarketing: z.boolean().default(false) })).mutation(async ({ input, ctx }) => {
      const db = await getDb();
      await processamento_verificarAcesso(db, ctx.user.id, input.organizationId, input.unitId ?? null, ["gestor", "atendente", "distribuidor", "consultor"]);
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const result = await db.insert(clients).values({ ...input, unitId: input.unitId ?? null, phone: input.phone ?? null, email: input.email ?? null, consentMarketing: input.consentMarketing ? "yes" : "no" });
      await processamento_registrarAuditoria(db, ctx.user.id, input.organizationId, input.unitId ?? null, "create", "client", Number(result[0].insertId), { category: input.category });
      return { id: result[0].insertId };
    }),
    createExpense: protectedProcedure.input(z.object({ organizationId: z.number().int().positive(), unitId: z.number().int().positive(), category: z.string().min(2).max(80), description: z.string().min(2).max(180), amount: money, dueAt: z.coerce.date().optional() })).mutation(async ({ input, ctx }) => {
      const db = await getDb();
      await processamento_verificarAcesso(db, ctx.user.id, input.organizationId, input.unitId, ["gestor"]);
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const result = await db.insert(expenses).values({ ...input, amount: input.amount.toString(), dueAt: input.dueAt ?? null });
      await processamento_registrarAuditoria(db, ctx.user.id, input.organizationId, input.unitId, "create", "expense", Number(result[0].insertId), { amount: input.amount, category: input.category });
      return { id: result[0].insertId };
    }),
    createSale: protectedProcedure.input(z.object({ organizationId: z.number().int().positive(), unitId: z.number().int().positive(), clientId: z.number().int().positive().optional(), sellerId: z.number().int().positive(), discount: money.default(0), paymentMethod: z.enum(["pix", "card", "cash", "other"]), items: z.array(z.object({ productId: z.number().int().positive(), quantity: z.number().positive(), unitPrice: money })).min(1) })).mutation(async ({ input, ctx }) => {
      const db = await getDb();
      await processamento_verificarAcesso(db, ctx.user.id, input.organizationId, input.unitId, ["gestor", "atendente", "distribuidor"]);
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      return db.transaction(async tx => {
        let subtotal = 0;
        const costRows: { productId: number; quantity: number; unitPrice: number; unitCost: number }[] = [];
        for (const item of input.items) {
          const product = await tx.select().from(products).where(eq(products.id, item.productId)).limit(1);
          const lot = await tx.select().from(inventoryLots).where(and(eq(inventoryLots.unitId, input.unitId), eq(inventoryLots.productId, item.productId), gt(inventoryLots.quantity, "0"))).orderBy(asc(inventoryLots.expiresAt)).limit(1);
          if (!product[0] || !lot[0]) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Produto sem estoque disponível" });
          subtotal += item.quantity * item.unitPrice;
          costRows.push({ productId: item.productId, quantity: item.quantity, unitPrice: item.unitPrice, unitCost: Number(lot[0].averageCost) });
        }
        const total = Math.max(0, subtotal - input.discount);
        const previousClient = input.clientId ? (await tx.select({ lastPurchaseAt: clients.lastPurchaseAt, purchaseCount: clients.purchaseCount, averagePurchaseIntervalDays: clients.averagePurchaseIntervalDays }).from(clients).where(and(eq(clients.id, input.clientId), eq(clients.organizationId, input.organizationId))).limit(1))[0] : undefined;
        const sale = await tx.insert(sales).values({ organizationId: input.organizationId, unitId: input.unitId, clientId: input.clientId ?? null, sellerId: input.sellerId, subtotal: subtotal.toString(), discount: input.discount.toString(), total: total.toString(), paymentMethod: input.paymentMethod, status: "paid" });
        const saleId = Number(sale[0].insertId);
        if (input.clientId && previousClient) {
          const now = new Date();
          const oldCount = previousClient.purchaseCount ?? 0;
          const interval = previousClient.lastPurchaseAt ? (now.getTime() - previousClient.lastPurchaseAt.getTime()) / 86400000 : null;
          const average = interval !== null && oldCount > 0 ? ((Number(previousClient.averagePurchaseIntervalDays ?? 0) * Math.max(0, oldCount - 1)) + interval) / oldCount : previousClient.averagePurchaseIntervalDays;
          await tx.update(clients).set({ lastPurchaseAt: now, purchaseCount: oldCount + 1, averagePurchaseIntervalDays: average === null ? null : Number(average).toFixed(2), status: "active" }).where(and(eq(clients.id, input.clientId), eq(clients.organizationId, input.organizationId)));
        }
        for (const item of costRows) {
          const lots = await tx.select().from(inventoryLots).where(and(eq(inventoryLots.unitId, input.unitId), eq(inventoryLots.productId, item.productId), gt(inventoryLots.quantity, "0"))).orderBy(asc(inventoryLots.expiresAt));
          let allocations;
          try {
            allocations = processamento_alocarLotes(lots.map(lot => ({ id: lot.id, quantity: Number(lot.quantity) })), item.quantity);
          } catch {
            throw new TRPCError({ code: "PRECONDITION_FAILED", message: `Estoque insuficiente para o produto ${item.productId}` });
          }
          await tx.insert(saleItems).values({ saleId, productId: item.productId, quantity: item.quantity.toString(), unitPrice: item.unitPrice.toString(), unitCost: item.unitCost.toString() });
          for (const allocation of allocations) {
            await tx.update(inventoryLots).set({ quantity: sql`${inventoryLots.quantity} - ${allocation.quantity}` }).where(and(eq(inventoryLots.id, allocation.id), gte(inventoryLots.quantity, allocation.quantity.toString())));
          }
        }
        await processamento_registrarAuditoria(db, ctx.user.id, input.organizationId, input.unitId, "create", "sale", saleId, { total, itemCount: input.items.length });
        return { id: saleId, total };
      });
    }),
    createPurchaseDocument: protectedProcedure.input(z.object({ organizationId: z.number().int().positive(), unitId: z.number().int().positive(), supplierId: z.number().int().positive().optional(), documentNumber: z.string().max(80).optional(), fileName: z.string().max(180), contentType: z.string().max(120), fileBase64: z.string().min(20) })).mutation(async ({ input, ctx }) => {
      const db = await getDb();
      await processamento_verificarAcesso(db, ctx.user.id, input.organizationId, input.unitId, ["gestor", "atendente"]);
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      if (input.supplierId) {
        const supplier = await db.select({ id: suppliers.id }).from(suppliers).where(and(eq(suppliers.id, input.supplierId), eq(suppliers.organizationId, input.organizationId))).limit(1);
        if (!supplier[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Fornecedor não encontrado nesta organização" });
      }
      const raw = input.fileBase64.replace(/^data:[^;]+;base64,/, "");
      const key = `organizations/${input.organizationId}/units/${input.unitId}/purchase-documents/${Date.now()}-${input.fileName.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
      const stored = await storagePut(key, Buffer.from(raw, "base64"), input.contentType);
      const result = await db.insert(purchaseDocuments).values({ organizationId: input.organizationId, unitId: input.unitId, supplierId: input.supplierId ?? null, documentNumber: input.documentNumber ?? null, sourceKey: stored.key, status: "review" });
      return { id: result[0].insertId, status: "review" as const, sourceUrl: stored.url };
    }),
    createPurchaseItem: protectedProcedure.input(z.object({ organizationId: z.number().int().positive(), unitId: z.number().int().positive(), purchaseDocumentId: z.number().int().positive(), description: z.string().min(2).max(180), quantityExtracted: z.number().positive(), unitCostExtracted: money })).mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const document = await db.select().from(purchaseDocuments).where(and(eq(purchaseDocuments.id, input.purchaseDocumentId), eq(purchaseDocuments.organizationId, input.organizationId), eq(purchaseDocuments.unitId, input.unitId))).limit(1);
      if (!document[0] || document[0].status !== "review") throw new TRPCError({ code: "PRECONDITION_FAILED", message: "A nota precisa estar em revisão" });
      await processamento_verificarAcesso(db, ctx.user.id, input.organizationId, input.unitId, ["gestor", "atendente"]);
      const result = await db.insert(purchaseItems).values({ purchaseDocumentId: input.purchaseDocumentId, description: input.description, quantityExtracted: input.quantityExtracted.toString(), unitCostExtracted: input.unitCostExtracted.toString(), reviewed: "no" });
      return { id: result[0].insertId };
    }),
    reviewPurchaseItem: protectedProcedure.input(z.object({ purchaseItemId: z.number().int().positive(), quantityConfirmed: z.number().positive(), unitCostConfirmed: money, productId: z.number().int().positive().optional() })).mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const rows = await db.select({ item: purchaseItems, document: purchaseDocuments }).from(purchaseItems).innerJoin(purchaseDocuments, eq(purchaseItems.purchaseDocumentId, purchaseDocuments.id)).where(eq(purchaseItems.id, input.purchaseItemId)).limit(1);
      if (!rows[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Item de compra não encontrado" });
      await processamento_verificarAcesso(db, ctx.user.id, rows[0].document.organizationId, rows[0].document.unitId, ["gestor", "atendente"]);
      await db.update(purchaseItems).set({ quantityConfirmed: input.quantityConfirmed.toString(), unitCostConfirmed: input.unitCostConfirmed.toString(), productId: input.productId ?? null, reviewed: "yes" }).where(eq(purchaseItems.id, input.purchaseItemId));
      return { success: true } as const;
    }),
    auditLogs: protectedProcedure.input(unitInput.extend({ action: z.string().optional(), entity: z.string().optional(), from: z.coerce.date().optional(), to: z.coerce.date().optional(), limit: z.number().int().min(1).max(100).default(50) })).query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return [];
      await processamento_verificarAcesso(db, ctx.user.id, input.organizationId, input.unitId);
      return db.select().from(auditLogs).where(and(eq(auditLogs.organizationId, input.organizationId), eq(auditLogs.unitId, input.unitId), input.action ? eq(auditLogs.action, input.action) : sql`1=1`, input.entity ? eq(auditLogs.entity, input.entity) : sql`1=1`, input.from ? gte(auditLogs.createdAt, input.from) : sql`1=1`, input.to ? lte(auditLogs.createdAt, input.to) : sql`1=1`)).orderBy(desc(auditLogs.createdAt)).limit(input.limit);
    }),
    exportReport: protectedProcedure.input(unitInput.extend({ report: z.enum(["sales", "clients", "expenses", "inventory", "purchases", "team"]), from: z.coerce.date().optional(), to: z.coerce.date().optional() })).query(async ({ input, ctx }) => {
      const db = await getDb();
      await processamento_verificarAcesso(db, ctx.user.id, input.organizationId, input.unitId);
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      if (input.report === "sales") {
        const rows = await db.select({ id: sales.id, clientId: sales.clientId, total: sales.total, paymentMethod: sales.paymentMethod, status: sales.status, createdAt: sales.createdAt }).from(sales).where(and(eq(sales.organizationId, input.organizationId), eq(sales.unitId, input.unitId), input.from ? gte(sales.createdAt, input.from) : sql`1=1`, input.to ? lte(sales.createdAt, input.to) : sql`1=1`)).orderBy(desc(sales.createdAt));
        return { filename: `vendas-${input.unitId}.csv`, csv: ["id,clientId,total,paymentMethod,status,createdAt", ...rows.map(row => [row.id, row.clientId ?? "", row.total, row.paymentMethod, row.status, processamento_csv(row.createdAt?.toISOString() ?? "")].join(","))].join("\\n") };
      }
      if (input.report === "clients") {
        const rows = await db.select({ id: clients.id, name: clients.name, category: clients.category, status: clients.status, purchaseCount: clients.purchaseCount, averagePurchaseIntervalDays: clients.averagePurchaseIntervalDays, lastPurchaseAt: clients.lastPurchaseAt }).from(clients).where(and(eq(clients.organizationId, input.organizationId), sql`(${clients.unitId} = ${input.unitId} OR ${clients.unitId} IS NULL)`, input.from ? gte(clients.createdAt, input.from) : sql`1=1`, input.to ? lte(clients.createdAt, input.to) : sql`1=1`)).orderBy(desc(clients.createdAt));
        return { filename: `clientes-${input.unitId}.csv`, csv: ["id,name,category,status,purchaseCount,averagePurchaseIntervalDays,lastPurchaseAt", ...rows.map(row => [row.id, processamento_csv(row.name), row.category, row.status, row.purchaseCount, row.averagePurchaseIntervalDays ?? "", processamento_csv(row.lastPurchaseAt?.toISOString() ?? "")].join(","))].join("\\n") };
      }
      if (input.report === "expenses") {
        const rows = await db.select().from(expenses).where(and(eq(expenses.organizationId, input.organizationId), eq(expenses.unitId, input.unitId), input.from ? gte(expenses.createdAt, input.from) : sql`1=1`, input.to ? lte(expenses.createdAt, input.to) : sql`1=1`)).orderBy(desc(expenses.createdAt));
        return { filename: `caixa-${input.unitId}.csv`, csv: ["id,category,description,amount,dueAt,paidAt,status,createdAt", ...rows.map(row => [row.id, processamento_csv(row.category), processamento_csv(row.description), row.amount, processamento_csv(row.dueAt?.toISOString() ?? ""), processamento_csv(row.paidAt?.toISOString() ?? ""), row.status, processamento_csv(row.createdAt.toISOString())].join(","))].join("\\n") };
      }
      if (input.report === "inventory") {
        const rows = await db.select({ lot: inventoryLots, productName: products.name, sku: products.sku }).from(inventoryLots).innerJoin(products, eq(inventoryLots.productId, products.id)).where(and(eq(inventoryLots.unitId, input.unitId), eq(products.organizationId, input.organizationId), input.from ? gte(inventoryLots.createdAt, input.from) : sql`1=1`, input.to ? lte(inventoryLots.createdAt, input.to) : sql`1=1`)).orderBy(asc(products.name));
        return { filename: `estoque-${input.unitId}.csv`, csv: ["lotId,product,sku,quantity,averageCost,lotCode,expiresAt", ...rows.map(row => [row.lot.id, processamento_csv(row.productName), processamento_csv(row.sku), row.lot.quantity, row.lot.averageCost, processamento_csv(row.lot.lotCode ?? ""), processamento_csv(row.lot.expiresAt?.toISOString() ?? "")].join(","))].join("\\n") };
      }
      if (input.report === "purchases") {
        const rows = await db.select({ id: purchaseDocuments.id, documentNumber: purchaseDocuments.documentNumber, supplierName: suppliers.name, status: purchaseDocuments.status, total: purchaseDocuments.total, createdAt: purchaseDocuments.createdAt }).from(purchaseDocuments).leftJoin(suppliers, eq(purchaseDocuments.supplierId, suppliers.id)).where(and(eq(purchaseDocuments.organizationId, input.organizationId), eq(purchaseDocuments.unitId, input.unitId), input.from ? gte(purchaseDocuments.createdAt, input.from) : sql`1=1`, input.to ? lte(purchaseDocuments.createdAt, input.to) : sql`1=1`)).orderBy(desc(purchaseDocuments.createdAt));
        return { filename: `compras-${input.unitId}.csv`, csv: ["id,documentNumber,supplier,status,total,createdAt", ...rows.map(row => [row.id, processamento_csv(row.documentNumber ?? ""), processamento_csv(row.supplierName ?? ""), row.status, row.total, processamento_csv(row.createdAt.toISOString())].join(","))].join("\\n") };
      }
      const { users } = await import("../drizzle/schema");
      const rows = await db.select({ userId: memberships.userId, name: users.name, email: users.email, role: memberships.role, status: memberships.status }).from(memberships).innerJoin(users, eq(memberships.userId, users.id)).where(and(eq(memberships.organizationId, input.organizationId), sql`(${memberships.unitId} = ${input.unitId} OR ${memberships.unitId} IS NULL)`)).orderBy(asc(users.name));
      return { filename: `equipe-${input.unitId}.csv`, csv: ["userId,name,email,role,status", ...rows.map(row => [row.userId, processamento_csv(row.name ?? ""), processamento_csv(row.email ?? ""), row.role, row.status].join(","))].join("\\n") };
    }),
    approvePurchase: protectedProcedure.input(z.object({ purchaseId: z.number().int().positive() })).mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Banco de dados indisponível");
      const pending = await db.select().from(purchaseDocuments).where(eq(purchaseDocuments.id, input.purchaseId)).limit(1);
      if (!pending[0] || pending[0].status !== "review") throw new Error("A compra precisa estar em conferência antes da aprovação");
      await processamento_verificarAcesso(db, ctx.user.id, pending[0].organizationId, pending[0].unitId, ["gestor"]);
      const items = await db.select().from(purchaseItems).where(eq(purchaseItems.purchaseDocumentId, input.purchaseId));
      if (!processamento_compraPodeAprovar(items)) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Todos os itens precisam de produto, quantidade e custo confirmados" });
      await db.transaction(async tx => {
        for (const item of items) {
          const lot = await tx.insert(inventoryLots).values({ unitId: pending[0].unitId, productId: item.productId!, quantity: item.quantityConfirmed!, averageCost: item.unitCostConfirmed!, lotCode: pending[0].documentNumber ?? `NF-${input.purchaseId}`, expiresAt: null });
          await tx.insert(auditLogs).values({ organizationId: pending[0].organizationId, unitId: pending[0].unitId, userId: ctx.user.id, action: "receive", entity: "inventory_lot", entityId: Number(lot[0].insertId), metadata: JSON.stringify({ purchaseId: input.purchaseId, purchaseItemId: item.id, quantity: item.quantityConfirmed, averageCost: item.unitCostConfirmed }) });
        }
        await tx.update(purchaseDocuments).set({ status: "approved", reviewedBy: ctx.user.id, reviewedAt: new Date() }).where(eq(purchaseDocuments.id, input.purchaseId));
        await tx.insert(auditLogs).values({ organizationId: pending[0].organizationId, unitId: pending[0].unitId, userId: ctx.user.id, action: "approve", entity: "purchase_document", entityId: input.purchaseId, metadata: JSON.stringify({ reviewedItems: items.length, inventoryLotsCreated: items.length }) });
      });
      return { success: true } as const;
    }),
  }),
});

export type AppRouter = typeof appRouter;
