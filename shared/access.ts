export type EvsRole = "gestor" | "atendente" | "distribuidor" | "consultor";

export function processamento_papelPermitido(role: EvsRole, allowedRoles?: EvsRole[]) {
  return !allowedRoles || allowedRoles.includes(role);
}
