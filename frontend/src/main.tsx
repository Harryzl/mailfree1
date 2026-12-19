import { useEffect, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import DOMPurify from 'dompurify'
import { ArrowDownToLine, ArrowLeft, ArrowUpRight, AtSign, Check, ChevronLeft, ChevronRight, Copy, Inbox, KeyRound, Mail as MailIcon, Plus, RefreshCw } from 'lucide-react'
import { api, ApiError, query, type Box, type Mail, type Message, type Session } from './api'
import { Button } from './components/ui/button'
import { Input } from './components/ui/input'
import './styles.css'

const PAGE_SIZE = 30
const MAIL_LIMIT = 50
const errorText = (e: unknown) => e instanceof Error ? e.message : '请求失败，请重试。'
const isAbort = (e: unknown) => e instanceof Error && e.name === 'AbortError'
const dateFormat = new Intl.DateTimeFormat('zh-CN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
function when(value?: string) {
  if (!value) return ''
  const d = new Date(/^\d{4}-\d{2}-\d{2} /.test(value) ? value.replace(' ', 'T') + 'Z' : value)
  return Number.isNaN(d.valueOf()) ? value : dateFormat.format(d)
}
function emailFrame(html: string) {
  // Applies before sender-controlled HTML is parsed. No scripts or remote fetches.
  return '<!doctype html><meta charset="utf-8"><meta name="referrer" content="no-referrer">' +
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'">' +
    '<style>body{font:15px system-ui;margin:18px;overflow-wrap:anywhere;color:#202039}img{max-width:100%;height:auto}table{max-width:100%}</style>' + DOMPurify.sanitize(html, {
      USE_PROFILES: { html: true },
      FORBID_TAGS: ['style', 'meta', 'base', 'form', 'iframe', 'object', 'embed', 'link', 'video', 'audio'],
      FORBID_ATTR: ['href', 'srcset', 'target', 'action', 'formaction', 'ping', 'background'],
    })
}
function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="flex flex-1 flex-col items-center justify-center gap-3 px-5 py-12 text-center">
    <span className="grid size-14 place-items-center rounded-2xl bg-muted text-primary"><Inbox size={25} aria-hidden="true" /></span>
    <h2 className="text-base font-semibold">{title}</h2>
    {children && <div className="max-w-80 text-sm leading-6 text-subtle">{children}</div>}
  </div>
}

function App() {
  const [session, setSession] = useState<Session>()
  const [bootError, setBootError] = useState('')
  const [signedOut, setSignedOut] = useState(false)
  const [bootRetry, setBootRetry] = useState(0)
  const [boxes, setBoxes] = useState<Box[]>([])
  const [domains, setDomains] = useState<string[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(0)
  const [boxSearch, setBoxSearch] = useState('')
  const [q, setQ] = useState('')
  const [domain, setDomain] = useState('')
  const [selected, setSelected] = useState('')
  const [boxesError, setBoxesError] = useState('')
  const [boxesBusy, setBoxesBusy] = useState(false)
  const [boxRetry, setBoxRetry] = useState(0)
  const [mail, setMail] = useState<Mail[]>([])
  const [mailBusy, setMailBusy] = useState(false)
  const [mailError, setMailError] = useState('')
  const [mailRetry, setMailRetry] = useState(0)
  const [opened, setOpened] = useState<number>()
  const [message, setMessage] = useState<Message>()
  const [detailError, setDetailError] = useState('')
  const [detailRetry, setDetailRetry] = useState(0)
  const [htmlView, setHtmlView] = useState(false)
  const [pane, setPane] = useState('list')
  const [notice, setNotice] = useState('')
  const [creating, setCreating] = useState(false)
  const [createBusy, setCreateBusy] = useState(false)
  const [createDomain, setCreateDomain] = useState(0)
  const [local, setLocal] = useState('')
  const [createError, setCreateError] = useState('')

  const oneBox = session?.role === 'mailbox'
  useEffect(() => {
    const abort = new AbortController()
    api<Session>('session', { signal: abort.signal }).then(s => {
      setSession(s)
      if (s.mailboxAddress) setSelected(s.mailboxAddress)
    }).catch(e => {
      if (isAbort(e)) return
      if (e instanceof ApiError && e.status === 401) setSignedOut(true)
      else setBootError(errorText(e))
    })
    return () => abort.abort()
  }, [bootRetry])

  useEffect(() => {
    if (!session || oneBox) return
    const abort = new AbortController()
    api<string[]>('domains', { signal: abort.signal }).then(setDomains).catch(e => {
      if (!isAbort(e)) setNotice('域名列表读取失败，暂时不能创建地址。')
    })
    return () => abort.abort()
  }, [session, oneBox])

  useEffect(() => {
    const timer = window.setTimeout(() => { setPage(0); setQ(boxSearch.trim()) }, 300)
    return () => clearTimeout(timer)
  }, [boxSearch])

  useEffect(() => {
    if (!session || oneBox) return
    const abort = new AbortController()
    setBoxesBusy(true)
    setBoxesError('')
    api<{ list: Box[]; total: number }>('mailboxes?' + query({ limit: PAGE_SIZE, offset: page * PAGE_SIZE, ...(q ? { q } : {}), ...(domain ? { domain } : {}) }), { signal: abort.signal })
      .then(data => {
        setBoxes(data.list)
        setTotal(data.total)
        setSelected(old => old || data.list[0]?.address || '')
      })
      .catch(e => { if (!isAbort(e)) setBoxesError(errorText(e)) })
      .finally(() => { if (!abort.signal.aborted) setBoxesBusy(false) })
    return () => abort.abort()
  }, [session, oneBox, page, q, domain, boxRetry])

  useEffect(() => {
    if (!selected) return
    let active: AbortController | undefined
    async function load(manual = false) {
      if ((!manual && document.visibilityState !== 'visible') || active) return
      const abort = new AbortController()
      active = abort
      if (manual) setMailBusy(true)
      setMailError('')
      try { setMail(await api<Mail[]>('emails?' + query({ mailbox: selected, limit: MAIL_LIMIT }), { signal: abort.signal })) }
      catch (e) { if (!isAbort(e)) setMailError(errorText(e)) }
      finally {
        if (!abort.signal.aborted) setMailBusy(false)
        active = undefined
      }
    }
    void load(true)
    const timer = window.setInterval(() => void load(), 45_000)
    return () => { clearInterval(timer); active?.abort() }
  }, [selected, mailRetry])

  useEffect(() => {
    if (!opened) return
    const abort = new AbortController()
    api<Message>('email/' + opened, { signal: abort.signal }).then(setMessage)
      .catch(e => { if (!isAbort(e)) setDetailError(errorText(e)) })
    return () => abort.abort()
  }, [opened, detailRetry])

  function select(address: string) {
    if (address !== selected) { setMail([]); setMailError(''); setOpened(undefined); setMessage(undefined); setHtmlView(false); setSelected(address) }
    setPane('list')
  }
  function open(id: number) {
    if (id !== opened) { setMessage(undefined); setDetailError(''); setHtmlView(false); setOpened(id) }
    setPane('detail')
  }
  async function copy(value: string, label: string) {
    try { await navigator.clipboard.writeText(value); setNotice(label + '已复制') }
    catch { setNotice('未能访问剪贴板，请手动复制。') }
  }
  async function create(random = false) {
    if (createBusy) return
    setCreateError('')
    setCreateBusy(true)
    try {
      const result = random
        ? await api<{ email: string }>('generate?' + query({ length: 10, domainIndex: createDomain }))
        : await api<{ email: string }>('create', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ local, domainIndex: createDomain }) })
      if (!result.email) throw new Error('接口没有返回邮箱地址。')
      setCreating(false)
      setLocal('')
      setNotice('新地址已创建')
      setBoxSearch('')
      setQ('')
      setDomain('')
      setPage(0)
      setBoxRetry(n => n + 1)
      select(result.email)
    } catch (e) { setCreateError(errorText(e)) }
    finally { setCreateBusy(false) }
  }
  const current = mail.find(m => m.id === opened)
  const code = message?.verification_code || current?.verification_code
  const download = message?.download === '/api/email/' + opened + '/download' ? message.download : undefined

  if (!session) return <main className="mx-auto flex min-h-dvh max-w-md items-center p-6">
    <section className="w-full rounded-2xl border border-border bg-surface p-8">
      <div className="mb-6 grid size-12 place-items-center rounded-xl bg-primary text-white"><MailIcon aria-hidden="true" /></div>
      <h1 className="mb-2 text-2xl font-semibold">Mailfree 收件箱</h1>
      <p className="mb-5 text-sm text-subtle" role="status">{signedOut ? '先用你现有的 Mailfree 账号登录，然后回来打开 /ui/。' : bootError || '正在检查登录状态…'}</p>
      {signedOut ? <Button asChild><a href="/login.html">去原版登录 <ArrowUpRight /></a></Button> : bootError && <Button onClick={() => { setBootError(''); setBootRetry(n => n + 1) }}>重试</Button>}
    </section>
  </main>

  return <main className="mail-layout">
    <aside className="column border-r border-white/10 bg-rail text-white" data-active={pane === 'boxes'} aria-label="邮箱地址">
      <div className="px-5 pt-6 pb-5">
        <div className="mb-6 flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-[#6255df]"><MailIcon size={20} aria-hidden="true" /></span>
          <div><div className="text-lg font-semibold leading-tight">Mailfree</div><p className="mt-1 text-xs text-indigo-200">临时邮箱工作台</p></div>
        </div>
        {!oneBox && <>
          <Button className="mb-4 w-full bg-[#6255df] hover:bg-[#7468ea]" disabled={!domains.length} onClick={() => { setCreating(v => !v); setCreateError('') }} aria-expanded={creating}><Plus /> 新建邮箱</Button>
          {creating && <form className="mb-4 space-y-2 rounded-xl bg-white/10 p-3" onSubmit={e => { e.preventDefault(); void create() }}>
            <label htmlFor="local" className="text-xs text-indigo-100">自定义地址</label>
            <Input id="local" value={local} onChange={e => setLocal(e.target.value)} placeholder="例如 inbox" pattern="[A-Za-z0-9._\-]{1,64}" className="w-full" required />
            <select aria-label="新邮箱域名" className="w-full rounded-lg border border-white/20 bg-rail px-2 py-2 text-sm" value={createDomain} onChange={e => setCreateDomain(Number(e.target.value))}>
              {domains.map((d, i) => <option key={d} value={i}>@{d}</option>)}
            </select>
            <div className="flex gap-2">
              <Button size="sm" type="submit" disabled={createBusy}>创建</Button>
              <Button size="sm" variant="outline" disabled={createBusy} onClick={() => void create(true)}>随机生成</Button>
            </div>
            {createError && <p role="alert" className="text-xs text-red-200">{createError}</p>}
          </form>}
          <Input aria-label="搜索邮箱地址" placeholder="搜索邮箱地址" value={boxSearch} onChange={e => setBoxSearch(e.target.value)} className="mb-2 w-full border-white/20 bg-white/10 text-white placeholder:text-indigo-200" />
          <select aria-label="按域名筛选" className="w-full rounded-lg border border-white/20 bg-rail px-2.5 py-2 text-sm" value={domain} onChange={e => { setPage(0); setDomain(e.target.value) }}>
            <option value="">全部域名</option>{domains.map(d => <option key={d} value={d}>{d}</option>)}
          </select>
        </>}
        <p className="mt-5 text-xs font-medium tracking-wide text-indigo-200">邮箱地址{!oneBox ? ' · ' + total : ''}</p>
      </div>
      <div className="scroll-area space-y-1 px-3 pb-3" aria-busy={boxesBusy}>
        {boxesError && <p className="px-2 text-sm text-red-200" role="alert">{boxesError} <button className="underline" onClick={() => setBoxRetry(n => n + 1)}>重试</button></p>}
        {(oneBox ? [{ id: 0, address: selected }] : boxes).map(b => <button key={b.address} title={b.address} onClick={() => select(b.address)} aria-pressed={b.address === selected} className={'flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-200 ' + (b.address === selected ? 'bg-white/15 font-medium text-white' : 'text-indigo-100 hover:bg-white/10')}>
          <AtSign size={15} className="shrink-0 text-indigo-200" /><span className="truncate">{b.address}</span>
        </button>)}
        {!boxesBusy && !boxesError && !oneBox && !boxes.length && <p className="px-2 text-sm text-indigo-200">没有匹配的邮箱地址。</p>}
      </div>
      <div className="border-t border-white/10 px-4 py-3">
        {!oneBox && total > PAGE_SIZE && <div className="mb-3 flex items-center justify-between text-xs text-indigo-100">
          <button aria-label="上一页邮箱" disabled={!page || boxesBusy} className="rounded p-2 hover:bg-white/10 disabled:opacity-40" onClick={() => setPage(n => n - 1)}><ChevronLeft size={16} /></button>
          <span>{page + 1} / {Math.ceil(total / PAGE_SIZE)}</span>
          <button aria-label="下一页邮箱" disabled={(page + 1) * PAGE_SIZE >= total || boxesBusy} className="rounded p-2 hover:bg-white/10 disabled:opacity-40" onClick={() => setPage(n => n + 1)}><ChevronRight size={16} /></button>
        </div>}
        <a href="/" className="inline-flex items-center gap-2 rounded text-sm text-indigo-100 hover:text-white"><ArrowLeft size={15} /> 返回原版</a>
      </div>
    </aside>

    <section className="column border-r border-border bg-[#fbfbfd]" data-active={pane === 'list'} aria-label="收件列表">
      <header className="border-b border-border bg-surface px-5 pt-5 pb-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <Button variant="ghost" size="icon" className="min-[851px]:hidden" aria-label="打开邮箱地址" onClick={() => setPane('boxes')}><AtSign /></Button>
            <h1 className="truncate text-2xl font-semibold tracking-tight">收件箱</h1>
          </div>
          <Button variant="outline" size="icon" aria-label="刷新邮件" disabled={!selected || mailBusy} onClick={() => setMailRetry(n => n + 1)}><RefreshCw className={mailBusy ? 'animate-spin motion-reduce:animate-none' : ''} /></Button>
        </div>
        {selected && <button onClick={() => void copy(selected, '邮箱地址')} title={selected} className="flex max-w-full items-center gap-2 rounded-md bg-muted px-2.5 py-1.5 text-left text-xs text-subtle hover:text-primary">
          <span className="truncate">{selected}</span><Copy size={13} className="shrink-0" aria-label="复制邮箱地址" />
        </button>}
      </header>
      <div className="flex items-center justify-between border-b border-border px-5 py-2.5 text-xs text-subtle">
        <span>{mailBusy && !mail.length ? '正在加载…' : '最近收件 · ' + mail.length}</span>
        <span title="仅在标签页可见时刷新">45 秒刷新</span>
      </div>
      {mailError && <div className="border-b border-red-100 bg-red-50 px-5 py-3 text-sm text-red-800" role="alert">{mailError} <button className="underline" onClick={() => setMailRetry(n => n + 1)}>重试</button></div>}
      <div className="scroll-area flex flex-col" aria-busy={mailBusy}>
        {!mailBusy && !mailError && !mail.length && <Empty title={selected ? '还没有收到邮件' : '选择一个邮箱'}>{selected ? '新邮件会出现在这里，也可以点右上角刷新。' : '从邮箱列表选择一个地址，或新建一个。'}</Empty>}
        {mail.map(m => <button key={m.id} type="button" aria-pressed={m.id === opened} onClick={() => open(m.id)} className={'border-b border-border px-5 py-4 text-left focus-visible:z-10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary ' + (m.id === opened ? 'bg-[#edeaff]' : 'bg-surface hover:bg-muted')}>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="truncate text-xs font-medium text-subtle">{m.sender || '未知发件人'}</span>
            <time className="shrink-0 text-[11px] text-subtle">{when(m.received_at)}</time>
          </div>
          <div className="flex items-center gap-2"><span className={'size-1.5 shrink-0 rounded-full ' + (!m.is_read ? 'bg-primary' : 'bg-transparent')} /><span className="truncate text-sm font-semibold">{m.subject || '（无主题）'}</span></div>
          {m.preview && <p className="mt-1 truncate pl-3.5 text-xs leading-5 text-subtle">{m.preview}</p>}
        </button>)}
      </div>
    </section>

    <article className="column bg-surface" data-active={pane === 'detail'} aria-label="邮件正文">
      <div className="border-b border-border px-5 py-4 lg:px-8">
        <div className="flex items-center gap-3">
          <Button size="icon" variant="ghost" className="min-[851px]:hidden" aria-label="返回收件列表" onClick={() => setPane('list')}><ArrowLeft /></Button>
          <div className="grid size-9 place-items-center rounded-lg bg-muted text-primary"><Inbox size={18} aria-hidden="true" /></div>
          <div><div className="text-sm font-semibold">邮件预览</div><p className="text-xs text-subtle">点开后才加载正文</p></div>
          {download && <Button asChild variant="outline" size="sm" className="ml-auto"><a href={download} download><ArrowDownToLine /> EML</a></Button>}
        </div>
      </div>
      {!opened ? <Empty title="选一封邮件开始阅读">验证码、全文和原始邮件下载都在这里。</Empty> :
        <div className="scroll-area px-5 py-6 lg:px-8">
          <h2 className="mb-4 text-2xl font-semibold break-words">{message?.subject || current?.subject || '（无主题）'}</h2>
          <div className="mb-6 flex flex-wrap items-center gap-2 text-sm text-subtle"><span className="break-all">{message?.sender || current?.sender}</span><time>{when(message?.received_at || current?.received_at)}</time></div>
          {code && <div className="mb-6 flex flex-wrap items-center gap-3 rounded-xl border border-[#ded9ff] bg-[#f4f2ff] px-4 py-3 text-primary">
            <KeyRound size={17} /><span className="text-sm">验证码</span><code className="font-semibold tracking-widest">{code}</code><Button variant="outline" size="sm" className="ml-auto" onClick={() => void copy(code, '验证码')}><Copy /> 复制验证码</Button>
          </div>}
          {detailError ? <div role="alert"><p className="mb-2 text-sm text-red-800">{detailError}</p><Button variant="outline" onClick={() => { setDetailError(''); setDetailRetry(n => n + 1) }}>重试</Button></div> : !message ? <p role="status" className="text-sm text-subtle">正在加载正文…</p> :
            <>
              {message.html_content && <Button variant="outline" size="sm" className="mb-4" onClick={() => setHtmlView(v => !v)}>{htmlView ? '返回纯文本' : '隔离查看 HTML'}</Button>}
              {htmlView && message.html_content
                ? <iframe title="隔离的邮件 HTML" sandbox="" referrerPolicy="no-referrer" srcDoc={emailFrame(message.html_content)} className="min-h-96 w-full rounded-lg border border-border" />
                : <div className="whitespace-pre-wrap break-words text-sm leading-7">{message.content || (message.html_content ? '这封邮件只有 HTML 正文，可点上方按钮预览。' : '没有正文。')}</div>}
            </>}
        </div>}
    </article>
    <div aria-live="polite" className="fixed right-4 bottom-4 z-10 max-w-[calc(100vw-2rem)]">
      {notice && <button type="button" onClick={() => setNotice('')} className="flex items-center gap-2 rounded-lg bg-rail px-4 py-3 text-sm text-white shadow-lg"><Check size={16} />{notice}</button>}
    </div>
  </main>
}

createRoot(document.getElementById('root')!).render(<App />)
