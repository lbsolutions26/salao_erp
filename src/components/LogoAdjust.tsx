import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from './Icon'
import { useStore } from '../store'
import { clampPan, exportFramedLogo, LOGO_SIZE, LOGO_ZOOM_MIN, logoFitZoom, logoZoomMax, paintLogo, type LogoPlacement, type LogoSource } from '../logo'

export function LogoAdjust({
  image,
  onCancel,
  onConfirm,
}: {
  image: LogoSource
  onCancel: () => void
  onConfirm: (logo: string) => void
}) {
  const { readOnly } = useStore()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number; panX: number; panY: number; zoom: number } | null>(null)
  const maxZoom = logoZoomMax(image)
  const [placement, setPlacement] = useState<LogoPlacement>(() => ({ zoom: logoFitZoom(image), panX: 0, panY: 0 }))
  const [error, setError] = useState('')

  useLayoutEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    if (canvas.width !== LOGO_SIZE || canvas.height !== LOGO_SIZE) {
      canvas.width = LOGO_SIZE
      canvas.height = LOGO_SIZE
    }
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    paintLogo(ctx, image, placement)
  }, [image, placement])

  useEffect(() => {
    dialogRef.current?.focus()
    const root = document.getElementById('root')
    if (root) root.inert = true
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      if (root) root.inert = false
      document.body.style.overflow = previous
    }
  }, [])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel])

  function onZoom(zoom: number) {
    setPlacement((current) => ({ zoom, ...clampPan(image, zoom, current.panX, current.panY) }))
  }

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { x: e.clientX, y: e.clientY, panX: placement.panX, panY: placement.panY, zoom: placement.zoom }
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const start = drag.current
    const rect = canvasRef.current?.getBoundingClientRect()
    if (!start || !rect?.width || !rect.height) return
    const next = clampPan(
      image,
      start.zoom,
      start.panX + (e.clientX - start.x) / rect.width,
      start.panY + (e.clientY - start.y) / rect.height,
    )
    setPlacement({ zoom: start.zoom, ...next })
  }

  function endDrag(e: PointerEvent<HTMLDivElement>) {
    drag.current = null
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
  }

  function confirm() {
    try {
      onConfirm(exportFramedLogo(image, placement))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não consegui usar essa imagem.')
    }
  }

  return createPortal(
    <div className="logo-editor-back">
      <div
        ref={dialogRef}
        className="logo-editor"
        role="dialog"
        aria-modal="true"
        aria-labelledby="logo-editor-title"
        tabIndex={-1}
      >
        <header>
          <h2 id="logo-editor-title">Ajustar logo</h2>
          <button type="button" className="icon-btn" onClick={onCancel} aria-label="Fechar">
            <Icon name="close" />
          </button>
        </header>
        <p className="muted">Arraste a imagem para posicionar. O tamanho muda a escala. Este quadrado é o logo que aparece no salão.</p>
        <div
          className="logo-frame"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          <canvas ref={canvasRef} aria-label="Pré-visualização do logo" />
        </div>
        <label className="field">
          <span>Tamanho</span>
          <input
            type="range"
            min={LOGO_ZOOM_MIN}
            max={maxZoom}
            step={0.01}
            value={placement.zoom}
            aria-label="Tamanho do logo"
            onChange={(e) => onZoom(Number(e.target.value))}
          />
        </label>
        {error ? <p className="warn">{error}</p> : null}
        <div className="row">
          {readOnly ? null : <button type="button" className="btn primary" onClick={confirm}>Salvar logo</button>}
          <button type="button" className="btn" onClick={onCancel}>Cancelar</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
