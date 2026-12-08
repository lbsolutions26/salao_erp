import { useEffect, useRef, useState, type PointerEvent as PointerEvt } from 'react'

export function SignaturePad({ onChange }: { onChange: (dataUrl: string) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const drawing = useRef(false)
  const ink = useRef(false)
  const last = useRef({ x: 0, y: 0 })
  const [empty, setEmpty] = useState(true)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const frame = requestAnimationFrame(() => {
      const ratio = Math.max(1, window.devicePixelRatio || 1)
      const rect = canvas.getBoundingClientRect()
      canvas.width = Math.max(1, Math.floor(rect.width * ratio))
      canvas.height = Math.max(1, Math.floor(rect.height * ratio))
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      ctx.lineWidth = 2.2
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.strokeStyle = '#1c1917'
      ctx.fillStyle = '#1c1917'
    })
    return () => cancelAnimationFrame(frame)
  }, [])

  function point(e: PointerEvt<HTMLCanvasElement>) {
    const rect = e.currentTarget.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }

  function down(e: PointerEvt<HTMLCanvasElement>) {
    e.preventDefault()
    const ctx = e.currentTarget.getContext('2d')
    if (!ctx) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drawing.current = true
    ink.current = true
    setEmpty(false)
    const next = point(e)
    last.current = next
    ctx.beginPath()
    ctx.arc(next.x, next.y, 0.9, 0, Math.PI * 2)
    ctx.fill()
  }

  function move(e: PointerEvt<HTMLCanvasElement>) {
    if (!drawing.current) return
    const ctx = e.currentTarget.getContext('2d')
    if (!ctx) return
    const next = point(e)
    ctx.beginPath()
    ctx.moveTo(last.current.x, last.current.y)
    ctx.lineTo(next.x, next.y)
    ctx.stroke()
    last.current = next
  }

  function up(e: PointerEvt<HTMLCanvasElement>) {
    if (!drawing.current) return
    drawing.current = false
    if (!ink.current) return
    setEmpty(false)
    onChange(e.currentTarget.toDataURL('image/png'))
  }

  function clear() {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.restore()
    ink.current = false
    setEmpty(true)
    onChange('')
  }

  return (
    <div className="sign-box">
      <canvas
        ref={canvasRef}
        className="sign-pad"
        aria-label="Assinatura"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      />
      {empty ? <span className="sign-hint">Assine aqui com o dedo ou o mouse</span> : null}
      <button type="button" className="text-btn" onClick={clear}>
        Limpar
      </button>
    </div>
  )
}
