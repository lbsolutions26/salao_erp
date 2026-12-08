import { useEffect, type ReactNode } from 'react'
import { Icon } from './Icon'

export function Drawer({
  title,
  onClose,
  children,
  footer,
  wide = false,
  closeOnEscape = true,
}: {
  title: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  wide?: boolean
  closeOnEscape?: boolean
}) {
  useEffect(() => {
    if (!closeOnEscape) return
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, closeOnEscape])

  return (
    <div className={wide ? 'drawer-back front' : 'drawer-back'} onMouseDown={onClose}>
      <aside className={wide ? 'drawer wide' : 'drawer'} role="dialog" aria-label={title} onMouseDown={(e) => e.stopPropagation()}>
        <header className="drawer-head">
          <h2>{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar">
            <Icon name="close" />
          </button>
        </header>
        <div className="drawer-body">{children}</div>
        {footer ? <footer className="drawer-foot">{footer}</footer> : null}
      </aside>
    </div>
  )
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  )
}
