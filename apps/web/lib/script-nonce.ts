export function attachDocumentNonce(script: HTMLScriptElement) {
  const nonce = document.querySelector<HTMLScriptElement>("script[nonce]")?.nonce;
  if (nonce) script.nonce = nonce;
}
