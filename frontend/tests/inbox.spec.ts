import { expect, test, type Page } from '@playwright/test'

const mail = { id: 27, sender: 'Example <news@example.test>', subject: '登录验证码', preview: '有效期 5 分钟', verification_code: '083421', received_at: '2026-12-19 04:12:00' }
const domains = ['example.test', 'old.example.test']
const boxes = [{ id: 1, address: 'inbox@example.test' }, { id: 2, address: 'archive@old.example.test' }]

async function fixtures(page: Page, role = 'admin') {
  const calls: { path: string; search: string; method: string }[] = []
  await page.route('**/api/**', async route => {
    const req = route.request()
    const u = new URL(req.url())
    calls.push({ path: u.pathname, search: u.search, method: req.method() })
    switch (u.pathname) {
      case '/api/session': return role === 'signedOut' ? route.fulfill({ status: 401, body: 'Unauthorized' }) : route.fulfill({ json: { role, username: 'test', ...(role === 'mailbox' ? { mailboxAddress: boxes[0].address } : {}) } })
      case '/api/domains': return route.fulfill({ json: domains })
      case '/api/mailboxes': {
        const list = boxes.filter(b => (!u.searchParams.get('q') || b.address.includes(u.searchParams.get('q')!)) && (!u.searchParams.get('domain') || b.address.split('@')[1] === u.searchParams.get('domain')))
        return route.fulfill({ json: { list, total: list.length } })
      }
      case '/api/emails': return route.fulfill({ json: u.searchParams.get('mailbox') === boxes[0].address ? [mail] : [] })
      case '/api/email/27': return route.fulfill({ json: { ...mail, content: '验证码：083421', html_content: '<p>格式化正文</p><form action="/blocked"><button>提交</button></form>', download: '/api/email/27/download' } })
      case '/api/create': {
        expect(req.method()).toBe('POST')
        expect(req.postDataJSON()).toEqual({ local: 'newbox', domainIndex: 0 })
        return route.fulfill({ json: { email: 'newbox@example.test' } })
      }
      default: return route.fulfill({ status: 404 })
    }
  })
  return calls
}
test('桌面：首屏只加载列表，点开才读正文；支持复制、预览、刷新和域名过滤', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const calls = await fixtures(page)
  await page.goto('/ui/')
  await expect(page.getByRole('button', { name: /登录验证码/ })).toBeVisible()
  expect(calls.some(x => x.path === '/api/email/27')).toBe(false)
  await page.getByRole('button', { name: /登录验证码/ }).click()
  await expect(page.getByText('验证码：083421', { exact: true })).toBeVisible()
  expect(calls.filter(x => x.path === '/api/email/27')).toHaveLength(1)
  await page.getByRole('button', { name: '复制验证码' }).click()
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('083421')
  await expect(page.getByRole('link', { name: 'EML' })).toHaveAttribute('href', '/api/email/27/download')
  await page.getByRole('button', { name: '隔离查看 HTML' }).click()
  await expect(page.locator('iframe')).toHaveAttribute('sandbox', '')
  await expect(page.frameLocator('iframe').getByText('格式化正文')).toBeVisible()
  await expect(page.frameLocator('iframe').locator('form')).toHaveCount(0)
  await page.getByRole('button', { name: '刷新邮件' }).click()
  await expect.poll(() => calls.filter(x => x.path === '/api/emails').length).toBe(2)
  await page.getByRole('combobox', { name: '按域名筛选' }).selectOption('old.example.test')
  await page.getByRole('button', { name: 'archive@old.example.test', exact: true }).click()
  await expect(page.getByText('还没有收到邮件')).toBeVisible()
  await expect(page.getByText('验证码：083421', { exact: true })).toHaveCount(0)
})

test('手机：地址、列表、正文可来回切换且不横向溢出', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await fixtures(page)
  await page.goto('/ui/')
  await page.getByRole('button', { name: '打开邮箱地址' }).click()
  await page.getByRole('button', { name: 'inbox@example.test', exact: true }).click()
  await page.getByRole('button', { name: /登录验证码/ }).click()
  await expect(page.getByText('验证码：083421', { exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  await page.getByRole('button', { name: '返回收件列表' }).click()
  await expect(page.getByRole('heading', { name: '收件箱', exact: true })).toBeVisible()
})

test('沿用原版登录；未登录时不读取邮箱数据', async ({ page }) => {
  const calls = await fixtures(page, 'signedOut')
  await page.goto('/ui/')
  await expect(page.getByRole('link', { name: '去原版登录' })).toHaveAttribute('href', '/login.html')
  expect(calls.map(x => x.path)).toEqual(['/api/session'])
})

test('创建自定义邮箱后立即选中新地址', async ({ page }) => {
  const calls = await fixtures(page)
  await page.goto('/ui/')
  await page.getByRole('button', { name: '新建邮箱' }).click()
  await page.getByLabel('自定义地址').fill('newbox')
  await page.getByRole('button', { name: '创建', exact: true }).click()
  await expect(page.getByText('新地址已创建')).toBeVisible()
  await expect.poll(() => calls.some(x => x.path === '/api/emails' && x.search.includes('newbox%40example.test'))).toBe(true)
})

test('单邮箱角色不获取管理列表，不显示创建按钮', async ({ page }) => {
  const calls = await fixtures(page, 'mailbox')
  await page.goto('/ui/')
  await expect(page.getByRole('button', { name: /登录验证码/ })).toBeVisible()
  expect(calls.some(x => x.path === '/api/mailboxes' || x.path === '/api/domains')).toBe(false)
  await expect(page.getByRole('button', { name: '新建邮箱' })).toHaveCount(0)
})

test('后台不轮询、前台按周期只刷新列表', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => document.documentElement.getAttribute('data-test-visibility') || 'visible',
    })
  })
  await page.clock.install()
  const calls = await fixtures(page)
  await page.goto('/ui/')
  await expect(page.getByRole('button', { name: /登录验证码/ })).toBeVisible()
  await page.evaluate(() => document.documentElement.setAttribute('data-test-visibility', 'hidden'))
  await page.clock.fastForward(45_001)
  expect(calls.filter(x => x.path === '/api/emails')).toHaveLength(1)
  await page.evaluate(() => document.documentElement.setAttribute('data-test-visibility', 'visible'))
  await page.clock.fastForward(45_000)
  await expect.poll(() => calls.filter(x => x.path === '/api/emails').length).toBe(2)
  expect(calls.some(x => x.path === '/api/email/27')).toBe(false)
})
