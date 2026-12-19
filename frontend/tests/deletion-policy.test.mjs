import assert from 'node:assert/strict'
import test from 'node:test'
import { handleEmailsApi } from '../../src/api/emails.js'

function fixture() {
  const deletes = []
  const db = {
    prepare(sql) {
      return { bind(...args) { return {
        async all() {
          if (sql.includes('FROM user_mailboxes')) return { results: args[0] === 3 && args[1] === 7 ? [{}] : [] }
          if (sql.includes('FROM messages')) return { results: [{ mailbox_id: 7 }] }
          if (sql.includes('FROM mailboxes')) return { results: [{ id: 7 }] }
          throw new Error('Unexpected query')
        },
        async first() {
          if (sql.includes('FROM mailboxes')) return { id: 7 }
          throw new Error('Unexpected first query')
        },
        async run() { deletes.push(args); return { meta: { changes: 1 } } },
      } } }
    },
  }
  return { db, deletes }
}
async function call(db, path, authPayload) {
  const url = new URL(path, 'https://example.test')
  return handleEmailsApi(new Request(url, { method: 'DELETE' }), db, url, url.pathname, { authPayload, adminName: 'owner' })
}
test('已验证的邮箱所属用户可清空自己的收件', async () => {
  const { db, deletes } = fixture()
  const result = await call(db, '/api/emails?mailbox=owned@example.test', { role: 'user', userId: 3 })
  assert.equal(result.status, 200)
  assert.deepEqual(deletes, [[7]])
})
test('删除仅由 Worker 验证过的会话和邮箱权限授权', async () => {
  const { db, deletes } = fixture()
  const target = '/api/email/27'
  assert.equal((await call(db, target, null)).status, 403)
  assert.equal((await call(db, target, { role: 'user', userId: 9 })).status, 403)
  assert.deepEqual(deletes, [])
  assert.equal((await call(db, target, { role: 'admin', username: 'owner' })).status, 200)
  assert.deepEqual(deletes, [[27, 7]])
})

test('管理员删除地址与收件记录由同一个 D1 批次完成', async () => {
  const { handleMailboxAdminApi } = await import('../../src/api/mailboxAdmin.js')
  const used = []
  const db = {
    prepare(sql) {
      return { bind(...args) { return { sql, args, async all() { return { results: [{ id: 99 }] } }, async first() { return { id: 99 } } } } }
    },
    async batch(statements) {
      used.push(statements)
      return [{ success: true, meta: { changes: 3 } }, { success: true, meta: { changes: 1 } }]
    },
  }
  const url = new URL('https://example.test/api/mailboxes?address=atomic%40example.test')
  const response = await handleMailboxAdminApi(new Request(url, { method: 'DELETE' }), db, url, url.pathname, { adminName: 'owner', authPayload: { role: 'admin', username: 'owner' } })
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { success: true, deleted: true })
  assert.equal(used.length, 1)
  assert.deepEqual(used[0].map(s => s.args), [[99], [99]])
})
