/** Cache authenticated file bytes as object URLs for <img> preview. */

import { fetchAuthedBlob } from '../api.js'

const cache = new Map()

export function authedObjectUrl(url) {
  if (!url) return Promise.resolve('')
  if (!cache.has(url)) {
    const pending = fetchAuthedBlob(url)
      .then((blob) => URL.createObjectURL(blob))
      .catch((err) => {
        cache.delete(url)
        throw err
      })
    cache.set(url, pending)
  }
  return cache.get(url)
}
