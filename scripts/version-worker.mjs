import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'

const workerPath = new URL('../dist/sw.js', import.meta.url)
const html = await readFile(new URL('../dist/index.html', import.meta.url))
const manifest = await readFile(new URL('../dist/manifest.webmanifest', import.meta.url))
const worker = await readFile(workerPath, 'utf8')
const hash = createHash('sha256').update(html).update(manifest).update(worker).digest('hex').slice(0, 16)
await writeFile(workerPath, worker.replace('daymark-shell-v1', 'daymark-shell-' + hash))
