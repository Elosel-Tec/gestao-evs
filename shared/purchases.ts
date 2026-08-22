export type PurchaseReviewItem = { reviewed: "yes" | "no"; productId: number | null; quantityConfirmed: string | null; unitCostConfirmed: string | null };

export function processamento_compraPodeAprovar(items: PurchaseReviewItem[]): boolean {
  return items.length > 0 && items.every(item => item.reviewed === "yes" && Boolean(item.productId) && Boolean(item.quantityConfirmed) && Boolean(item.unitCostConfirmed));
}
