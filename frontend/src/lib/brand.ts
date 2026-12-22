/**
 * O que muda com a marca e o tema do CSS não alcança: símbolo e cores de PDF
 * e planilha. O rebrand da Preciosas troca o nome abaixo, e o resto vem junto.
 */
export const BRAND_NAME: string = 'Preciosas Semijoias'

export function brandOf(name: string) {
  return name === 'Preciosas Semijoias'
    ? {
        accent: '#3c7170',
        onAccentSoft: '#e6f4f3',
        // Arquivo que o rebrand adiciona.
        logo: '/favicon-preciosas.png'
      }
    : { accent: '#8a0a96', onAccentSoft: '#f3d9f6', logo: null }
}

export const BRAND = brandOf(BRAND_NAME)
