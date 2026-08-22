import { describe, expect, it } from "vitest";
import { processamento_verificarAcesso } from "./routers";

function processamento_dbFalso(rows: Array<{ role: "gestor" | "atendente" | "distribuidor" | "consultor"; unitId: number | null }>) {
  return { select: () => ({ from: () => ({ where: async () => rows }) }) } as never;
}

describe("gates de procedures protegidos", () => {
  it("nega acesso quando não existe membership ativa na unidade", async () => {
    await expect(processamento_verificarAcesso(processamento_dbFalso([]), 9, 1, 1)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("nega aprovação administrativa para papel não gestor", async () => {
    await expect(processamento_verificarAcesso(processamento_dbFalso([{ role: "atendente", unitId: 1 }]), 9, 1, 1, ["gestor"])).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
