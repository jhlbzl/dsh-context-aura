import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const distDir = join(root, 'dist', 'lab')
const outDir = join(root, 'artifacts', 'phase-2')

const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
]

function findBrowser() {
  for (const p of CHROME_CANDIDATES) {
    if (existsSync(p)) return p
  }
  throw new Error('No Chromium/Edge browser found on this machine.')
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
}

async function startStaticServer() {
  const server = createServer(async (req, res) => {
    const urlPath = (req.url || '/').split('?')[0]
    const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '')
    const filePath = resolve(distDir, rel)
    if (!filePath.startsWith(distDir)) {
      res.writeHead(403)
      res.end()
      return
    }
    try {
      const data = await readFile(filePath)
      res.writeHead(200, { 'Content-Type': MIME[extname(filePath)] || 'application/octet-stream' })
      res.end(data)
    } catch {
      res.writeHead(404)
      res.end()
    }
  })
  await new Promise(resolveListen => server.listen(0, '127.0.0.1', resolveListen))
  const addr = server.address()
  return { server, port: addr.port }
}

class CdpClient {
  constructor(ws) {
    this.ws = ws
    this.id = 0
    this.pending = new Map()
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data))
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id)
        this.pending.delete(msg.id)
        if (msg.error) reject(new Error(`${msg.error.code}: ${msg.error.message}`))
        else resolve(msg.result)
      }
    })
  }
  send(method, params = {}) {
    const id = ++this.id
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      this.ws.send(JSON.stringify({ id, method, params }))
    })
  }
  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    })
    if (res.exceptionDetails) {
      throw new Error(`Page eval error: ${res.exceptionDetails.text} ${JSON.stringify(res.exceptionDetails.exception)}`)
    }
    return res.result?.value
  }
  close() {
    this.ws.close()
  }
}

async function waitForDevTools(port, timeoutMs = 10_000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      const resp = await fetch(`http://127.0.0.1:${port}/json/list`)
      if (resp.ok) {
        const targets = await resp.json()
        const page = targets.find(t => t.type === 'page' && t.webSocketDebuggerUrl)
        if (page) return page.webSocketDebuggerUrl
      }
    } catch {
      // Wait for browser startup
    }
    await new Promise(r => setTimeout(r, 150))
  }
  throw new Error('Timed out waiting for Chrome DevTools endpoint')
}

async function capturePng(cdp, filename, { fullPage = true } = {}) {
  await new Promise(r => setTimeout(r, 120))
  const res = await cdp.send('Page.captureScreenshot', {
    format: 'png',
    captureBeyondViewport: fullPage,
    fromSurface: true,
  })
  const buf = Buffer.from(res.data, 'base64')
  const dest = join(outDir, filename)
  await writeFile(dest, buf)
  console.log(`[capture] saved ${filename} (${buf.length} bytes)`)
}

async function main() {
  await mkdir(outDir, { recursive: true })
  const browserPath = findBrowser()
  const { server, port } = await startStaticServer()
  const debugPort = 9222 + Math.floor(Math.random() * 500)
  const profileDir = await mkdtemp(join(tmpdir(), 'aura-lab-chrome-'))

  const chrome = spawn(browserPath, [
    '--headless=new',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${profileDir}`,
    '--window-size=1280,920',
    `http://127.0.0.1:${port}/`,
  ], { stdio: 'ignore' })

  let cdp = null
  try {
    const wsUrl = await waitForDevTools(debugPort)
    const ws = new WebSocket(wsUrl)
    await new Promise((resolveOpen, rejectOpen) => {
      ws.addEventListener('open', resolveOpen, { once: true })
      ws.addEventListener('error', rejectOpen, { once: true })
    })
    cdp = new CdpClient(ws)
    await cdp.send('Page.enable')
    await cdp.send('Runtime.enable')
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 920,
      deviceScaleFactor: 2,
      mobile: false,
    })

    // Wait for __AURA_LAB__ to initialize
    for (let i = 0; i < 40; i++) {
      const ready = await cdp.eval('Boolean(window.__AURA_LAB__)')
      if (ready) break
      await new Promise(r => setTimeout(r, 100))
    }

    // 1. Four-theme overview (light mode, unified cinnabar red at 75% to compare pure structure!)
    await cdp.eval(`
      window.__AURA_LAB__.setDarkMode(false);
      window.__AURA_LAB__.setConfig({ color: '#C9444B', intensity: 78, maxPenetration: 62, textureDensity: 66, startThreshold: 0 });
      window.__AURA_LAB__.setView('compare-themes');
      window.__AURA_LAB__.setCompareOptions({ unifiedColor: true, percent: 75 });
    `)
    await capturePng(cdp, 'theme-overview.png', { fullPage: true })

    // 2. Dark mode four-theme overview (each theme's signature color at 75%)
    await cdp.eval(`
      window.__AURA_LAB__.setDarkMode(true);
      window.__AURA_LAB__.setView('compare-themes');
      window.__AURA_LAB__.setCompareOptions({ unifiedColor: false, percent: 75 });
    `)
    await capturePng(cdp, 'dark-mode.png', { fullPage: true })

    // 3. Individual 0% -> 100% progressions (light mode, each in its signature tuned palette)
    const progressionSpecs = [
      { theme: 'ink', color: '#C9444B', intensity: 78, maxPenetration: 62, textureDensity: 65, file: 'ink-progression.png' },
      { theme: 'crystal', color: '#3F86C6', intensity: 82, maxPenetration: 60, textureDensity: 66, file: 'crystal-progression.png' },
      { theme: 'gravity', color: '#7D60D4', intensity: 84, maxPenetration: 66, textureDensity: 72, file: 'gravity-progression.png' },
      { theme: 'tide', color: '#1E96A4', intensity: 78, maxPenetration: 66, textureDensity: 64, file: 'tide-progression.png' },
    ]
    await cdp.eval(`window.__AURA_LAB__.setDarkMode(false); window.__AURA_LAB__.setView('compare-progression');`)
    for (const spec of progressionSpecs) {
      await cdp.eval(`
        window.__AURA_LAB__.setConfig({
          theme: '${spec.theme}',
          color: '${spec.color}',
          intensity: ${spec.intensity},
          maxPenetration: ${spec.maxPenetration},
          textureDensity: ${spec.textureDensity},
          startThreshold: 0
        });
        window.__AURA_LAB__.setCompareOptions({ theme: '${spec.theme}' });
      `)
      await capturePng(cdp, spec.file, { fullPage: true })
    }

    // 4. Expanded multi-line composer in Studio view
    await cdp.eval(`
      window.__AURA_LAB__.setDarkMode(false);
      window.__AURA_LAB__.setView('studio');
      window.__AURA_LAB__.setConfig({ theme: 'ink', color: '#C9444B', intensity: 78, maxPenetration: 62, textureDensity: 65, startThreshold: 0 });
      window.__AURA_LAB__.setSizePreset('expanded');
      window.__AURA_LAB__.setImmediatePercent(75);
    `)
    await capturePng(cdp, 'expanded-composer.png', { fullPage: false })

    // 5. Record real compaction animation WebM (85% -> 25%) directly from the live composer canvas!
    const webmBase64 = await cdp.eval(`(async () => {
      window.__AURA_LAB__.setDarkMode(false);
      window.__AURA_LAB__.setView('studio');
      window.__AURA_LAB__.setSizePreset('standard');
      window.__AURA_LAB__.setConfig({ theme: 'ink', color: '#C9444B', intensity: 80, maxPenetration: 64, textureDensity: 66, animationSpeed: 45, compactionAnimation: true, ambientAnimation: true, startThreshold: 0 });
      const canvas = document.querySelector('.lab-studio canvas.dsh-aura-canvas');
      if (!canvas || typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') return null;
      const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : (MediaRecorder.isTypeSupported('video/webm') ? 'video/webm' : '');
      if (!mime) return null;

      // Composite onto a clean card canvas so the recorded video shows the actual composer card background & border too.
      const rec = document.createElement('canvas');
      rec.width = canvas.width;
      rec.height = canvas.height;
      const rctx = rec.getContext('2d');
      let recording = true;
      const pump = () => {
        if (!recording) return;
        rctx.fillStyle = '#ffffff';
        rctx.fillRect(0, 0, rec.width, rec.height);
        rctx.drawImage(canvas, 0, 0);
        rctx.fillStyle = 'rgba(22, 24, 29, 0.72)';
        rctx.font = '600 ' + Math.round(rec.height * 0.10) + 'px sans-serif';
        const perf = window.__AURA_LAB__.getPerformance();
        const pct = Math.round(perf.displayedRatio * 100);
        rctx.fillText('Context Aura · Ink Compaction Demo (85% -> 25%)   displayed: ' + pct + '%', Math.round(rec.width * 0.06), Math.round(rec.height * 0.54));
        requestAnimationFrame(pump);
      };
      requestAnimationFrame(pump);

      const stream = rec.captureStream(30);
      const chunks = [];
      const mr = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 1_500_000 });
      mr.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunks.push(e.data); };
      const done = new Promise(resolve => { mr.onstop = resolve; });
      mr.start();

      window.__AURA_LAB__.setImmediatePercent(85);
      await new Promise(r => setTimeout(r, 450));
      window.__AURA_LAB__.triggerCompaction(85, 25);
      await new Promise(r => setTimeout(r, 1750));

      recording = false;
      mr.stop();
      await done;
      const blob = new Blob(chunks, { type: 'video/webm' });
      const buf = await blob.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let bin = '';
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      return btoa(bin);
    })()`)

    if (webmBase64) {
      const buf = Buffer.from(webmBase64, 'base64')
      await writeFile(join(outDir, 'compaction-demo.webm'), buf)
      console.log(`[capture] saved compaction-demo.webm (${buf.length} bytes)`)
    } else {
      console.log('[capture] MediaRecorder unavailable; skipping webm')
    }

    // 6. Run real browser performance benchmark across all 4 themes
    const benchmark = await cdp.eval(`window.__AURA_LAB__.runBenchmark()`)
    await writeFile(join(outDir, 'benchmark.json'), JSON.stringify(benchmark, null, 2), 'utf8')
    console.log('[benchmark]', JSON.stringify(benchmark, null, 2))
  } finally {
    if (cdp) cdp.close()
    chrome.kill()
    server.close()
    await rm(profileDir, { recursive: true, force: true }).catch(() => {})
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
