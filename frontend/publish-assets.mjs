import { copyFile, cp, mkdir, rm } from 'node:fs/promises'
const src = new URL('./dist/', import.meta.url)
const dest = new URL('../public/', import.meta.url)
const assets = new URL('assets/mailfree/', dest)
await mkdir(new URL('assets/', dest), { recursive: true })
await rm(assets, { force: true, recursive: true })
await cp(new URL('assets/mailfree/', src), assets, { recursive: true })
await copyFile(new URL('index.html', src), new URL('index.html', dest))

// Keep the font redistribution notices beside their self-hosted assets.
for (const name of ['geist', 'geist-mono']) {
  await copyFile(new URL('./node_modules/@fontsource-variable/' + name + '/LICENSE', import.meta.url), new URL(name + '-OFL.txt', assets))
}
