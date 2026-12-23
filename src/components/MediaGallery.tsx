import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { loadStoredMedia } from '../mediaFiles'
import { useStore } from '../store'
import type { MediaItem, MediaOwner } from '../types'

export function MediaGallery({ ownerKind, ownerId }: { ownerKind: MediaOwner; ownerId: string }) {
  const { media, addMedia, removeMedia } = useStore()
  const items = media.filter((item) => item.ownerKind === ownerKind && item.ownerId === ownerId)
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [missing, setMissing] = useState<Record<string, boolean>>({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [view, setView] = useState<{ url: string; kind: MediaItem['kind']; owned: boolean } | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const key = items.map((item) => item.id).join('|')

  useEffect(() => {
    let cancel = false
    const created: string[] = []
    const images = items.filter((item) => item.kind === 'image')
    void (async () => {
      const next: Record<string, string> = {}
      const gone: Record<string, boolean> = {}
      for (const item of images) {
        try {
          const blob = await loadStoredMedia(item.id)
          if (cancel) return
          const url = URL.createObjectURL(blob)
          created.push(url)
          next[item.id] = url
        } catch {
          gone[item.id] = true
        }
      }
      if (cancel) {
        created.forEach((url) => URL.revokeObjectURL(url))
        return
      }
      setUrls(next)
      setMissing(gone)
    })()
    return () => {
      cancel = true
      created.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [key])

  useEffect(() => {
    if (!view) return
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      event.preventDefault()
      closeView()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [view])

  function closeView() {
    setView((current) => {
      if (current?.owned) URL.revokeObjectURL(current.url)
      return null
    })
  }

  async function addFiles(list: FileList | null) {
    if (!list?.length) return
    setBusy(true)
    setError('')
    const messages: string[] = []
    for (const file of Array.from(list)) {
      const message = await addMedia(ownerKind, ownerId, file)
      if (message) messages.push(message)
    }
    setBusy(false)
    setError(messages[0] ?? '')
    if (fileRef.current) fileRef.current.value = ''
  }

  async function openItem(item: MediaItem) {
    setError('')
    if (item.kind === 'image' && urls[item.id]) {
      setView({ url: urls[item.id], kind: 'image', owned: false })
      return
    }
    try {
      const blob = await loadStoredMedia(item.id)
      setView({ url: URL.createObjectURL(blob), kind: item.kind, owned: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não achei este arquivo.')
    }
  }

  return (
    <div className="media-block">
      <div className="row">
        <input
          ref={fileRef}
          type="file"
          accept="image/*,video/mp4,video/webm,video/quicktime"
          multiple
          hidden
          onChange={(event) => void addFiles(event.target.files)}
        />
        <button type="button" className="btn" data-write="" disabled={busy} onClick={() => fileRef.current?.click()}>
          {busy ? 'Guardando…' : 'Adicionar foto ou vídeo'}
        </button>
      </div>
      <p className="muted">Fotos são reduzidas. Vídeos MP4, WebM ou MOV de até 40 MB.</p>
      {items.length === 0 ? <p className="empty">Nenhuma foto ou vídeo ainda.</p> : null}
      <div className="media-grid">
        {items.map((item) => (
          <figure key={item.id}>
            <button type="button" className="media-tile" onClick={() => void openItem(item)}>
              {item.kind === 'image' && urls[item.id] ? <img src={urls[item.id]} alt="" /> : <span>{missing[item.id] ? 'Arquivo ausente' : item.kind === 'video' ? 'Vídeo' : '…'}</span>}
            </button>
            <button
              type="button"
              className="text-btn"
              data-write=""
              onClick={() => {
                if (!confirm('Remover este arquivo?')) return
                void removeMedia(item.id).then((message) => setError(message ?? ''))
              }}
            >
              Remover
            </button>
          </figure>
        ))}
      </div>
      {error ? <p className="warn">{error}</p> : null}
      {view
        ? createPortal(
            <div className="media-view" onMouseDown={closeView}>
              <div onMouseDown={(event) => event.stopPropagation()}>
                {view.kind === 'video' ? <video src={view.url} controls autoPlay /> : <img src={view.url} alt="" />}
                <button type="button" className="btn" onClick={closeView}>Fechar</button>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  )
}
