import { describe, expect, it } from "vitest";
import { calcularIntervaloMedio, calcularStatusRisco } from "../shared/recurrence";

describe("recorrência de clientes", () => {
  it("classifica risco por dias desde a última compra", () => {
    expect(calcularStatusRisco(10, "inactive")).toBe("active");
    expect(calcularStatusRisco(45, "active")).toBe("at_risk");
    expect(calcularStatusRisco(90, "at_risk")).toBe("inactive");
    expect(calcularStatusRisco(null, "at_risk")).toBe("at_risk");
  });

  it("calcula o intervalo médio entre compras", () => {
    const base = new Date("2026-01-01T12:00:00Z");
    const second = new Date("2026-01-11T12:00:00Z");
    const third = new Date("2026-01-31T12:00:00Z");
    expect(calcularIntervaloMedio([base])).toBeNull();
    expect(calcularIntervaloMedio([base, second, third])).toBe(15);
  });
});
