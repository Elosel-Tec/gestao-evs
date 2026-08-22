import { describe, expect, it } from "vitest";
import { processamento_papelPermitido } from "../shared/access";

describe("autorização por papel", () => {
  it("permite gestor em operações administrativas", () => {
    expect(processamento_papelPermitido("gestor", ["gestor"])).toBe(true);
  });

  it("bloqueia consultor em operações administrativas", () => {
    expect(processamento_papelPermitido("consultor", ["gestor"])).toBe(false);
  });

  it("permite qualquer papel quando não há restrição", () => {
    expect(processamento_papelPermitido("atendente")).toBe(true);
  });
});
