/**
 * 宿主侧共用的底层约定：live 目录、取景进程探活、归档扫描、JSON 回复。
 *
 * 只放和平台无关的逻辑。原生采集进程是 CamShot.app，约定的文件名、新鲜度阈值、
 * HTTP 语义都在这里定死，页内插件只认一套。
 */
import { lstat, readdir, readFile, stat } from 'node:fs/promises'
import path from 'node:path'

export const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

/** 超过这个时间没有新帧，就算「画面断了」。 */
export const LIVE_FRESH_MS = 3000

export const LIVE_DIR = process.env.CAMSHOT_LIVE_DIR || '/tmp/camshot-harness-live'
export const LIVE_FILE = path.join(LIVE_DIR, 'live.jpg')
export const STOP_FILE = path.join(LIVE_DIR, 'stop')
export const PID_FILE = path.join(LIVE_DIR, 'stream.pid')
export const LOG_FILE = path.join(LIVE_DIR, 'stream.log')

export const IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png', '.heic', '.heif', '.tiff'])

export const MIME = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.tiff': 'image/tiff',
}

export const CAMERA_DENIED = 'CamShot 没有相机权限：系统设置 → 隐私与安全性 → 相机，勾选 CamShot（再重开 CamShot）'

/** 归档里比 since 新的图片，最新在前。 */
export async function freshShots(root, since) {
  let days = []
  try {
    days = await readdir(root, { withFileTypes: true })
  } catch {
    return []
  }
  const found = []
  for (const day of days) {
    if (!day.isDirectory()) continue
    const dir = path.join(root, day.name)
    let names = []
    try {
      names = await readdir(dir, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of names) {
      if (!entry.isFile()) continue
      const ext = path.extname(entry.name).toLowerCase()
      if (!IMAGE_EXT.has(ext)) continue
      const file = path.join(dir, entry.name)
      let info
      try {
        info = await stat(file)
      } catch {
        continue
      }
      if (info.mtimeMs < since || info.size < 1024) continue
      found.push({ file, mtimeMs: info.mtimeMs, size: info.size })
    }
  }
  found.sort((a, b) => b.mtimeMs - a.mtimeMs)
  return found
}

/** 判断文件是否写完整：JPEG 看结尾的 FFD9，其它格式退回「连读两次大小一致」。 */
export async function settled(file) {
  try {
    const info = await stat(file)
    if (info.size <= 1024) return false
    const body = await readFile(file)
    if (body.length !== info.size) return false
    if (body.length >= 2 && body[body.length - 2] === 0xff && body[body.length - 1] === 0xd9) return true
    await sleep(60)
    return (await stat(file)).size === info.size
  } catch {
    return false
  }
}

/** live.jpg 的存在性、大小和新鲜度。 */
export async function liveFrame() {
  try {
    const info = await lstat(LIVE_FILE)
    if (!info.isFile()) return null
    return { file: LIVE_FILE, size: info.size, ageMs: Date.now() - info.mtimeMs, mtimeMs: info.mtimeMs }
  } catch {
    return null
  }
}

export async function livePid() {
  try {
    const text = await readFile(PID_FILE, 'utf8')
    const pid = Number.parseInt(text.trim(), 10)
    return Number.isFinite(pid) ? pid : null
  } catch {
    return null
  }
}

export function alive(pid) {
  if (!Number.isFinite(pid)) return false
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

export async function liveLog() {
  try {
    const text = await readFile(LOG_FILE, 'utf8')
    return text.trim().split('\n').slice(-4).join(' / ')
  } catch {
    return ''
  }
}

/** 采集进程每次结束时写的自述，用来在失败时把真实原因带给前端。 */
export async function readSidecar(root) {
  try {
    const text = await readFile(path.join(root, 'last-shoot.log'), 'utf8')
    return text.trim()
  } catch {
    return ''
  }
}

export function sendJson(res, status, payload) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8')
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': String(body.length),
    'cache-control': 'no-store',
  })
  res.end(body)
}

/**
 * 只接受同源调用。
 *
 * 路由挂在 DSH 自己的 HTTP 端口上，浏览器里任何一个网页都能往 127.0.0.1 发请求（没有 CORS 预检的
 * 简单请求照样到达），相机这种有副作用的接口不能只指望「端口不好猜」。
 * 判定用 Sec-Fetch-Site：same-origin 放行，cross-site 和 same-site（别的本地端口）拒绝。
 * 头不存在时放行（curl、旧客户端、页面卸载时的 sendBeacon 可能不带），避免误伤本地调试。
 */
export function crossSite(req) {
  const headers = req?.headers ?? {}
  const site = headers['sec-fetch-site']
  if (site === 'cross-site' || site === 'same-site') return true
  const origin = headers.origin
  if (typeof origin === 'string' && origin !== '') {
    const host = headers.host
    if (typeof host !== 'string' || host === '') return true
    try {
      return new URL(origin).host !== host
    } catch {
      return true
    }
  }
  return false
}

export function errorMessage(error) {
  return String(error && error.message ? error.message : error)
}
