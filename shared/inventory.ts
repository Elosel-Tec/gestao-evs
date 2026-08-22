export type InventoryLotBalance = { id: number; quantity: number };

export function processamento_alocarLotes(lots: InventoryLotBalance[], requested: number) {
  if (requested <= 0) throw new Error("A quantidade deve ser positiva");
  const available = lots.reduce((sum, lot) => sum + lot.quantity, 0);
  if (available < requested) throw new Error("Estoque insuficiente");
  let remaining = requested;
  return lots.flatMap(lot => {
    if (remaining <= 0) return [];
    const quantity = Math.min(lot.quantity, remaining);
    remaining -= quantity;
    return quantity > 0 ? [{ id: lot.id, quantity }] : [];
  });
}
