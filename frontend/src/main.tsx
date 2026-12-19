import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import DOMPurify from 'dompurify'
import { ArrowDownToLine, ArrowLeft, AtSign, Check, ChevronLeft, ChevronRight, Copy, Inbox, KeyRound, LogOut, Mail as MailIcon, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { api, ApiError, query, type Box, type Mail, type Message, type Session } from './api'
import { Button } from './components/ui/button'
import { Input } from './components/ui/input'
import { Login } from './login'
import './styles.css'

const PAGE_SIZE = 30
const MAIL_LIMIT = 50
type DeleteTarget = { address: string; id?: number; subject?: string; mailbox?: boolean }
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
  const [pageInput, setPageInput] = useState('1')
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
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget>()
  const [deleteError, setDeleteError] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [deleteAddress, setDeleteAddress] = useState('')
  const [signingOut, setSigningOut] = useState(false)
  const deleteDialog = useRef<HTMLDialogElement>(null)
  const cancelDeleteButton = useRef<HTMLButtonElement>(null)
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const canDelete = !!session && session.role !== 'guest'

  const oneBox = session?.role === 'mailbox'
  useEffect(() => setPageInput(String(page + 1)), [page])
  useEffect(() => {
    const dialog = deleteDialog.current
    if (!dialog) return
    if (deleteTarget && !dialog.open) {
      dialog.showModal()
      cancelDeleteButton.current?.focus()
    } else if (!deleteTarget && dialog.open) dialog.close()
  }, [deleteTarget])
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
        const last = Math.max(0, Math.ceil(data.total / PAGE_SIZE) - 1)
        if (page > last) {
          setPage(last)
          return
        }
        setSelected(old => old || data.list[0]?.address || '')
      })
      .catch(e => { if (!isAbort(e)) setBoxesError(errorText(e)) })
      .finally(() => { if (!abort.signal.aborted) setBoxesBusy(false) })
    return () => abort.abort()
  }, [session, oneBox, page, q, domain, boxRetry])

  useEffect(() => {
    if (!selected || deleting) return
    let active: AbortController | undefined
    async function load(manual = false) {
      if ((!manual && document.visibilityState !== 'visible') || active) return
      const abort = new AbortController()
      active = abort
      if (manual) setMailBusy(true)
      setMailError('')
      try {
        const data = await api<Mail[]>('emails?' + query({ mailbox: selected, limit: MAIL_LIMIT }), { signal: abort.signal })
        if (!abort.signal.aborted) setMail(data)
      }
      catch (e) { if (!isAbort(e)) setMailError(errorText(e)) }
      finally {
        if (!abort.signal.aborted) setMailBusy(false)
        active = undefined
      }
    }
    void load(true)
    const timer = window.setInterval(() => void load(), 45_000)
    return () => { clearInterval(timer); active?.abort() }
  }, [selected, mailRetry, deleting])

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
  function jumpPage() {
    if (!/^\d+$/.test(pageInput.trim())) {
      setPageInput(String(page + 1))
      return
    }
    const next = Math.max(1, Math.min(pageCount, Number(pageInput)))
    setPageInput(String(next))
    setPage(next - 1)
  }
  function requestDelete(target: DeleteTarget) {
    setDeleteError('')
    setDeleteAddress('')
    setDeleteTarget(target)
  }
  async function confirmDelete() {
    if (!deleteTarget || deleting) return
    const target = deleteTarget
    if (target.mailbox && deleteAddress.trim() !== target.address) return
    setDeleting(true)
    setDeleteError('')
    try {
      const single = target.id !== undefined
      const result = await api<{ success: boolean; deleted?: boolean; deletedCount?: number }>(
        target.mailbox ? 'mailboxes?' + query({ address: target.address }) :
          single ? 'email/' + target.id : 'emails?' + query({ mailbox: target.address }),
        { method: 'DELETE' }
      )
      if (result.success !== true || (target.mailbox && result.deleted !== true)) throw new Error('删除失败，请重试。')
      if (target.mailbox) {
        setBoxes(old => old.filter(b => b.address !== target.address))
        setBoxRetry(n => n + 1)
        if (target.address === selected) setSelected('')
      }
      if (target.address === selected) {
        setMail(old => single ? old.filter(m => m.id !== target.id) : [])
        if (!single || opened === target.id) {
          setOpened(undefined); setMessage(undefined); setDetailError(''); setHtmlView(false)
          setPane('list')
        }
      }
      setDeleteTarget(undefined)
      setNotice(target.mailbox ? '邮箱地址已删除' : single ? (result.deleted ? '邮件已删除' : '邮件已不存在') : '收件箱已清空 · 删除 ' + (result.deletedCount ?? 0) + ' 封')
    } catch (e) {
      setDeleteError(errorText(e))
    } finally {
      setDeleting(false)
    }
  }
  async function signOut() {
    if (signingOut) return
    setSigningOut(true)
    try {
      const result = await api<{ success: boolean }>('logout', { method: 'POST' })
      if (!result.success) throw new Error('退出失败，请重试。')
      window.location.reload()
    } catch (e) {
      setNotice(errorText(e))
      setSigningOut(false)
    }
  }
  const current = mail.find(m => m.id === opened)
  const code = message?.verification_code || current?.verification_code
  const download = message?.download === '/api/email/' + opened + '/download' ? message.download : undefined

  if (signedOut) return <Login onSuccess={() => {
    setSignedOut(false)
    setBootError('')
    setBootRetry(n => n + 1)
  }} />

  if (!session) return <main className="mx-auto flex min-h-dvh max-w-md items-center p-6">
    <section className="w-full rounded-2xl border border-border bg-surface p-8">
      <div className="mb-6 grid size-12 place-items-center rounded-xl bg-primary text-white"><MailIcon aria-hidden="true" /></div>
      <h1 className="mb-2 text-2xl font-semibold">Mailfree 收件箱</h1>
      <p className="mb-5 text-sm text-subtle" role="status">{bootError || '正在检查登录状态…'}</p>
      {bootError && <Button onClick={() => { setBootError(''); setBootRetry(n => n + 1) }}>重试</Button>}
    </section>
  </main>

  return <main className="workspace">
    <header className="flex shrink-0 items-center justify-between gap-3 rounded-xl border border-border bg-surface px-3 py-2.5 sm:px-4">
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary text-white"><MailIcon size={16} aria-hidden="true" /></span>
        <p className="text-sm font-semibold tracking-tight">Mailfree</p>
        <span aria-hidden="true" className="hidden h-4 w-px bg-border sm:inline-block" />
        <p className="hidden truncate text-xs text-subtle sm:block">邮箱工作台</p>
      </div>
      <Button variant="outline" size="sm" disabled={signingOut} onClick={() => void signOut()}><LogOut /> 退出登录</Button>
    </header>
    <div className="mail-layout">
    <aside className="column border-r border-border bg-rail text-foreground" data-active={pane === 'boxes'} aria-label="邮箱地址">
      <div className="px-5 pt-6 pb-5">
        <div className="mb-4 flex items-center gap-2">
          <AtSign size={16} className="text-subtle" aria-hidden="true" />
          <h2 className="text-sm font-semibold">邮箱地址</h2>
        </div>
        {!oneBox && <>
          <Button className="mb-4 w-full" disabled={!domains.length} onClick={() => { setCreating(v => !v); setCreateError('') }} aria-expanded={creating}><Plus /> 新建邮箱</Button>
          {creating && <form className="mb-4 space-y-2 rounded-xl bg-muted p-3" onSubmit={e => { e.preventDefault(); void create() }}>
            <label htmlFor="local" className="text-xs text-subtle">自定义地址</label>
            <Input id="local" value={local} onChange={e => setLocal(e.target.value)} placeholder="例如 inbox" pattern="[A-Za-z0-9._\-]{1,64}" className="w-full" required />
            <select aria-label="新邮箱域名" className="w-full rounded-lg border border-border bg-rail px-2 py-2 text-sm" value={createDomain} onChange={e => setCreateDomain(Number(e.target.value))}>
              {domains.map((d, i) => <option key={d} value={i}>@{d}</option>)}
            </select>
            <div className="flex gap-2">
              <Button size="sm" type="submit" disabled={createBusy}>创建</Button>
              <Button size="sm" variant="outline" disabled={createBusy} onClick={() => void create(true)}>随机生成</Button>
            </div>
            {createError && <p role="alert" className="text-xs text-red-800">{createError}</p>}
          </form>}
          <Input aria-label="搜索邮箱地址" placeholder="搜索邮箱地址" value={boxSearch} onChange={e => setBoxSearch(e.target.value)} className="mb-2 w-full border-border bg-surface text-foreground placeholder:text-subtle" />
          <select aria-label="按域名筛选" className="w-full rounded-lg border border-border bg-rail px-2.5 py-2 text-sm" value={domain} onChange={e => { setPage(0); setDomain(e.target.value) }}>
            <option value="">全部域名</option>{domains.map(d => <option key={d} value={d}>{d}</option>)}
          </select>
        </>}
        <p className="mt-5 text-xs font-medium tracking-wide text-subtle">邮箱地址{!oneBox ? ' · ' + total : ''}</p>
      </div>
      <div className="scroll-area mailbox-scroll space-y-1 px-3 pb-3" aria-busy={boxesBusy}>
        {boxesError && <p className="px-2 text-sm text-red-800" role="alert">{boxesError} <button className="underline" onClick={() => setBoxRetry(n => n + 1)}>重试</button></p>}
        {(oneBox ? [{ id: 0, address: selected }] : boxes).map(b => <button key={b.address} title={b.address} onClick={() => select(b.address)} aria-pressed={b.address === selected} className={'flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ' + (b.address === selected ? 'bg-muted font-medium text-foreground' : 'text-subtle hover:bg-muted')}>
          <AtSign size={15} className="shrink-0 text-subtle" /><span className="truncate">{b.address}</span>
        </button>)}
        {!boxesBusy && !boxesError && !oneBox && !boxes.length && <p className="px-2 text-sm text-subtle">没有匹配的邮箱地址。</p>}
      </div>
      <div className="border-t border-border px-4 py-3">
        {!oneBox && pageCount > 1 && <form className="mb-3 flex items-center justify-between gap-1 text-xs text-subtle" onSubmit={e => { e.preventDefault(); jumpPage() }}>
          <button type="button" aria-label="上一页邮箱" disabled={!page || boxesBusy} className="rounded p-2 hover:bg-muted disabled:opacity-40" onClick={() => setPage(n => n - 1)}><ChevronLeft size={16} /></button>
          <div className="flex items-center gap-1.5">
            <Input aria-label="邮箱页码" inputMode="numeric" value={pageInput} onChange={e => setPageInput(e.target.value)} onFocus={e => e.currentTarget.select()} className="h-8 w-11 border-border bg-surface px-1 text-center text-xs text-foreground" />
            <span className="whitespace-nowrap">/ {pageCount}</span>
            <button type="submit" disabled={boxesBusy} className="rounded px-1.5 py-1.5 hover:bg-muted disabled:opacity-40">跳转</button>
          </div>
          <button type="button" aria-label="下一页邮箱" disabled={page + 1 >= pageCount || boxesBusy} className="rounded p-2 hover:bg-muted disabled:opacity-40" onClick={() => setPage(n => n + 1)}><ChevronRight size={16} /></button>
        </form>}
      </div>
    </aside>

    <section className="column border-r border-border bg-surface" data-active={pane === 'list'} aria-label="收件列表">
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
        {canDelete && !oneBox && selected && mail.length > 0
          ? <Button variant="ghost" size="sm" className="text-red-700 hover:bg-red-50" onClick={() => requestDelete({ address: selected })}><Trash2 /> 清空收件</Button>
          : <span title="仅在标签页可见时刷新">45 秒刷新</span>}
      </div>
      {session.role === 'admin' && selected && <div className="flex justify-end border-b border-border px-4 py-1">
        <Button variant="ghost" size="sm" className="text-red-700 hover:bg-red-50" onClick={() => requestDelete({ address: selected, mailbox: true })}><Trash2 /> 删除邮箱地址</Button>
      </div>}
      {mailError && <div className="border-b border-red-100 bg-red-50 px-5 py-3 text-sm text-red-800" role="alert">{mailError} <button className="underline" onClick={() => setMailRetry(n => n + 1)}>重试</button></div>}
      <div className="scroll-area flex flex-col" aria-busy={mailBusy}>
        {!mailBusy && !mailError && !mail.length && <Empty title={selected ? '还没有收到邮件' : '选择一个邮箱'}>{selected ? '新邮件会出现在这里，也可以点右上角刷新。' : '从邮箱列表选择一个地址，或新建一个。'}</Empty>}
        {mail.map(m => <button key={m.id} type="button" aria-pressed={m.id === opened} onClick={() => open(m.id)} className={'mx-2 my-0.5 rounded-xl border border-transparent px-3 py-3 text-left focus-visible:z-10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary ' + (m.id === opened ? 'border-border bg-muted' : 'bg-surface hover:bg-muted')}>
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
          <div className="ml-auto flex shrink-0 gap-1">
            {download && <Button asChild variant="outline" size="sm"><a href={download} download><ArrowDownToLine /> EML</a></Button>}
            {canDelete && opened && current && <Button variant="ghost" size="sm" aria-label="删除这封邮件" title="删除这封邮件" className="text-red-700 hover:bg-red-50" onClick={() => requestDelete({ address: selected, id: opened, subject: current.subject })}><Trash2 /></Button>}
          </div>
        </div>
      </div>
      {!opened ? <Empty title="选一封邮件开始阅读">验证码、全文和原始邮件下载都在这里。</Empty> :
        <div className="scroll-area px-5 py-6 lg:px-8">
          <h2 className="mb-4 text-2xl font-semibold break-words">{message?.subject || current?.subject || '（无主题）'}</h2>
          <div className="mb-6 flex flex-wrap items-center gap-2 text-sm text-subtle"><span className="break-all">{message?.sender || current?.sender}</span><time>{when(message?.received_at || current?.received_at)}</time></div>
          {code && <div className="mb-6 flex flex-wrap items-center gap-3 rounded-xl border border-border bg-muted px-4 py-3 text-primary">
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
    </div>
    <dialog ref={deleteDialog} aria-labelledby="delete-title" aria-describedby="delete-description" onCancel={e => { e.preventDefault(); if (!deleting) setDeleteTarget(undefined) }} className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-border bg-surface p-6 text-foreground shadow-xl backdrop:bg-black/40">
      <h2 id="delete-title" className="text-lg font-semibold">{deleteTarget?.mailbox ? '删除这个邮箱地址？' : deleteTarget?.id === undefined ? '清空当前收件箱？' : '删除这封邮件？'}</h2>
      <div id="delete-description" className="mt-2 space-y-2 text-sm leading-6 text-subtle">
        <p className="font-medium break-all text-foreground">{deleteTarget?.address}</p>
        {deleteTarget?.mailbox
          ? <p>邮箱地址和里面的收件记录会一起删除，无法撤销。若仍有新邮件发到这个地址，它可能被重新创建。</p>
          : deleteTarget?.id === undefined ? <p>会删除这个邮箱的全部收件，包括没有加载到列表里的邮件。邮箱地址和发件记录会保留。此操作无法撤销。</p>
          : <p className="break-words">主题：{deleteTarget.subject || '（无主题）'}。删除后无法撤销。</p>}
      </div>
      {deleteTarget?.mailbox && <label htmlFor="confirm-address" className="mt-4 block text-sm font-medium">
        输入完整邮箱地址确认
        <Input id="confirm-address" name="confirm-address" className="mt-2 w-full" autoComplete="off" autoCapitalize="none" spellCheck={false} value={deleteAddress} onChange={e => setDeleteAddress(e.target.value)} disabled={deleting} />
      </label>}
      {deleteError && <p role="alert" className="mt-2 text-sm text-red-800">{deleteError}</p>}
      <div className="mt-5 flex justify-end gap-2">
        <Button ref={cancelDeleteButton} disabled={deleting} variant="outline" onClick={() => setDeleteTarget(undefined)}>取消</Button>
        <Button disabled={deleting || (!!deleteTarget?.mailbox && deleteAddress.trim() !== deleteTarget.address)} className="bg-red-700 hover:bg-red-800" onClick={() => void confirmDelete()}>{deleting ? '处理中…' : deleteTarget?.id === undefined && !deleteTarget?.mailbox ? '确认清空' : '确认删除'}</Button>
      </div>
    </dialog>
    <div aria-live="polite" className="fixed right-4 bottom-4 z-10 max-w-[calc(100vw-2rem)]">
      {notice && <button type="button" onClick={() => setNotice('')} className="flex items-center gap-2 rounded-lg bg-primary px-4 py-3 text-sm text-white shadow-lg"><Check size={16} />{notice}</button>}
    </div>
  </main>
}

createRoot(document.getElementById('root')!).render(<App />)
