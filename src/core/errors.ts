/** A mensagem de um erro pronta para a tela, sem o "Error:" que o JS põe na frente. */
export function errorMessage(e: unknown): string {
  if (e instanceof Error) return e.message.replace(/^Error:\s*/, '');
  return String(e);
}
