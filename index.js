/**
 * camshot-harness — 宿主侧插件。
 *
 * 渲染进程拿不到摄像头：DSH 桌面主进程的 setPermissionRequestHandler 只放行麦克风
 * （permission === 'media' 且 mediaTypes === ['audio']），任何 video 的 getUserMedia 都被拒绝。
 * 所以拍照在宿主进程完成：注册一个同源 HTTP 路由，调用原生采集进程，
 * 从归档目录读回新拍的照片，把 JPEG 直接回给页内插件。
 *
 * 采集进程是 CamShot.app（--shoot / --stream）：用 LaunchServices 启动，TCC 的相机授权记在它自己名下；
 * 取景进程把帧写进 /tmp/camshot-harness-live/live.jpg，宿主只负责把最新一帧转给页内插件。
 */
import { spawn, execFile } from 'node:child_process'
import { chmod, cp, mkdir, readFile, unlink, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

import {
  CAMERA_DENIED,
  LIVE_DIR,
  LIVE_FILE,
  LIVE_FRESH_MS,
  MIME,
  alive,
  crossSite,
  errorMessage,
  freshShots,
  liveFrame,
  liveLog,
  livePid,
  readSidecar,
  sendJson,
  settled,
  sleep,
} from './native/common.js'

const execFileAsync = promisify(execFile)

const SHOOT_PATH = '/plugins/camshot/shoot'
const STATUS_PATH = '/plugins/camshot/status'
const LIVE_START_PATH = '/plugins/camshot/live/start'
const LIVE_FRAME_PATH = '/plugins/camshot/live/frame'
const LIVE_STOP_PATH = '/plugins/camshot/live/stop'
const LIVE_STOP_FORCE_PATH = '/plugins/camshot/live/stop-force'
const ARCHIVE_MAC = path.join(homedir(), 'Pictures', 'CamShot')

const HERE = path.dirname(fileURLToPath(import.meta.url))
const BUNDLED_APP = path.join(HERE, 'vendor', 'CamShot.app')
const BUNDLED_BIN = path.join(BUNDLED_APP, 'Contents', 'MacOS', 'CamShot')
const INSTALLED_APP = path.join(homedir(), 'Applications', 'CamShot.app')
const INSTALLED_BIN = path.join(INSTALLED_APP, 'Contents', 'MacOS', 'CamShot')

/** 用户自己装好的 CamShot（环境变量或 /Applications）优先，不动它。 */
const APP_CANDIDATES = [
  process.env.CAMSHOT_BIN,
  '/Applications/CamShot.app/Contents/MacOS/CamShot',
].filter(value => typeof value === 'string' && value.length > 0)

const state = {
  busy: false,
  lastShot: null,
  lastError: null,
  lastFrameAt: 0,
}

// ============================================================ macOS 原生命令

function resolveApp() {
  for (const candidate of APP_CANDIDATES) {
    if (existsSync(candidate)) return candidate
  }
  if (existsSync(INSTALLED_BIN)) return INSTALLED_BIN
  return null
}

/** .app 的 CFBundleShortVersionString；读不到返回空串。 */
async function bundleVersion(appPath) {
  try {
    const plist = await readFile(path.join(appPath, 'Contents', 'Info.plist'), 'utf8')
    const matched = plist.match(/<key>CFBundleShortVersionString<\/key>\s*<string>([^<]+)<\/string>/)
    return matched === null ? '' : matched[1]
  } catch {
    return ''
  }
}

let installing = null

/**
 * 拿到可用的 CamShot 二进制。
 *
 * 插件包自带 vendor/CamShot.app（源码同仓库 camshot/）：没有现成安装时复制到 ~/Applications，
 * 一是 TCC 的相机授权按 bundle 记，放固定路径才不会每次更新插件都丢授权；
 * 二是 node_modules 里的副本会在重装插件时被换掉，不能直接跑。
 */
function ensureApp() {
  if (installing === null) {
    // 失败后清掉缓存，不然一次拷贝失败会让后面每次都拿到同一个 rejection
    installing = installApp().catch(error => {
      installing = null
      throw error
    })
  }
  return installing
}

async function installApp() {
  const external = APP_CANDIDATES.find(candidate => existsSync(candidate))
  if (external !== undefined) return external
  if (!existsSync(BUNDLED_BIN)) {
    if (existsSync(INSTALLED_BIN)) return INSTALLED_BIN
    throw new Error('找不到 CamShot.app：装到 /Applications，或用环境变量 CAMSHOT_BIN 指定可执行文件')
  }
  const [bundledVersion, installedVersion] = await Promise.all([
    bundleVersion(BUNDLED_APP),
    bundleVersion(INSTALLED_APP),
  ])
  const needsCopy = !existsSync(INSTALLED_BIN)
    || (bundledVersion !== '' && installedVersion !== '' && bundledVersion !== installedVersion)
  if (needsCopy) {
    await mkdir(path.dirname(INSTALLED_APP), { recursive: true })
    await cp(BUNDLED_APP, INSTALLED_APP, { recursive: true, force: true })
    await chmod(INSTALLED_BIN, 0o755)
    try {
      await execFileAsync('xattr', ['-dr', 'com.apple.quarantine', INSTALLED_APP])
    } catch {}
  }
  return INSTALLED_BIN
}

/** CamShot 的可执行文件 → .app 包路径（open -n 需要的是包，不是二进制）。 */
function appBundle(binary) {
  if (binary.endsWith('.app')) return binary
  const parts = binary.split(path.sep)
  const index = parts.lastIndexOf('Contents')
  if (index > 0 && parts[index + 1] === 'MacOS') return parts.slice(0, index).join(path.sep)
  return binary
}

/** 等归档里出现一张比 since 新的、写完整的照片。 */
async function waitForShot(since, timeoutMs) {
  const root = ARCHIVE_MAC
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    await sleep(80)
    const [newest] = await freshShots(root, since)
    if (newest !== undefined && await settled(newest.file)) return newest.file
  }
  return null
}

/** 通过 LaunchServices 启一个新实例：TCC 一定算在 CamShot 自己头上，但拿不到 stdout。 */
async function launchViaOpen(bundle) {
  const startedAt = Date.now()
  const child = spawn('open', ['-n', '-a', bundle, '--args', '--shoot'], { stdio: ['ignore', 'pipe', 'pipe'] })
  let log = ''
  child.stdout.on('data', chunk => { log += String(chunk) })
  child.stderr.on('data', chunk => { log += String(chunk) })
  const file = await waitForShot(startedAt, 20000) // CamShot 自己最多 40s 就位 + 15s 重试，这里给 20s 足够
  return { file, log }
}

/**
 * 拍一张。
 *
 * macOS 只走 LaunchServices（open -n -a ... --args --shoot）：由 launchd 启动的 CamShot 在 TCC 里
 * 算它自己，相机授权正常；而宿主直接 spawn 子进程时 TCC 会把请求归因给 DeepSeek Harness，
 * 后者没有 camera entitlement，静默拒绝（40 秒后才打印 NOT-READY）。
 */
async function capture() {
  const binary = await ensureApp()
  const startedAt = Date.now()
  const viaOpen = await launchViaOpen(appBundle(binary))
  if (viaOpen.file !== null) return { file: viaOpen.file, ms: Date.now() - startedAt, how: 'open' }

  const sidecar = await readSidecar(ARCHIVE_MAC)
  if (sidecar.includes('没有相机权限')) throw new Error(CAMERA_DENIED)
  throw new Error('没能拍到照片（20 秒内归档没有新图）'
    + (sidecar === '' ? '：检查相机权限，或相机是否被其它程序占用' : '：' + sidecar))
}

async function readImage(file) {
  const ext = path.extname(file).toLowerCase()
  if (MIME[ext] !== undefined) {
    return { body: await readFile(file), type: MIME[ext], name: path.basename(file) }
  }
  // HEIC 等 Chromium 渲染不了的格式，转成 JPEG 再返回；转换产物放临时目录，别写进照片归档
  await mkdir(LIVE_DIR, { recursive: true, mode: 0o700 })
  const target = path.join(LIVE_DIR, 'convert-' + process.pid + '.jpg')
  try {
    await execFileAsync('sips', ['-s', 'format', 'jpeg', file, '--out', target])
    return { body: await readFile(target), type: 'image/jpeg', name: path.basename(file, ext) + '.jpg' }
  } finally {
    try { await unlink(target) } catch {}
  }
}

// =============================================================== 取景进程

let startingLocalLive = null

/** 同一时刻只允许一次启动，避免两个页签各开一个取景进程抢着写 live.jpg。 */
function startLive() {
  if (startingLocalLive === null) {
    startingLocalLive = doStartLive().finally(() => { startingLocalLive = null })
  }
  return startingLocalLive
}

/**
 * 启动原生取景：open -n CamShot.app --args --stream --live-dir <dir>
 * 已有一份新鲜的 live.jpg 且进程还活着就直接复用。
 */
async function doStartLive() {
  const binary = await ensureApp()
  const startedAt = Date.now()
  const existing = await liveFrame()
  const pid = await livePid()
  if (existing !== null && existing.ageMs < LIVE_FRESH_MS && alive(pid)) {
    return { reused: true, pid, ms: 0 }
  }
  // 旧进程还活着但画面已经断了：先收掉，别让两个实例同时写一个 live.jpg
  if (alive(pid)) await stopLive(true)
  await mkdir(LIVE_DIR, { recursive: true, mode: 0o700 })
  // 连旧画面和旧日志一起清掉：不然刚停掉的残帧会被当成「新进程已经出图」，
  // 上一次的 NOT-READY 日志也会误伤这一次启动
  for (const name of ['stop', 'stream.pid', 'live.jpg', 'stream.log']) {
    try { await unlink(path.join(LIVE_DIR, name)) } catch {}
  }
  const child = spawn('open', ['-n', '-a', appBundle(binary), '--args', '--stream', '--live-dir', LIVE_DIR], { stdio: 'ignore' })
  let spawnError = null
  child.on('error', error => { spawnError = error })
  const deadline = Date.now() + 10000
  while (Date.now() < deadline) {
    await sleep(150)
    const frame = await liveFrame()
    if (frame !== null && frame.mtimeMs >= startedAt - 1500) {
      return { reused: false, pid: await livePid(), ms: Date.now() - startedAt }
    }
    const log = await liveLog()
    if (log.includes('NOT-READY')) {
      throw new Error(log.includes('authorized=false') ? CAMERA_DENIED : '取景没启动起来：' + log)
    }
  }
  const reason = spawnError !== null ? 'open 没启动：' + spawnError.message : (await liveLog() || '没有日志')
  throw new Error('取景没启动起来（10 秒内没有画面）：' + reason)
}

async function stopLive(force = false) {
  const stoppedAt = Date.now()
  // 3 秒内还有别的页签在取帧，说明取景正被使用，别关
  if (!force && Date.now() - state.lastFrameAt < 3000) return { skipped: true, ms: 0 }
  await mkdir(LIVE_DIR, { recursive: true, mode: 0o700 })
  await writeFile(path.join(LIVE_DIR, 'stop'), String(Date.now()))
  const deadline = Date.now() + 3000
  let pid = await livePid()
  while (Date.now() < deadline) {
    await sleep(120)
    pid = await livePid()
    if (pid === null || !alive(pid)) break
  }
  let killed = false
  if (alive(pid)) {
    // 原生侧没理 stop 文件（卡死/被暂停）：兜底收掉，避免留下僵尸取景进程
    killed = true
    try { process.kill(pid, 'SIGTERM') } catch {}
    await sleep(500)
    if (alive(pid)) { try { process.kill(pid, 'SIGKILL') } catch {} }
    try { await unlink(path.join(LIVE_DIR, 'stream.pid')) } catch {}
  }
  try { await unlink(path.join(LIVE_DIR, 'stop')) } catch {}
  return { ms: Date.now() - stoppedAt, killed }
}

// ================================================================== 路由

async function handleShoot(req, res) {
  if (req.method !== 'POST' && req.method !== 'GET') {
    sendJson(res, 405, { error: '只支持 GET/POST' })
    return
  }
  if (state.busy) {
    sendJson(res, 429, { error: '上一张还在拍，稍等一下' })
    return
  }
  state.busy = true
  try {
    const { file, ms, how } = await capture()
    const image = await readImage(file)
    state.lastShot = { file, ms, how, at: new Date().toISOString() }
    state.lastError = null
    res.writeHead(200, {
      'content-type': image.type,
      'content-length': String(image.body.length),
      'cache-control': 'no-store',
      'x-camshot-source': encodeURIComponent(image.name),
      'x-camshot-ms': String(ms),
      'x-camshot-launch': how,
    })
    res.end(image.body)
  } catch (error) {
    state.lastError = errorMessage(error)
    sendJson(res, 500, { error: state.lastError })
  } finally {
    state.busy = false
  }
}

async function handleStatus(req, res) {
  const frame = await liveFrame()
  const pid = await livePid()
  const archive = ARCHIVE_MAC
  const app = await ensureApp().catch(() => resolveApp())
  sendJson(res, 200, {
    ok: true,
    app,
    archive,
    liveDir: LIVE_DIR,
    busy: state.busy,
    lastShot: state.lastShot,
    lastError: state.lastError,
    platform: 'darwin',
    live: {
      running: frame !== null && frame.ageMs < LIVE_FRESH_MS && alive(pid),
      pid: alive(pid) ? pid : null,
      ageMs: frame === null ? null : frame.ageMs,
    },
  })
}

async function handleLiveStart(req, res) {
  if (req.method !== 'POST' && req.method !== 'GET') {
    sendJson(res, 405, { error: '只支持 GET/POST' })
    return
  }
  try {
    const result = await startLive()
    sendJson(res, 200, { ok: true, ...result, dir: LIVE_DIR })
  } catch (error) {
    sendJson(res, 500, { error: errorMessage(error) })
  }
}

async function handleLiveFrame(req, res) {
  const frame = await liveFrame()
  if (frame === null) {
    sendJson(res, 503, { error: '还没有画面', dir: LIVE_DIR })
    return
  }
  if (frame.ageMs > LIVE_FRESH_MS) {
    sendJson(res, 503, { error: '画面断了（超过 3 秒没有新帧）', ageMs: frame.ageMs, dir: LIVE_DIR })
    return
  }
  state.lastFrameAt = Date.now()
  let body
  try {
    body = await readFile(LIVE_FILE)
  } catch {
    sendJson(res, 503, { error: '画面正被写入，稍后再取' })
    return
  }
  res.writeHead(200, {
    'content-type': 'image/jpeg',
    'content-length': String(body.length),
    'cache-control': 'no-store',
    'x-camshot-age': String(Math.max(0, Math.round(frame.ageMs))),
  })
  res.end(body)
}

async function handleLiveStop(req, res) {
  try {
    const result = await stopLive()
    sendJson(res, 200, { ok: true, ...result })
  } catch (error) {
    sendJson(res, 500, { error: errorMessage(error) })
  }
}

async function handleLiveStopForce(req, res) {
  try {
    sendJson(res, 200, { ok: true, ...(await stopLive(true)) })
  } catch (error) {
    sendJson(res, 500, { error: errorMessage(error) })
  }
}

export function apply(ctx) {
  const routes = [
    [SHOOT_PATH, handleShoot],
    [STATUS_PATH, handleStatus],
    [LIVE_START_PATH, handleLiveStart],
    [LIVE_FRAME_PATH, handleLiveFrame],
    [LIVE_STOP_PATH, handleLiveStop],
    [LIVE_STOP_FORCE_PATH, handleLiveStopForce],
  ]
  ctx.inject(['webServer'], webCtx => {
    for (const [route, handler] of routes) {
      webCtx.effect(() => webCtx.webServer.register({
        kind: 'exact',
        path: route,
        handler: (req, res) => {
          if (crossSite(req)) {
            sendJson(res, 403, { error: '只接受同源调用：跨站请求已被拒绝' })
            return
          }
          void handler(req, res)
        },
      }), 'camshot-harness: ' + route)
    }
  })
}
