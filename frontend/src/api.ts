export type Session = { username?: string; role: string; mailboxAddress?: string }
export type Box = { id: number; address: string; is_favorite?: number }
export type Mail = { id: number; sender?: string; subject?: string; received_at?: string; verification_code?: string; preview?: string; is_read?: number }
export type Message = Mail & { content?: string; html_content?: string; download?: string }

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch('/api/' + path, { ...init, credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json', ...init.headers } })
  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    throw new ApiError(response.status, response.status === 401 ? '登录已过期，请重新登录。' : typeof body.message === 'string' ? body.message : `请求失败（HTTP ${response.status}）`)
  }
  if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('服务器没有返回预期的数据。')
  return response.json()
}

export const query = (p: Record<string, string | number>) =>
  new URLSearchParams(Object.entries(p).map(([k, v]) => [k, String(v)])).toString()
