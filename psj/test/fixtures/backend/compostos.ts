const headers = ['Content-Type', 'Authorization', 'X-Luxis-Client']
const lower = req.headers['x-luxis-client']
/** Só com X-Luxis-Client: bearer (sem cookies). */
const sid = 'EnviarPelasIdentidadesDoLuxis'
const app = 'LuxisApp'
const name = 'my_Luxis'
console.log('\nLuxis em desenvolvimento\n')
