import { defineConfig } from 'orval'

// Cliente do site: só a tag 'public' do OpenAPI, com fetch nativo (o site usa
// Server Components, então nada de react-query). A base vem de BACKEND_URL no
// servidor; o padrão é o backend local de desenvolvimento.
export default defineConfig({
  preciosasPublic: {
    input: {
      target: '../backend/openapi.json',
      filters: { tags: ['public'] }
    },
    output: {
      mode: 'tags-split',
      target: 'src/api',
      schemas: 'src/api/model',
      client: 'fetch',
      baseUrl: {
        runtime: "process.env.BACKEND_URL ?? 'http://localhost:3000'"
      },
      clean: true
    }
  }
})
