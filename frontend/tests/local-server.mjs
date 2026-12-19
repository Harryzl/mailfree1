import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import { AssetManager } from '../../src/assets/manager.js'
const root = resolve('../public')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' }
const manager = new AssetManager()
const origin = 'http://127.0.0.1:4173'
const env = { ASSETS: { async fetch(request) {
  const path = new URL(request.url).pathname
  const file = resolve(root, path === '/' ? 'index.html' : path.slice(1))
  if (!file.startsWith(root + sep)) return new Response(null, { status: 404 })
  try { return new Response(await readFile(file), { headers: { 'Content-Type': types[extname(file)] || 'application/octet-stream' } }) }
  catch { return new Response(null, { status: 404 }) }
} } }
createServer(async (req, res) => {
  try {
    const response = await manager.handleAssetRequest(new Request(new URL(req.url, origin), { method: req.method }), env)
    if (!response) return res.writeHead(404).end()
    res.writeHead(response.status, Object.fromEntries(response.headers)).end(req.method === 'HEAD' ? undefined : Buffer.from(await response.arrayBuffer()))
  } catch { res.writeHead(500).end() }
}).listen(4173, '127.0.0.1')
