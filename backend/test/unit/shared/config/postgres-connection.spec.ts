import { buildPostgresConnection } from '@/shared/config/postgres-connection'

const dbEnv = {
  DB_HOST: 'preciosas-db.abc.us-east-2.rds.amazonaws.com',
  DB_PORT: '5432',
  DB_NAME: 'preciosas',
  DB_USER: 'preciosas_admin',
  DB_PASSWORD: 'senha-sintetica'
}

describe('buildPostgresConnection', () => {
  it('DATABASE_URL tem precedencia sobre DB_*', () => {
    const conn = buildPostgresConnection({
      ...dbEnv,
      DATABASE_URL: 'postgres://u:p@render.example:5432/preciosas'
    })
    expect(conn.url).toBe('postgres://u:p@render.example:5432/preciosas')
    expect(conn.host).toBeUndefined()
  })

  it('monta a conexao por DB_* quando nao ha DATABASE_URL', () => {
    const conn = buildPostgresConnection(dbEnv)
    expect(conn).toMatchObject({
      host: dbEnv.DB_HOST,
      port: 5432,
      database: 'preciosas',
      username: 'preciosas_admin',
      password: 'senha-sintetica'
    })
    expect(conn.url).toBeUndefined()
  })

  it('usa a porta 5432 quando DB_PORT falta', () => {
    const { DB_PORT: _omit, ...resto } = dbEnv
    expect(buildPostgresConnection(resto).port).toBe(5432)
  })

  it('lista todas as variaveis obrigatorias ausentes', () => {
    expect(() => buildPostgresConnection({ DB_HOST: 'h' })).toThrow(
      /DATABASE_URL.*DB_NAME.*DB_USER.*DB_PASSWORD/s
    )
  })

  it('trata string vazia como ausente', () => {
    expect(() =>
      buildPostgresConnection({ ...dbEnv, DB_PASSWORD: '  ' })
    ).toThrow(/DB_PASSWORD/)
  })

  it('rejeita DB_PORT invalida', () => {
    expect(() => buildPostgresConnection({ ...dbEnv, DB_PORT: 'abc' })).toThrow(
      /DB_PORT/
    )
  })

  describe('SSL', () => {
    it('sem CA mantem rejectUnauthorized=false (compativel com o Render)', () => {
      expect(buildPostgresConnection(dbEnv).ssl).toEqual({
        rejectUnauthorized: false
      })
    })

    it('com DB_SSL_CA_PATH carrega a CA e valida o certificado', () => {
      const readFile = jest.fn().mockReturnValue('PEM-SINTETICO')
      const conn = buildPostgresConnection(
        { ...dbEnv, DB_SSL_CA_PATH: '/certs/rds.pem' },
        readFile
      )
      expect(readFile).toHaveBeenCalledWith('/certs/rds.pem')
      expect(conn.ssl).toEqual({
        rejectUnauthorized: true,
        ca: 'PEM-SINTETICO'
      })
    })

    it('DB_SSL_REJECT_UNAUTHORIZED sobrepoe o padrao', () => {
      const readFile = () => 'PEM'
      expect(
        buildPostgresConnection(
          {
            ...dbEnv,
            DB_SSL_CA_PATH: '/c.pem',
            DB_SSL_REJECT_UNAUTHORIZED: 'false'
          },
          readFile
        ).ssl
      ).toMatchObject({ rejectUnauthorized: false })
      expect(
        buildPostgresConnection({
          ...dbEnv,
          DB_SSL_REJECT_UNAUTHORIZED: 'true'
        }).ssl
      ).toMatchObject({ rejectUnauthorized: true })
    })

    it('DB_SSL=false desliga o SSL (so para teste local)', () => {
      expect(buildPostgresConnection({ ...dbEnv, DB_SSL: 'false' }).ssl).toBe(
        false
      )
    })

    it('erro claro se a CA nao puder ser lida', () => {
      const readFile = () => {
        throw new Error('ENOENT')
      }
      expect(() =>
        buildPostgresConnection(
          { ...dbEnv, DB_SSL_CA_PATH: '/nao/existe.pem' },
          readFile
        )
      ).toThrow(/DB_SSL_CA_PATH.*\/nao\/existe\.pem/)
    })
  })
})
