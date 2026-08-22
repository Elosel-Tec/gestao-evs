export function processamento_margemContribuicao(receitaLiquida: number, custosVariaveis: number) {
  return Math.max(0, receitaLiquida - custosVariaveis);
}

export function processamento_receitaEquilibrio(custosFixos: number, margemContribuicao: number) {
  if (custosFixos <= 0) return 0;
  if (margemContribuicao <= 0) return null;
  return custosFixos / margemContribuicao;
}

export function processamento_pontoEquilibrioVisitas(custosFixos: number, margemPorVisita: number) {
  if (custosFixos <= 0) return 0;
  if (margemPorVisita <= 0) return Number.POSITIVE_INFINITY;
  return Math.ceil(custosFixos / margemPorVisita);
}

export function processamento_pontosNaoSaoRenda(volumePoints: number | null | undefined) {
  return { volumePoints: volumePoints ?? 0, income: null as number | null, notice: "Pontos de volume são indicadores de qualificação e não são convertidos automaticamente em renda." };
}
