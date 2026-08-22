import { beforeEach, describe, expect, it, vi } from "vitest";
import { purchaseDocuments, purchaseItems, suppliers } from "../drizzle/schema";

vi.mock("./db", () => ({ getDb: vi.fn() }));
vi.mock("./storage", () => ({ storagePut: vi.fn(async () => ({ key: "purchase-documents/test.xml", url: "https://storage.test/purchase-documents/test.xml" })) }));

import { getDb } from "./db";
import { appRouter } from "./routers";

const processamento_usuario = { id: 9, openId: "test-user", name: "Usuário de teste", email: "teste@example.com", loginMethod: "test", role: "user" as const, createdAt: new Date(), updatedAt: new Date(), lastSignedIn: new Date() };
const processamento_ctx = { user: processamento_usuario, req: {}, res: {} } as never;

function processamento_dbComMembership(role: "gestor" | "atendente" | "distribuidor" | "consultor" | null) {
  return {
    select: () => ({
      from: (table: unknown) => table === purchaseDocuments ? { where: () => ({ limit: async () => [{ id: 11, organizationId: 1, unitId: 1, status: "review" }] }) } : table === purchaseItems ? { where: async () => [{ id: 21, reviewed: "no", productId: null, quantityConfirmed: null, unitCostConfirmed: null }], innerJoin: () => ({ where: () => ({ limit: async () => [{ item: { id: 21, reviewed: "no", productId: null, quantityConfirmed: null, unitCostConfirmed: null }, document: { organizationId: 1, unitId: 1, status: "review" } }] }) }) } : table === suppliers ? { where: () => ({ limit: async () => [{ id: 5, organizationId: 1 }] }) } : { where: async () => role ? [{ role, unitId: 1 }] : [] },
    }),
    insert: () => ({ values: async () => [{ insertId: 77 }] }),
  } as never;
}

describe("procedures operacionais protegidos", () => {
  beforeEach(() => vi.clearAllMocks());

  it("bloqueia createSale para membership inexistente", async () => {
    vi.mocked(getDb).mockResolvedValue(processamento_dbComMembership(null));
    const caller = appRouter.createCaller(processamento_ctx);
    await expect(caller.workspace.createSale({ organizationId: 1, unitId: 1, sellerId: 9, paymentMethod: "pix", items: [{ productId: 2, quantity: 1, unitPrice: 25 }] })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("bloqueia envio de compra para papel consultor", async () => {
    vi.mocked(getDb).mockResolvedValue(processamento_dbComMembership("consultor"));
    const caller = appRouter.createCaller(processamento_ctx);
    await expect(caller.workspace.createPurchaseDocument({ organizationId: 1, unitId: 1, fileName: "nota.xml", contentType: "application/xml", fileBase64: "a".repeat(24) })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("bloqueia revisão de item quando a compra não pertence a membership autorizada", async () => {
    vi.mocked(getDb).mockResolvedValue(processamento_dbComMembership(null));
    const caller = appRouter.createCaller(processamento_ctx);
    await expect(caller.workspace.reviewPurchaseItem({ purchaseItemId: 21, quantityConfirmed: 1, unitCostConfirmed: 10 })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("bloqueia approvePurchase quando existe item não conferido", async () => {
    vi.mocked(getDb).mockResolvedValue(processamento_dbComMembership("gestor"));
    const caller = appRouter.createCaller(processamento_ctx);
    await expect(caller.workspace.approvePurchase({ purchaseId: 11 })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });

  it("bloqueia cadastro de fornecedor para papel sem gestão", async () => {
    vi.mocked(getDb).mockResolvedValue(processamento_dbComMembership("atendente"));
    const caller = appRouter.createCaller(processamento_ctx);
    await expect(caller.workspace.createSupplier({ organizationId: 1, unitId: 1, name: "Fornecedor teste" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("bloqueia edição de fornecedor para membership inexistente", async () => {
    vi.mocked(getDb).mockResolvedValue(processamento_dbComMembership(null));
    const caller = appRouter.createCaller(processamento_ctx);
    await expect(caller.workspace.updateSupplier({ organizationId: 1, unitId: 1, supplierId: 4, name: "Fornecedor atualizado" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("persiste fornecedor associado no upload da compra", async () => {
    vi.mocked(getDb).mockResolvedValue(processamento_dbComMembership("gestor"));
    const caller = appRouter.createCaller(processamento_ctx);
    const result = await caller.workspace.createPurchaseDocument({ organizationId: 1, unitId: 1, supplierId: 5, fileName: "nota.xml", contentType: "application/xml", fileBase64: "a".repeat(24) });
    expect(result).toMatchObject({ id: 77, status: "review" });
  });

  it("bloqueia entrada de lote sem membership autorizada", async () => {
    vi.mocked(getDb).mockResolvedValue(processamento_dbComMembership(null));
    const caller = appRouter.createCaller(processamento_ctx);
    await expect(caller.workspace.receiveInventoryLot({ organizationId: 1, unitId: 1, productId: 2, quantity: 3, averageCost: 10 })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("bloqueia registro de perda para papel insuficiente", async () => {
    vi.mocked(getDb).mockResolvedValue(processamento_dbComMembership("consultor"));
    const caller = appRouter.createCaller(processamento_ctx);
    await expect(caller.workspace.recordInventoryLoss({ organizationId: 1, unitId: 1, lotId: 3, quantity: 1, reason: "Avaria" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("bloqueia atualização de produto para atendente", async () => {
    vi.mocked(getDb).mockResolvedValue(processamento_dbComMembership("atendente"));
    const caller = appRouter.createCaller(processamento_ctx);
    await expect(caller.workspace.updateProduct({ organizationId: 1, productId: 2, name: "Produto atualizado", sku: "SKU-2", salePrice: 20, averageCost: 10, minimumStock: 2 })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
