const CHUNK_LOAD_ERROR_PATTERN =
  /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Loading chunk [\w-]+ failed|ChunkLoadError|Unable to preload CSS/i

/** 判断错误是否来自懒加载 chunk 失效（例如部署后旧的带 hash chunk 已被替换）。 */
export function isChunkLoadError(error) {
  const message = String(error?.message || error || '')
  return CHUNK_LOAD_ERROR_PATTERN.test(message)
}

const RELOAD_GUARD_KEY = 'app:chunk-reload-at'
const RELOAD_GUARD_WINDOW_MS = 10_000

function defaultStorage() {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null
  } catch {
    return null
  }
}

/**
 * 旧 chunk 404 时整页刷新到目标地址，让浏览器拿到新的 index.html 与 chunk 文件名。
 * 10 秒内只刷新一次，避免刷新循环。
 */
export function reloadOnceForStaleChunk({
  target,
  now = Date.now(),
  storage = defaultStorage(),
  navigate = (url) => window.location.assign(url),
  fallbackUrl = typeof window !== 'undefined' ? window.location.href : '',
} = {}) {
  const url = target || fallbackUrl
  try {
    const lastReloadAt = Number(storage?.getItem(RELOAD_GUARD_KEY) || 0)
    if (lastReloadAt && now - lastReloadAt < RELOAD_GUARD_WINDOW_MS) {
      return false
    }
    storage?.setItem(RELOAD_GUARD_KEY, String(now))
  } catch {
    // sessionStorage 不可用（隐私模式等）时仍然尝试刷新一次。
  }
  navigate(url)
  return true
}
