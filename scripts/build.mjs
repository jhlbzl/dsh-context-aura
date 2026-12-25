import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { watch as watchFs } from 'node:fs'
import { Script } from 'node:vm'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const lib = join(root, 'lib')
const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
const watching = process.argv.includes('--watch')
const define = { 'process.env.NODE_ENV': '"production"' }

async function buildHost() {
  await build({
    absWorkingDir: root,
    entryPoints: ['src/index.ts'],
    outfile: 'lib/index.js',
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'node22',
    packages: 'external',
    sourcemap: false,
    minify: false,
    legalComments: 'none',
    define,
    logLevel: 'silent',
  })
}

async function buildClient() {
  const result = await build({
    absWorkingDir: root,
    entryPoints: ['src/client.ts'],
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'browser',
    target: ['es2022'],
    external: ['react', 'react/jsx-runtime'],
    jsx: 'automatic',
    jsxDev: false,
    sourcemap: false,
    minify: false,
    treeShaking: true,
    legalComments: 'none',
    define,
    logLevel: 'silent',
  })
  if (result.outputFiles.length !== 1) throw new Error('expected one client bundle output')
  const body = result.outputFiles[0].text
  // The browser kernel's lazy-CJS protocol: factory execution is deferred until
  // first use, and every runtime import is resolved from its shared module table.
  const wrapped = [
    'window.__ModuleLoader__.load({',
    `  id: ${JSON.stringify(pkg.name)},`,
    '  factory(require) {',
    '    var module = { exports: {} };',
    '    var exports = module.exports;',
    body,
    '    return module.exports;',
    '  },',
    '});',
    '',
  ].join('\n')
  // Parse (without executing) so a malformed wrapper can never be installed.
  new Script(wrapped, { filename: 'lib/client.js' })
  await writeFile(join(root, 'lib/client.js'), wrapped, 'utf8')
  return wrapped.length
}

async function run() {
  const started = performance.now()
  await mkdir(lib, { recursive: true })
  await buildHost()
  const clientBytes = await buildClient()
  console.log(`[build] ${pkg.name}@${pkg.version}: lib/index.js + lib/client.js (${clientBytes} bytes) in ${Math.round(performance.now() - started)}ms`)
}

if (!watching) {
  await rm(lib, { recursive: true, force: true })
  await run()
} else {
  await rm(lib, { recursive: true, force: true })
  await run()
  let timer = null
  let building = false
  let pending = false
  const rebuild = async () => {
    if (building) {
      pending = true
      return
    }
    building = true
    try {
      await run()
    } catch (error) {
      console.error('[build] failed:', error)
    } finally {
      building = false
      if (pending) {
        pending = false
        await rebuild()
      }
    }
  }
  const watcher = watchFs(join(root, 'src'), { recursive: true }, () => {
    if (timer !== null) clearTimeout(timer)
    timer = setTimeout(() => {
      timer = null
      void rebuild()
    }, 90)
  })
  console.log('[build] watching src/ — press Ctrl+C to stop. Rebuilds write to lib/.')
  const stop = () => {
    watcher.close()
    if (timer !== null) clearTimeout(timer)
    process.exit(0)
  }
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
}
