/**
 * Tag da peça (`BRAC-TORCI-004`): o número de série sem o trecho do lote.
 * Espelho de `tagOf` no servidor: o formato antigo (categoria com 2 letras)
 * repetia a numeração a cada lote, então segue mostrado inteiro.
 */
export function tagOf(serial: string): string {
  const match =
    /^[0-9]{4}[A-Z]{1,2}-([A-Z0-9]{3,4}-[A-Z0-9]{2,5}-[0-9]{3,})$/.exec(serial)
  return match?.[1] ?? serial
}
