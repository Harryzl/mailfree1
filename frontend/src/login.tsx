import { useState } from 'react'
import { ArrowLeft, ArrowRight, Eye, EyeOff, Inbox, LockKeyhole, Mail, ShieldCheck } from 'lucide-react'
import { api, ApiError } from './api'
import { Button } from './components/ui/button'
import { Input } from './components/ui/input'

export function Login({ onSuccess }: { onSuccess: () => void }) {
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function login(form: HTMLFormElement) {
    if (busy) return
    const values = new FormData(form)
    const username = String(values.get('username') ?? '').trim()
    const password = String(values.get('password') ?? '')
    if (!username || !password) { setError('请输入账号和密码。'); return }
    setBusy(true)
    setError('')
    try {
      const result = await api<{ success: boolean }>('login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      })
      if (!result.success) throw new Error('登录失败，请重试。')
      form.reset()
      onSuccess()
    } catch (e) {
      setError(e instanceof ApiError && e.status === 401 ? '账号或密码不正确。' : e instanceof Error ? e.message : '登录失败，请重试。')
    } finally { setBusy(false) }
  }
  return <main className="grid min-h-dvh place-items-center bg-[#f3f2fa] p-4 sm:p-8">
    <div className="grid w-full max-w-4xl overflow-hidden rounded-3xl border border-border bg-surface shadow-xl shadow-[#2a2040]/10 md:grid-cols-[1fr_1.1fr]">
      <aside className="bg-rail p-7 text-white sm:p-10">
        <div className="flex items-center gap-3 text-lg font-semibold"><span className="grid size-10 place-items-center rounded-xl bg-[#6255df]"><Mail size={20} /></span>Mailfree</div>
        <div className="mt-7 md:mt-20">
          <p className="mb-3 text-xs font-semibold tracking-widest text-indigo-200">临时邮箱工作台</p>
          <p className="text-3xl leading-tight font-semibold sm:text-4xl">登录你的<br className="hidden md:block" /> Mailfree 收件箱</p>
          <p className="mt-4 max-w-60 text-sm leading-6 text-indigo-200">在一个地方切换邮箱地址、查收邮件和复制验证码。</p>
        </div>
        <div className="mt-9 hidden items-center gap-2 border-t border-white/15 pt-5 text-xs text-indigo-200 md:flex"><Inbox size={15} /> 沿用已有账号和邮箱</div>
      </aside>
      <section className="p-7 sm:p-10 md:py-14" aria-labelledby="login-heading">
        <span className="mb-5 grid size-10 place-items-center rounded-xl bg-muted text-primary"><LockKeyhole size={19} /></span>
        <h1 id="login-heading" className="text-2xl font-semibold tracking-tight">欢迎回来</h1>
        <p className="mt-2 text-sm text-subtle">使用你原有的用户名或邮箱地址登录。</p>
        <form className="mt-6 space-y-4" onSubmit={e => { e.preventDefault(); void login(e.currentTarget) }}>
          <label className="block text-sm font-medium" htmlFor="username">用户名或邮箱
            <Input className="mt-2 w-full" id="username" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required disabled={busy} />
          </label>
          <div>
            <label className="text-sm font-medium" htmlFor="password">密码</label>
            <div className="relative mt-2">
              <Input className="w-full pr-12" id="password" name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" required disabled={busy} />
              <Button variant="ghost" size="icon" className="absolute inset-y-0 right-0" aria-label={showPassword ? '隐藏密码' : '显示密码'} onClick={() => setShowPassword(v => !v)}>{showPassword ? <EyeOff /> : <Eye />}</Button>
            </div>
          </div>
          {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
          <Button type="submit" className="w-full" disabled={busy}>{busy ? '正在登录…' : <>登录 <ArrowRight /></>}</Button>
        </form>
        <footer className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 text-xs text-subtle">
          <span className="flex items-center gap-1.5"><ShieldCheck size={15} /> 使用现有登录会话</span>
          <a href="/login.html" className="inline-flex items-center gap-1.5 text-primary hover:underline"><ArrowLeft size={14} /> 原版登录</a>
        </footer>
      </section>
    </div>
  </main>
}
