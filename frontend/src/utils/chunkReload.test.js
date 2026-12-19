import test from 'node:test'
import assert from 'node:assert/strict'

import { isChunkLoadError, reloadOnceForStaleChunk } from './chunkReload.js'

test('recognizes stale chunk load errors', () => {
  assert.equal(
    isChunkLoadError(new Error('Failed to fetch dynamically imported module: http://x/assets/DashboardPage-abc.js')),
    true,
  )
  assert.equal(isChunkLoadError(new Error('Importing a module script failed.')), true)
  assert.equal(isChunkLoadError(new Error('Loading chunk 12 failed.')), true)
  assert.equal(isChunkLoadError(new Error('ChunkLoadError: Loading CSS chunk failed')), true)
  assert.equal(isChunkLoadError(new Error('Network Error')), false)
  assert.equal(isChunkLoadError(null), false)
})

function createStorage() {
  const map = new Map()
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
  }
}

test('reloads once to the target url and then guards against a reload loop', () => {
  const storage = createStorage()
  const navigated = []
  const navigate = (url) => navigated.push(url)

  assert.equal(reloadOnceForStaleChunk({ target: '/app/dashboard', now: 1000, storage, navigate }), true)
  assert.deepEqual(navigated, ['/app/dashboard'])

  // 10 秒内再次失败不再刷新
  assert.equal(reloadOnceForStaleChunk({ target: '/app/dashboard', now: 5000, storage, navigate }), false)
  assert.deepEqual(navigated, ['/app/dashboard'])

  // 超过窗口后允许再刷新
  assert.equal(reloadOnceForStaleChunk({ target: '/app/stock', now: 12000, storage, navigate }), true)
  assert.deepEqual(navigated, ['/app/dashboard', '/app/stock'])
})

test('falls back to the current url when no target is given', () => {
  const navigated = []
  reloadOnceForStaleChunk({
    storage: createStorage(),
    navigate: (url) => navigated.push(url),
    fallbackUrl: 'http://localhost/app/programs',
  })

  assert.deepEqual(navigated, ['http://localhost/app/programs'])
})
