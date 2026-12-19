# Mailfree 新版 · v0.4.1

直接打开 Worker 的根路径 `/`。未登录时显示新版登录页，登录后在原路径显示收件箱。`/ui/` 和常见旧书签会跳到根路径；不再分发旧版页面、样式或脚本。

## 构建和部署

```sh
cd frontend
npm ci
npm run build  # 发布到 ../public/index.html 和 ../public/assets/mailfree/
npx playwright install chromium
npm test
```

仓库已提交静态构建产物，更新部署分支时无需另外执行前端构建。保留原 Worker、运行时变量、密钥、D1、R2 和 Email Routing 配置。不要把同域登录前端单独部署到另一域名。Vite 自带开发服务器不提供生产 API；通过项目的 Worker 测试环境进行联调。

## 范围

保留新版已有的登录、退出、收件、搜索和按域名过滤、邮箱页码直跳、单封删除、清空收件、删除邮箱地址、验证码复制、隔离 HTML 预览和 EML 下载。发件、转发设置和用户管理等尚未迁移的旧页面入口不再存在，相关服务端接口没有因这次改版被删除。

正文英文与数字使用同源托管的 Geist，验证码等代码使用 Geist Mono。简体中文优先使用系统中文字体；不依赖第三方字体 CDN。
