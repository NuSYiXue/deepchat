import { useEffect, useState } from 'react'
import { getFileViewType, isImage } from '../../services/attachments.js'
import { loadFile } from '../../services/chat/db.js'

const createViewUrl = (original: Blob, type: string) => {
  // 扩展名推不出类型时（例如无扩展名的文件），回退到原件自带的 MIME
  const blob = original.slice(0, original.size, type || original.type || 'application/octet-stream')
  if (type !== 'image/svg+xml') {
    return URL.createObjectURL(blob)
  }
  // SVG 缩略图用 data: 地址，单独打开图片时也与应用隔离。
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

/**
 * 草稿传 File；已发送的附件传文件 ID，同时可带上内存原件。
 *
 * 带上原件（local）很重要：发送后消息会立刻进 UI 并开始渲染，而「把原件
 * POST 到 /api/files/:id」是异步的。此时按 ID 去 GET 必然 404，useFileView
 * 就会退化成文件卡片，直到刷新才恢复。直接在内存里有原件时就不该发这个请求。
 */
export const useFileView = (source: File | string, name: string, local?: Blob) => {
  const type = getFileViewType(name)
  const [state, setState] = useState<{ source: File | string; type: string; url: string | null }>()
  useEffect(() => {
    let active = true
    const original =
      local ?? (typeof source === 'string' ? loadFile(source) : Promise.resolve(source))
    const pending = Promise.resolve(original)
      .then((blob) => (active && blob ? createViewUrl(blob, type) : null))
      .catch(() => null)
    void pending.then((url) => {
      if (active) {
        setState({ source, type, url })
      }
    })
    return () => {
      active = false
      void pending.then((url) => {
        if (url?.startsWith('blob:')) {
          URL.revokeObjectURL(url)
        }
      })
    }
  }, [source, type, local])

  const url = state?.source === source && state.type === type ? state.url : undefined
  const image = isImage(type)
  const openInTab = type === 'application/pdf' || (image && type !== 'image/svg+xml')
  const action = openInTab ? { target: '_blank', rel: 'noreferrer' } : { download: name }
  return { url, image, link: url ? { href: url, ...action } : undefined }
}
