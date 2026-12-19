/** Worker-first fallback for the static, public frontend shell. */
const MOVED_PAGES = new Set([
  '/ui', '/ui/', '/ui/index.html', '/login', '/login.html',
  '/admin', '/admin.html', '/mailbox', '/mailbox.html', '/mailboxes', '/mailboxes.html',
  '/html/login.html', '/html/admin.html', '/html/mailbox.html', '/html/mailboxes.html',
]);

export class AssetManager {
  async handleAssetRequest(request, env) {
    if (!['GET', 'HEAD'].includes(request.method)) return null;
    const url = new URL(request.url);
    const path = url.pathname;
    if (MOVED_PAGES.has(path.replace(/\/$/, '')) || MOVED_PAGES.has(path)) {
      return Response.redirect(new URL('/', url), 302);
    }
    if (path !== '/' && path !== '/index.html' && path !== '/favicon.svg' && !path.startsWith('/assets/mailfree/')) return null;
    return env.ASSETS?.fetch ? env.ASSETS.fetch(request) :
      new Response('Frontend assets unavailable', { status: 503 });
  }
}

export function createAssetManager() { return new AssetManager(); }
