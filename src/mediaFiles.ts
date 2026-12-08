import { getSupabase } from './supabase'
import type { MediaItem, MediaOwner } from './types'

let businessOf = () => ''

export function bindMediaBusiness(fn: () => string) {
  businessOf = fn
}

const IMAGE_MAX = 15 * 1024 * 1024
const VIDEO_MAX = 40 * 1024 * 1024
const EDGE = 1600
const BUCKET = 'salon-media'
const OWNERS = new Set<MediaOwner>(['client', 'appointment', 'service', 'product'])

export function mediaRows(value: unknown): MediaItem[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object') return []
    const row = item as Partial<MediaItem>
    if (!row.id || !row.ownerId || !OWNERS.has(row.ownerKind as MediaOwner)) return []
    if (row.kind !== 'image' && row.kind !== 'video') return []
    return [{
      id: String(row.id),
      ownerKind: row.ownerKind as MediaOwner,
      ownerId: String(row.ownerId),
      kind: row.kind,
      name: String(row.name ?? ''),
      mime: String(row.mime ?? ''),
      createdAt: String(row.createdAt ?? ''),
    }]
  })
}

export async function prepareMedia(file: File) {
  const name = (file.name || (file.type.startsWith('video/') ? 'vídeo' : 'foto')).slice(0, 120)
  if (file.type.startsWith('video/')) {
    if (!['video/mp4', 'video/webm', 'video/quicktime'].includes(file.type)) {
      throw new Error('Use um vídeo MP4, WebM ou MOV.')
    }
    if (file.size > VIDEO_MAX) throw new Error('O vídeo passa de 40 MB.')
    return { blob: file, mime: file.type, kind: 'video' as const, name }
  }
  if (!file.type.startsWith('image/')) throw new Error('Escolha uma foto ou um vídeo.')
  if (file.size > IMAGE_MAX) throw new Error('A foto passa de 15 MB.')
  if (file.type === 'image/gif' && file.size <= 4 * 1024 * 1024) {
    return { blob: file, mime: 'image/gif', kind: 'image' as const, name }
  }
  const blob = await shrinkImage(file)
  return { blob, mime: blob.type || 'image/jpeg', kind: 'image' as const, name }
}

function shrinkImage(file: File) {
  return new Promise<Blob>((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const image = new Image()
    image.onload = () => {
      URL.revokeObjectURL(url)
      if (!image.width || !image.height) {
        reject(new Error('Não consegui ler essa foto.'))
        return
      }
      const scale = Math.min(1, EDGE / Math.max(image.width, image.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(image.width * scale))
      canvas.height = Math.max(1, Math.round(image.height * scale))
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        reject(new Error('Não consegui ler essa foto.'))
        return
      }
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data
      let transparent = false
      for (let index = 3; index < pixels.length; index += 32) {
        if (pixels[index] < 250) {
          transparent = true
          break
        }
      }
      const png = canvas.toDataURL('image/png')
      if (transparent && png.length < 1_500_000) {
        resolve(dataUrlToBlob(png))
        return
      }
      ctx.globalCompositeOperation = 'destination-over'
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      resolve(dataUrlToBlob(canvas.toDataURL('image/jpeg', 0.85)))
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Não consegui ler essa foto.'))
    }
    image.src = url
  })
}

function dataUrlToBlob(dataUrl: string) {
  const [header, body] = dataUrl.split(',')
  const mime = header.match(/data:(.*?);/)?.[1] || 'image/jpeg'
  const binary = atob(body)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return new Blob([bytes], { type: mime })
}

function openDb() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('frexa.media', 1)
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains('files')) request.result.createObjectStore('files')
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Não consegui abrir os arquivos deste computador.'))
  })
}

function idb<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>) {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction('files', mode)
        const request = run(tx.objectStore('files'))
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error ?? new Error('Não consegui guardar o arquivo neste computador.'))
        tx.oncomplete = () => db.close()
        tx.onerror = () => db.close()
      }),
  )
}

export async function saveStoredMedia(id: string, blob: Blob, mime: string) {
  const supabase = getSupabase()
  const businessId = businessOf()
  if (supabase && businessId) {
    const { error } = await supabase.storage.from(BUCKET).upload(`${businessId}/${id}`, blob, { contentType: mime, upsert: true })
    if (error) throw new Error(error.message)
    return
  }
  await idb('readwrite', (store) => store.put(blob, id))
}

export async function loadStoredMedia(id: string) {
  const supabase = getSupabase()
  const businessId = businessOf()
  if (supabase && businessId) {
    const { data, error } = await supabase.storage.from(BUCKET).download(`${businessId}/${id}`)
    if (error || !data) throw new Error('Não achei este arquivo.')
    return data
  }
  const blob = await idb<Blob | undefined>('readonly', (store) => store.get(id))
  if (!blob) throw new Error('Não achei este arquivo.')
  return blob
}

export async function deleteStoredMedia(id: string) {
  const supabase = getSupabase()
  const businessId = businessOf()
  if (supabase && businessId) {
    await supabase.storage.from(BUCKET).remove([`${businessId}/${id}`])
    return
  }
  await idb('readwrite', (store) => store.delete(id))
}
