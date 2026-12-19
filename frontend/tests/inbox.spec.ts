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
  await page.goto('/')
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
  await page.goto('/')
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
  await page.goto('/')
  await expect(page.getByRole('heading', { name: '欢迎回来' })).toBeVisible()
  await expect(page.getByRole('link', { name: '原版登录' })).toHaveCount(0)
  expect(calls.map(x => x.path)).toEqual(['/api/session'])
})

test('创建自定义邮箱后立即选中新地址', async ({ page }) => {
  const calls = await fixtures(page)
  await page.goto('/')
  await page.getByRole('button', { name: '新建邮箱' }).click()
  await page.getByLabel('自定义地址').fill('newbox')
  await page.getByRole('button', { name: '创建', exact: true }).click()
  await expect(page.getByText('新地址已创建')).toBeVisible()
  await expect.poll(() => calls.some(x => x.path === '/api/emails' && x.search.includes('newbox%40example.test'))).toBe(true)
})

test('单邮箱角色不获取管理列表，不显示创建按钮', async ({ page }) => {
  const calls = await fixtures(page, 'mailbox')
  await page.goto('/')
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
  await page.goto('/')
  await expect(page.getByRole('button', { name: /登录验证码/ })).toBeVisible()
  await page.evaluate(() => document.documentElement.setAttribute('data-test-visibility', 'hidden'))
  await page.clock.fastForward(45_001)
  expect(calls.filter(x => x.path === '/api/emails')).toHaveLength(1)
  await page.evaluate(() => document.documentElement.setAttribute('data-test-visibility', 'visible'))
  await page.clock.fastForward(45_000)
  await expect.poll(() => calls.filter(x => x.path === '/api/emails').length).toBe(2)
  expect(calls.some(x => x.path === '/api/email/27')).toBe(false)
})

test('页码可直接跳到第 13 页，超出范围时使用最后一页', async ({ page }) => {
  await fixtures(page)
  const offsets: number[] = []
  await page.route('**/api/mailboxes?*', route => {
    const params = new URL(route.request().url()).searchParams
    const offset = Number(params.get('offset'))
    offsets.push(offset)
    const list = Array.from({ length: Math.min(30, 387 - offset) }, (_, i) => ({
      id: offset + i + 1, address: 'box-' + (offset + i + 1) + '@example.test',
    }))
    return route.fulfill({ json: { list, total: 387 } })
  })
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'box-1@example.test', exact: true })).toBeVisible()
  const field = page.getByRole('textbox', { name: '邮箱页码' })
  await field.fill('13')
  await field.press('Enter')
  await expect(page.getByRole('button', { name: 'box-361@example.test', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '下一页邮箱' })).toBeDisabled()
  expect(offsets).toEqual([0, 360])
  await field.fill('999')
  await page.getByRole('button', { name: '跳转', exact: true }).click()
  await expect(field).toHaveValue('13')
  const scrollbar = await page.locator('.mailbox-scroll').evaluate(el => ({
    width: getComputedStyle(el).scrollbarWidth, color: getComputedStyle(el).scrollbarColor,
    scrolls: el.scrollHeight > el.clientHeight,
  }))
  expect(scrollbar).toEqual({ width: 'thin', color: 'rgb(181, 181, 181) rgba(0, 0, 0, 0)', scrolls: true })
})

test('单封删除须确认，取消时不发请求，确认后只删除选中的一封', async ({ page }) => {
  await fixtures(page)
  let remaining = [mail, { ...mail, id: 28, subject: '保留的邮件' }]
  let deleted = 0
  await page.route('**/api/emails?*', route => route.fulfill({ json: remaining }))
  await page.route('**/api/email/27', route => {
    if (route.request().method() !== 'DELETE') return route.fallback()
    deleted++
    remaining = remaining.filter(m => m.id !== 27)
    return route.fulfill({ json: { success: true, deleted: true } })
  })
  await page.goto('/')
  await page.getByRole('button', { name: /登录验证码/ }).click()
  await page.getByRole('button', { name: '删除这封邮件' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(page.getByRole('button', { name: '取消', exact: true })).toBeFocused()
  await page.getByRole('button', { name: '取消', exact: true }).click()
  expect(deleted).toBe(0)
  await page.getByRole('button', { name: '删除这封邮件' }).click()
  await page.getByRole('button', { name: '确认删除', exact: true }).click()
  await expect(page.getByText('邮件已删除', { exact: true })).toBeVisible()
  expect(deleted).toBe(1)
  await expect(page.getByRole('button', { name: /登录验证码/ })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /保留的邮件/ })).toBeVisible()
})

test('清空明确显示当前地址，失败保留邮件，重试成功后保留地址', async ({ page }) => {
  await fixtures(page)
  let count = 0
  let remaining = [mail]
  await page.route('**/api/emails?*', route => {
    const req = route.request()
    if (req.method() === 'GET') return route.fulfill({ json: remaining })
    expect(req.method()).toBe('DELETE')
    expect(new URL(req.url()).searchParams.get('mailbox')).toBe(boxes[0].address)
    if (++count === 1) return route.fulfill({ status: 500, json: { message: '暂时无法删除' } })
    remaining = []
    return route.fulfill({ json: { success: true, deletedCount: 1 } })
  })
  await page.goto('/')
  await page.getByRole('button', { name: '清空收件', exact: true }).click()
  await expect(page.getByRole('dialog').getByText(boxes[0].address)).toBeVisible()
  await page.getByRole('button', { name: '确认清空' }).click()
  await expect(page.getByRole('dialog').getByRole('alert')).toHaveText('暂时无法删除')
  await page.getByRole('button', { name: '确认清空' }).click()
  await expect(page.getByText('还没有收到邮件')).toBeVisible()
  await expect(page.getByRole('button', { name: boxes[0].address, exact: true }).first()).toBeVisible()
  expect(count).toBe(2)
})

test('新版登录支持密码显示、错误提示和登录后直接打开收件箱', async ({ page }) => {
  const calls = await fixtures(page, 'signedOut')
  let signedIn = false
  await page.route('**/api/session', route => signedIn
    ? route.fulfill({ json: { role: 'admin', username: 'owner' } })
    : route.fallback())
  await page.route('**/api/login', route => {
    expect(route.request().method()).toBe('POST')
    const { username, password } = route.request().postDataJSON()
    expect(username).toBe('owner')
    if (password !== 'fixture-pass') return route.fulfill({ status: 401, body: '用户名或密码错误' })
    signedIn = true
    return route.fulfill({ json: { success: true, role: 'admin' } })
  })
  await page.goto('/')
  await page.getByLabel('用户名或邮箱').fill('owner')
  await page.getByLabel('密码', { exact: true }).fill('bad')
  await page.getByRole('button', { name: '显示密码' }).click()
  await expect(page.getByLabel('密码', { exact: true })).toHaveAttribute('type', 'text')
  await page.getByRole('button', { name: '隐藏密码' }).click()
  await page.getByRole('button', { name: '登录', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText('账号或密码不正确。')
  expect(calls.some(c => c.path === '/api/mailboxes')).toBe(false)
  await page.getByLabel('密码', { exact: true }).fill('fixture-pass')
  await page.getByRole('button', { name: '登录', exact: true }).click()
  await expect(page.getByRole('heading', { name: '收件箱', exact: true })).toBeVisible()
  await expect(page).toHaveURL('http://127.0.0.1:4173/')
})

test('删除邮箱需要输入准确地址，取消不发请求，成功后切换到剩余邮箱', async ({ page }) => {
  await fixtures(page)
  let removed = false
  let writes = 0
  await page.route('**/api/mailboxes?*', route => {
    const req = route.request()
    if (req.method() === 'GET') {
      const list = removed ? boxes.slice(1) : boxes
      return route.fulfill({ json: { list, total: list.length } })
    }
    expect(req.method()).toBe('DELETE')
    expect(new URL(req.url()).searchParams.get('address')).toBe(boxes[0].address)
    writes++
    removed = true
    return route.fulfill({ json: { success: true, deleted: true } })
  })
  await page.goto('/')
  const remove = page.getByRole('button', { name: '删除邮箱地址', exact: true })
  await remove.click()
  const confirm = page.getByRole('button', { name: '确认删除', exact: true })
  await expect(confirm).toBeDisabled()
  await page.getByLabel('输入完整邮箱地址确认').fill(boxes[1].address)
  await expect(confirm).toBeDisabled()
  await page.getByRole('button', { name: '取消', exact: true }).click()
  expect(writes).toBe(0)
  await remove.click()
  await page.getByLabel('输入完整邮箱地址确认').fill(boxes[0].address)
  await confirm.click()
  await expect(page.getByText('邮箱地址已删除')).toBeVisible()
  await expect(page.getByRole('button', { name: boxes[0].address, exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: boxes[1].address, exact: true }).first()).toHaveAttribute('aria-pressed', 'true')
  expect(writes).toBe(1)
})

test('普通用户看不到删除邮箱地址的管理操作', async ({ page }) => {
  await fixtures(page, 'user')
  await page.goto('/')
  await expect(page.getByRole('button', { name: /登录验证码/ })).toBeVisible()
  await expect(page.getByRole('button', { name: '删除邮箱地址', exact: true })).toHaveCount(0)
})

test('根路径是带圆角的新版工作台，旧入口跳到新版而不是加载旧界面', async ({ page }) => {
  await fixtures(page)
  for (const path of ['/ui/', '/login.html', '/html/admin.html']) {
    await page.goto(path)
    await expect(page).toHaveURL('http://127.0.0.1:4173/')
    await expect(page.getByRole('heading', { name: '收件箱', exact: true })).toBeVisible()
    await expect(page.getByRole('link', { name: /原版|旧版/ })).toHaveCount(0)
  }
  const corner = await page.locator('.mail-layout').evaluate(el => getComputedStyle(el).borderTopLeftRadius)
  expect(parseFloat(corner)).toBeGreaterThan(0)
})

test('Geist 和 Geist Mono 实际加载于当前站点，不依赖第三方字体', async ({ page }) => {
  const fonts = []
  page.on('response', r => { if (r.request().resourceType() === 'font') fonts.push([r.url(), r.ok()]) })
  await fixtures(page)
  await page.goto('/')
  await page.getByRole('button', { name: /登录验证码/ }).click()
  await expect(page.getByRole('button', { name: '复制验证码' })).toBeVisible()
  const used = await page.evaluate(async () => {
    await document.fonts.ready
    return {
      body: getComputedStyle(document.body).fontFamily,
      code: getComputedStyle(document.querySelector('code')!).fontFamily,
      loaded: [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family),
    }
  })
  expect(used.body).toMatch(/^Geist,/)
  expect(used.code).toContain('Geist Mono')
  expect(used.loaded).toContain('Geist')
  expect(used.loaded).toContain('Geist Mono')
  expect(fonts).toHaveLength(2)
  expect(fonts.every(([url, ok]) => ok && String(url).startsWith('http://127.0.0.1:4173/assets/mailfree/'))).toBe(true)
})
