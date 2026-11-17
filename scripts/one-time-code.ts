/**
 * Shows a one-time code on the operator's terminal only (stdout, never a log
 * file). It must be passed to the person through the verified channel and
 * not stored in tickets, chats with third parties, reports or commits.
 */
export function printOneTimeCode(purpose: string, code: { token: string; expiresAt: Date }): void {
  const expires = code.expiresAt.toLocaleString("pt-BR", { timeZone: "America/Fortaleza" });
  console.log(`\nCódigo de uso único para ${purpose} (válido até ${expires}, horário de Fortaleza):`);
  console.log(code.token);
  console.log("Usar em https://<endereço da barbearia>/definir-senha. Não salve nem registre este código.\n");
}
