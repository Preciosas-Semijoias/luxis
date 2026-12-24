/**
 * Falha parcial de um lote de fotos: a mensagem nomeia o que não subiu e `urls`
 * traz o que subiu (cada foto inteira, com as três variantes).
 */
export class BatchUploadError extends Error {
  constructor(
    message: string,
    readonly urls: string[]
  ) {
    super(message)
    this.name = 'BatchUploadError'
  }
}
