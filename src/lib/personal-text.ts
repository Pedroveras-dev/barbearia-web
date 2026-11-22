/**
 * Mitigation against personal data in free text that is kept forever
 * (consent reference, revocation reason) or published (alt text) — A06:
 * refuses an e-mail sign and runs of 8+ digits (phone, CPF). Not a
 * guarantee; the forms also ask not to type the client's data.
 */
export function looksPersonal(text: string): boolean {
  return text.includes("@") || /\d{8,}/.test(text);
}

export const PERSONAL_TEXT_MESSAGE = "Não escreva telefone, e-mail nem documento do cliente (sequências longas de números e @ são recusadas).";
