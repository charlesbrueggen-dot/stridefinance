import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Local dev only: answer /api/stock-price with the same Vercel function file, so
// stock prices and the Investments "portfolio value" graph work with plain
// `npm run dev` (other /api routes still need `vercel dev` — they use secrets).
// Production on Vercel never uses this.
function localStockPriceApi() {
  return {
    name: 'local-stock-price-api',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/api/stock-price', async (req, res) => {
        const url = new URL(req.originalUrl || req.url, 'http://localhost')
        const shim = {
          status(code) { res.statusCode = code; return shim },
          setHeader(k, v) { res.setHeader(k, v); return shim },
          json(body) { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(body)); return shim },
        }
        try {
          const { default: handler } = await server.ssrLoadModule('/api/stock-price.js')
          await handler({ method: req.method, query: Object.fromEntries(url.searchParams) }, shim)
        } catch (err) {
          res.statusCode = 500
          res.end(JSON.stringify({ error: String(err?.message || err) }))
        }
      })
    },
  }
}

export default defineConfig({ plugins: [react(), localStockPriceApi()] })
