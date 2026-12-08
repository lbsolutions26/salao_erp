import { useState, type FormEvent } from 'react'
import { nameFromEmail } from '../format'
import { useStore } from '../store'

function authLinkMessage() {
  const raw = location.hash.startsWith('#') ? location.hash.slice(1) : ''
  if (!raw.includes('error=')) return ''
  const params = new URLSearchParams(raw)
  const code = params.get('error_code') || ''
  history.replaceState(null, '', `${location.pathname}${location.search}`)
  window.dispatchEvent(new Event('hashchange'))
  if (code === 'otp_expired') return 'Este link expirou ou já foi usado. Peça um novo e-mail.'
  return 'Não foi possível confirmar o e-mail. Peça um novo e-mail.'
}

export function Login() {
  const { login, business, usingSupabase, sendEmailCode, confirmEmailCode } = useStore()
  const mark = business.name.trim().charAt(0).toLocaleUpperCase('pt-BR') || 'F'
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [sent, setSent] = useState('')
  const [error, setError] = useState(authLinkMessage)

  async function send(e: FormEvent) {
    e.preventDefault()
    const next = email.trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next)) {
      setError('Digite um e-mail válido.')
      return
    }
    setError('')
    if (usingSupabase) {
      const message = await sendEmailCode(next)
      if (message) {
        setError(message)
        return
      }
      setSent('email')
      return
    }
    setSent(String(Math.floor(100000 + Math.random() * 900000)))
  }

  async function enter(value: string) {
    if (usingSupabase) {
      const message = await confirmEmailCode(email.trim().toLowerCase(), value)
      if (message) {
        setError(message)
        setCode('')
        return
      }
      location.hash = '#agenda'
      return
    }
    if (value !== sent) {
      setError('Código incorreto.')
      setCode('')
      return
    }
    login(email.trim().toLowerCase(), nameFromEmail(email))
    location.hash = '#agenda'
  }

  return (
    <main className="login">
      <form className="login-card" onSubmit={sent ? (e) => { e.preventDefault(); enter(code) } : send}>
        <span className="mark">{mark}</span>
        <div className="name-lockup">
          <h1>{business.name}</h1>
          <p className="product-name">Frexa</p>
        </div>
        <p>Entre com o e-mail do salão. Sem senha.</p>
        {sent ? (
          <>
            <p className="code-hint">
              {usingSupabase
                ? 'Enviamos um e-mail de confirmação. Abra o link. Se vier um código de 6 números, digite aqui.'
                : <>Este Frexa está no seu computador e ainda não envia e-mail. Seu código é <strong>{sent}</strong>.</>}
            </p>
            <label className="field">
              <span>Código</span>
              <input
                inputMode="numeric"
                autoComplete="one-time-code"
                value={code}
                placeholder="6 dígitos"
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, '').slice(0, 6)
                  setCode(digits)
                  setError('')
                  if (digits.length === 6) enter(digits)
                }}
              />
            </label>
            {error ? <p className="warn">{error}</p> : null}
            <button type="submit" className="btn primary wide">Entrar</button>
            <button type="button" className="btn ghost wide" onClick={() => { setSent(''); setCode(''); setError('') }}>
              Usar outro e-mail
            </button>
          </>
        ) : (
          <>
            <label className="field">
              <span>E-mail</span>
              <input type="email" autoFocus value={email} placeholder="voce@salao.com" onChange={(e) => setEmail(e.target.value)} />
            </label>
            {error ? <p className="warn">{error}</p> : null}
            <button type="submit" className="btn primary wide">Continuar</button>
          </>
        )}
        <a className="quiet" href="#agendar">Agendar como cliente</a>
      </form>
    </main>
  )
}
