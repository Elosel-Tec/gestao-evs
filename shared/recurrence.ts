export type ClientRiskStatus = "active" | "at_risk" | "inactive";

export function calcularStatusRisco(daysSinceLastPurchase: number | null, currentStatus: ClientRiskStatus): ClientRiskStatus {
  if (daysSinceLastPurchase === null) return currentStatus;
  if (daysSinceLastPurchase >= 90) return "inactive";
  if (daysSinceLastPurchase >= 45) return "at_risk";
  return "active";
}

export function calcularIntervaloMedio(dates: Date[]): number | null {
  if (dates.length < 2) return null;
  const intervals = dates.slice(1).map((date, index) => (date.getTime() - dates[index]!.getTime()) / 86400000);
  return intervals.reduce((sum, interval) => sum + interval, 0) / intervals.length;
}
