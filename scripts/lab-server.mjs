import { createServer } from 'node:http'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { watch as watchFs } from 'node:fs'
import { dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const distDir = join(root, 'dist', 'lab')
const buildOnly = process.argv.includes('--build-only')
const port = Number(process.env.PORT || 4173)

const INDEX_HTML = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>DSH Context Aura Lab</title>
  <link rel="stylesheet" href="./lab.css" />
</head>
<body>
  <div id="app"></div>
  <script src="./lab.js"></script>
</body>
</html>
`

async function buildLab() {
  const started = performance.now()
  await mkdir(distDir, { recursive: true })
  await build({
    absWorkingDir: root,
    entryPoints: ['src/lab/main.ts'],
    outfile: join(distDir, 'lab.js'),
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: ['es2022'],
    sourcemap: true,
    minify: false,
    logLevel: 'silent',
  })
  await copyFile(join(root, 'src', 'lab', 'lab.css'), join(distDir, 'lab.css'))
  await writeFile(join(distDir, 'index.html'), INDEX_HTML, 'utf8')
  console.log(`[lab] built dist/lab in ${Math.round(performance.now() - started)}ms`)
}

await buildLab()

if (buildOnly) {
  process.exit(0)
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
}

let timer = null
const watcher = watchFs(join(root, 'src'), { recursive: true }, () => {
  if (timer !== null) clearTimeout(timer)
  timer = setTimeout(() => {
    timer = null
    buildLab().catch(err => console.error('[lab] rebuild failed:', err))
  }, 80)
})

const server = createServer(async (req, res) => {
  const urlPath = (req.url || '/').split('?')[0]
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '')
  const filePath = resolve(distDir, rel)
  if (!filePath.startsWith(distDir)) {
    res.writeHead(403)
    res.end('Forbidden')
    return
  }
  try {
    const data = await readFile(filePath)
    res.writeHead(200, {
      'Content-Type': MIME[extname(filePath)] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    })
    res.end(data)
  } catch {
    res.writeHead(404)
    res.end('Not Found')
  }
})

server.listen(port, '127.0.0.1', () => {
  console.log(`[lab] Context Aura Lab running at http://127.0.0.1:${port}`)
  console.log('[lab] Watching src/ for live rebuilds — press Ctrl+C to stop.')
})

const stop = () => {
  watcher.close()
  if (timer !== null) clearTimeout(timer)
  server.close(() => process.exit(0))
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
