import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
const root = resolve('../public/ui')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }
createServer(async (req, res) => {
  const path = new URL(req.url, 'http://127.0.0.1').pathname
  const file = resolve(root, path === '/ui/' ? 'index.html' : path.slice(4))
  if (!path.startsWith('/ui/') || !file.startsWith(root + sep)) return res.writeHead(404).end()
  try {
    const body = await readFile(file)
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream' }).end(body)
  } catch { res.writeHead(404).end() }
}).listen(4173, '127.0.0.1')
