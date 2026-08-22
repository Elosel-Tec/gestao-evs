import { describe, expect, it } from "vitest";
import {
  processamento_margemContribuicao,
  processamento_pontoEquilibrioVisitas,
  processamento_receitaEquilibrio,
  processamento_pontosNaoSaoRenda,
} from "../shared/metrics";

describe("regras financeiras do EVS", () => {
  it("calcula margem de contribuição", () => {
    expect(processamento_margemContribuicao(30, 18)).toBe(12);
  });

  it("arredonda o break-even para cima", () => {
    expect(processamento_pontoEquilibrioVisitas(10000, 11.8)).toBe(848);
  });

  it("calcula a receita de equilíbrio pela margem", () => {
    expect(processamento_receitaEquilibrio(1000, 0.25)).toBe(4000);
    expect(processamento_receitaEquilibrio(1000, 0)).toBeNull();
  });

  it("não converte pontos de volume em renda", () => {
    expect(processamento_pontosNaoSaoRenda(1200)).toMatchObject({ volumePoints: 1200, income: null });
  });
});
