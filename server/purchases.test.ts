import { describe, expect, it } from "vitest";
import { processamento_compraPodeAprovar } from "../shared/purchases";

describe("aprovação humana de compras", () => {
  const reviewed = { reviewed: "yes" as const, productId: 4, quantityConfirmed: "2", unitCostConfirmed: "35.90" };

  it("aceita apenas uma lista com itens completamente conferidos", () => {
    expect(processamento_compraPodeAprovar([reviewed])).toBe(true);
  });

  it("rejeita lista vazia, item sem revisão ou sem produto/custo", () => {
    expect(processamento_compraPodeAprovar([])).toBe(false);
    expect(processamento_compraPodeAprovar([{ ...reviewed, reviewed: "no" }])).toBe(false);
    expect(processamento_compraPodeAprovar([{ ...reviewed, productId: null }])).toBe(false);
    expect(processamento_compraPodeAprovar([{ ...reviewed, quantityConfirmed: null }])).toBe(false);
  });
});
