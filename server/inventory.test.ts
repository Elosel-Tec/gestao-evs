import { describe, expect, it } from "vitest";
import { processamento_alocarLotes } from "../shared/inventory";

describe("alocação de estoque por lotes", () => {
  it("distribui a venda em múltiplos lotes", () => {
    expect(processamento_alocarLotes([{ id: 1, quantity: 2 }, { id: 2, quantity: 5 }], 6)).toEqual([{ id: 1, quantity: 2 }, { id: 2, quantity: 4 }]);
  });

  it("rejeita venda acima do saldo disponível", () => {
    expect(() => processamento_alocarLotes([{ id: 1, quantity: 2 }], 3)).toThrow("Estoque insuficiente");
  });

  it("rejeita ausência de lotes", () => {
    expect(() => processamento_alocarLotes([], 1)).toThrow("Estoque insuficiente");
  });
});
