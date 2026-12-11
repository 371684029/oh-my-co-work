/** Shared file size / icon helpers. One copy for chat, docs, and settings. */

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|svg|bmp|avif|ico)$/i

export function formatSize(n) {
  const b = Number(n) || 0
  if (b < 1024) return `${b} B`
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`
  return `${(b / 1024 / 1024).toFixed(1)} MB`
}

export function isImageAttachment(f) {
  const mime = String(f?.mime || '').toLowerCase()
  const name = String(f?.name || '')
  return mime.startsWith('image/') || IMAGE_EXT.test(name)
}

export function fileIcon(f) {
  const mime = String(f?.mime || '')
  const name = String(f?.name || '')
  if (isImageAttachment(f)) return '🖼'
  if (mime.includes('pdf') || /\.pdf$/i.test(name)) return '📄'
  if (/\.(zip|rar|7z|tar|gz)$/i.test(name)) return '📦'
  if (/\.(xlsx?|csv)$/i.test(name)) return '📊'
  if (/\.(docx?|txt|md)$/i.test(name)) return '📝'
  if (/\.(js|ts|py|json|vue|java|go)$/i.test(name)) return '💻'
  return '📎'
}
