import type { LatLng } from './geo'

/**
 * Centros por prefixo de CEP (2 dígitos), cobrindo as faixas 01–99. Valores
 * já grosseiros (2 casas). Faixa 00 não existe nos Correios: sem centro.
 */
const CENTROS_2: Record<string, LatLng> = {
  // SP capital e Grande SP
  '01': { lat: -23.55, lng: -46.63 },
  '02': { lat: -23.55, lng: -46.63 },
  '03': { lat: -23.55, lng: -46.63 },
  '04': { lat: -23.55, lng: -46.63 },
  '05': { lat: -23.55, lng: -46.63 },
  '06': { lat: -23.53, lng: -46.79 }, // Osasco
  '07': { lat: -23.46, lng: -46.53 }, // Guarulhos
  '08': { lat: -23.54, lng: -46.45 }, // zona leste
  '09': { lat: -23.66, lng: -46.53 }, // Santo André
  // SP interior
  '10': { lat: -23.19, lng: -46.88 }, // Jundiaí
  '11': { lat: -23.96, lng: -46.33 }, // Santos
  '12': { lat: -23.22, lng: -45.9 }, // São José dos Campos
  '13': { lat: -22.91, lng: -47.06 }, // Campinas
  '14': { lat: -21.18, lng: -47.81 }, // Ribeirão Preto
  '15': { lat: -20.82, lng: -49.38 }, // São José do Rio Preto
  '16': { lat: -21.21, lng: -50.43 }, // Araçatuba
  '17': { lat: -22.31, lng: -49.06 }, // Bauru
  '18': { lat: -23.5, lng: -47.46 }, // Sorocaba
  '19': { lat: -22.12, lng: -51.39 }, // Presidente Prudente
  // RJ e ES
  '20': { lat: -22.91, lng: -43.17 },
  '21': { lat: -22.91, lng: -43.17 },
  '22': { lat: -22.91, lng: -43.17 },
  '23': { lat: -22.91, lng: -43.56 }, // zona oeste
  '24': { lat: -22.88, lng: -43.1 }, // Niterói
  '25': { lat: -22.51, lng: -43.17 }, // Petrópolis
  '26': { lat: -22.76, lng: -43.45 }, // Nova Iguaçu
  '27': { lat: -22.52, lng: -44.1 }, // Volta Redonda
  '28': { lat: -21.75, lng: -41.32 }, // Campos dos Goytacazes
  '29': { lat: -20.32, lng: -40.34 }, // Vitória
  // MG
  '30': { lat: -19.92, lng: -43.94 },
  '31': { lat: -19.92, lng: -43.94 },
  '32': { lat: -19.93, lng: -44.05 }, // Contagem
  '33': { lat: -19.47, lng: -44.25 }, // Sete Lagoas
  '34': { lat: -19.99, lng: -43.85 }, // Nova Lima
  '35': { lat: -18.85, lng: -41.95 }, // Governador Valadares
  '36': { lat: -21.76, lng: -43.35 }, // Juiz de Fora
  '37': { lat: -22.23, lng: -45.94 }, // Pouso Alegre
  '38': { lat: -18.92, lng: -48.28 }, // Uberlândia
  '39': { lat: -16.73, lng: -43.86 }, // Montes Claros
  // BA e SE
  '40': { lat: -12.97, lng: -38.5 },
  '41': { lat: -12.97, lng: -38.5 },
  '42': { lat: -12.7, lng: -38.32 }, // Camaçari
  '43': { lat: -12.27, lng: -38.97 }, // Feira de Santana
  '44': { lat: -12.15, lng: -44.99 }, // Barreiras
  '45': { lat: -14.86, lng: -40.84 }, // Vitória da Conquista
  '46': { lat: -14.2, lng: -41.67 }, // Brumado
  '47': { lat: -11.41, lng: -41.34 }, // Irecê
  '48': { lat: -9.41, lng: -40.5 }, // Juazeiro
  '49': { lat: -10.91, lng: -37.07 }, // Aracaju
  // PE, AL, PB, RN
  '50': { lat: -8.05, lng: -34.88 },
  '51': { lat: -8.05, lng: -34.88 },
  '52': { lat: -8.05, lng: -34.88 },
  '53': { lat: -8.01, lng: -34.86 }, // Olinda
  '54': { lat: -8.11, lng: -35.01 }, // Jaboatão
  '55': { lat: -8.28, lng: -35.98 }, // Caruaru
  '56': { lat: -9.39, lng: -40.5 }, // Petrolina
  '57': { lat: -9.67, lng: -35.74 }, // Maceió
  '58': { lat: -7.12, lng: -34.86 }, // João Pessoa
  '59': { lat: -5.79, lng: -35.21 }, // Natal
  // CE, PI, MA, PA, AM (e AC/AP/RR por prefixo de 3 dígitos)
  '60': { lat: -3.73, lng: -38.53 },
  '61': { lat: -3.73, lng: -38.53 },
  '62': { lat: -3.69, lng: -40.35 }, // Sobral
  '63': { lat: -7.21, lng: -39.32 }, // Juazeiro do Norte
  '64': { lat: -5.09, lng: -42.8 }, // Teresina
  '65': { lat: -2.53, lng: -44.3 }, // São Luís
  '66': { lat: -1.46, lng: -48.5 }, // Belém
  '67': { lat: -1.37, lng: -48.37 }, // Ananindeua
  '68': { lat: -2.44, lng: -54.7 }, // Santarém
  '69': { lat: -3.12, lng: -60.02 }, // Manaus
  // DF, GO, TO, RO, MT, MS
  '70': { lat: -15.78, lng: -47.93 },
  '71': { lat: -15.78, lng: -47.93 },
  '72': { lat: -15.78, lng: -47.93 },
  '73': { lat: -15.62, lng: -47.65 }, // Planaltina (entorno do DF)
  '74': { lat: -16.68, lng: -49.25 }, // Goiânia
  '75': { lat: -16.33, lng: -48.95 }, // Anápolis
  '76': { lat: -8.76, lng: -63.9 }, // Porto Velho
  '77': { lat: -10.18, lng: -48.33 }, // Palmas
  '78': { lat: -15.6, lng: -56.1 }, // Cuiabá
  '79': { lat: -20.47, lng: -54.62 }, // Campo Grande
  // PR e SC
  '80': { lat: -25.43, lng: -49.27 },
  '81': { lat: -25.43, lng: -49.27 },
  '82': { lat: -25.43, lng: -49.27 },
  '83': { lat: -25.53, lng: -49.21 }, // São José dos Pinhais
  '84': { lat: -25.09, lng: -50.16 }, // Ponta Grossa
  '85': { lat: -24.96, lng: -53.46 }, // Cascavel
  '86': { lat: -23.31, lng: -51.16 }, // Londrina
  '87': { lat: -23.42, lng: -51.94 }, // Maringá
  '88': { lat: -27.6, lng: -48.55 }, // Florianópolis
  '89': { lat: -26.3, lng: -48.85 }, // Joinville
  // RS
  '90': { lat: -30.03, lng: -51.23 },
  '91': { lat: -30.03, lng: -51.23 },
  '92': { lat: -29.92, lng: -51.18 }, // Canoas
  '93': { lat: -29.76, lng: -51.15 }, // São Leopoldo
  '94': { lat: -29.94, lng: -50.99 }, // Gravataí
  '95': { lat: -29.17, lng: -51.18 }, // Caxias do Sul
  '96': { lat: -31.77, lng: -52.34 }, // Pelotas
  '97': { lat: -29.68, lng: -53.81 }, // Santa Maria
  '98': { lat: -28.39, lng: -53.91 }, // Ijuí
  '99': { lat: -28.26, lng: -52.41 } // Passo Fundo
}

/** Exceções de 3 dígitos: capitais que dividem o prefixo de 2 dígitos com outra região. */
const CENTROS_3: Record<string, LatLng> = {
  '699': { lat: -9.97, lng: -67.81 }, // Rio Branco (AC)
  '689': { lat: 0.03, lng: -51.07 }, // Macapá (AP)
  '693': { lat: 2.82, lng: -60.67 } // Boa Vista (RR)
}

export const FIXED_REGION_COUNT = Object.keys(CENTROS_2).length

/** Centro da região do CEP: 3 dígitos primeiro, depois 2. Null se a faixa não existe. */
export function regionCenterForCep(cep8: string): LatLng | null {
  return CENTROS_3[cep8.slice(0, 3)] ?? CENTROS_2[cep8.slice(0, 2)] ?? null
}

/** Capital de cada UF (centroide grosseiro), usada como fallback do adaptador `aws`. */
const CENTROS_UF: Record<string, LatLng> = {
  AC: { lat: -9.97, lng: -67.81 },
  AL: { lat: -9.67, lng: -35.74 },
  AM: { lat: -3.12, lng: -60.02 },
  AP: { lat: 0.03, lng: -51.07 },
  BA: { lat: -12.97, lng: -38.5 },
  CE: { lat: -3.73, lng: -38.53 },
  DF: { lat: -15.78, lng: -47.93 },
  ES: { lat: -20.32, lng: -40.34 },
  GO: { lat: -16.68, lng: -49.25 },
  MA: { lat: -2.53, lng: -44.3 },
  MG: { lat: -19.92, lng: -43.94 },
  MS: { lat: -20.47, lng: -54.62 },
  MT: { lat: -15.6, lng: -56.1 },
  PA: { lat: -1.46, lng: -48.5 },
  PB: { lat: -7.12, lng: -34.86 },
  PE: { lat: -8.05, lng: -34.88 },
  PI: { lat: -5.09, lng: -42.8 },
  PR: { lat: -25.43, lng: -49.27 },
  RJ: { lat: -22.91, lng: -43.17 },
  RN: { lat: -5.79, lng: -35.21 },
  RO: { lat: -8.76, lng: -63.9 },
  RR: { lat: 2.82, lng: -60.67 },
  RS: { lat: -30.03, lng: -51.23 },
  SC: { lat: -27.6, lng: -48.55 },
  SE: { lat: -10.91, lng: -37.07 },
  SP: { lat: -23.55, lng: -46.63 },
  TO: { lat: -10.18, lng: -48.33 }
}

export function centerForUf(uf: string | undefined): LatLng | null {
  return (uf && CENTROS_UF[uf.toUpperCase()]) || null
}
