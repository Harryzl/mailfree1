# Mailfree 新收件箱 · v0.1

第一版只重写收件箱与邮箱切换，旧首页仍在 `/`。沿用原版登录和同域 Worker API，不新增数据库、密钥或 Cloudflare Pages。

## 使用

1. 备份原仓库，先在测试部署检查。把本交付的目录按相同路径合入你的 Mailfree 仓库。
2. `public/ui/` 已包含构建产物。按现有流程部署整个 Worker 和静态资源。不要把该目录部署为跨域的独立 Site。
3. 照常登录，再打开你原本域名的 `/ui/`。要切回旧界面，点「返回原版」或打开 `/`。

源码在 `frontend/`。开发或改样式后，在该目录执行：

```sh
npm ci
npm run build              # 输出到 ../public/ui/
npx playwright install chromium
npm test                   # 用模拟 API 在 Chromium 验证构建产物
```

系统已有 Chromium 时，可用 `CHROMIUM_PATH=/usr/bin/chromium npm test`。Vite 开发服务器自身不提供 Worker API；需要同域 API 的完整本地联调，请先构建，再用原项目 Wrangler 本地环境打开 `/ui/`。

## 当前范围

- 三栏桌面布局，手机用分屏导航；邮箱搜索、域名筛选、分页、新建/随机地址。
- 邮件列表只读取现有 API 能提供的最近 50 封。正文按需加载，支持复制验证码、纯文本、隔离 HTML 预览和 EML 下载（服务端提供时）。
- 每 45 秒检查一次当前邮箱，仅在标签页可见时发送自动刷新请求；没有自动预取正文。
- 未迁移发件、转发、批量删除或其他管理功能，继续用原版。未修改 API、数据库架构、R2 和邮件路由设置。
- 本版添加 Worker 资源路径前缀 `/ui/`，以兼容请求由 Worker 处理的部署；静态构建产物不含账号或邮件数据。
