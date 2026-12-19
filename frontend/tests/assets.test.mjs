import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { AssetManager } from '../../src/assets/manager.js'
import worker from '../../src/server.js'

test('Worker-first: static root works without D1, old pages point to root', async () => {
  const paths = []
  const env = { ASSETS: { fetch: req => { paths.push(new URL(req.url).pathname); return new Response('new shell') } } }
  assert.equal(await (await worker.fetch(new Request('https://example.test/'), env, {})).text(), 'new shell')
  for (const path of ['/ui/', '/html/login.html', '/admin.html', '/mailbox/']) {
    const r = await worker.fetch(new Request('https://example.test' + path), env, {})
    assert.equal(r.status, 302)
    assert.equal(r.headers.get('location'), 'https://example.test/')
  }
  assert.deepEqual(paths, ['/'])
  const manager = new AssetManager()
  assert.equal(await manager.handleAssetRequest(new Request('https://example.test/api/session'), env), null)
  assert.equal(await manager.handleAssetRequest(new Request('https://example.test/receive', { method: 'POST' }), env), null)
})

test('generated root document only references the new static bundle', async () => {
  const html = await readFile(new URL('../../public/index.html', import.meta.url), 'utf8')
  assert.match(html, /\/assets\/mailfree\//)
  assert.doesNotMatch(html, /\/ui\/|\/html\/|auth-guard/)
})
