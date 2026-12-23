import { useState, type FormEvent } from 'react'
import { BrandSignature } from '../components/BrandMark'
import { LogoMark } from '../components/LogoMark'
import { nameFromEmail } from '../format'
import { useStore } from '../store'

type Mode = 'enter' | 'create' | 'forgot'

function authLinkMessage() {
  const raw = location.hash.startsWith('#') ? location.hash.slice(1) : ''
  if (!raw.includes('error=')) return ''
  history.replaceState(null, '', `${location.pathname}${location.search}`)
  window.dispatchEvent(new Event('hashchange'))
  return 'Esse link de e-mail não abre mais o salão. Entre com e-mail e senha.'
}

function emailOk(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
}

export function Login() {
  const { login, business, usingSupabase, signInWithPassword, signUpWithPassword, requestPasswordReset } = useStore()
  const [mode, setMode] = useState<Mode>('enter')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState(authLinkMessage)
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  function switchMode(next: Mode) {
    setMode(next)
    setError('')
    setNotice('')
    setPassword('')
    setAgain('')
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    const next = email.trim().toLowerCase()
    if (!emailOk(next)) {
      setError('Digite um e-mail válido.')
      return
    }
    if (mode !== 'forgot' && password.length < 6) {
      setError('A senha precisa de pelo menos 6 caracteres.')
      return
    }
    if (mode === 'create' && password !== again) {
      setError('As senhas não coincidem.')
      return
    }
    setError('')
    setNotice('')
    if (!usingSupabase) {
      login(next, nameFromEmail(next))
      location.hash = '#agenda'
      return
    }
    setBusy(true)
    if (mode === 'forgot') {
      const message = await requestPasswordReset(next)
      setBusy(false)
      if (message) setError(message)
      else setNotice('Enviamos um link para você escolher a senha. Abra o e-mail. Isso só acontece quando você pede.')
      return
    }
    if (mode === 'create') {
      const result = await signUpWithPassword(next, password, code)
      setBusy(false)
      if (result.error) {
        setError(result.error)
        return
      }
      if (result.needsEmailConfirm) {
        setNotice('Conta criada. Confirme o e-mail e depois entre com a senha. Esse e-mail só é necessário nesta primeira vez.')
        setMode('enter')
        setPassword('')
        setAgain('')
        return
      }
      location.hash = '#agenda'
      return
    }
    const message = await signInWithPassword(next, password)
    setBusy(false)
    if (message) setError(message)
    else location.hash = '#agenda'
  }

  const title = mode === 'create' ? 'Crie seu acesso com e-mail e senha.' : mode === 'forgot' ? 'Informe o e-mail da conta para escolher uma senha.' : 'Entre com o e-mail e a senha do salão.'
  const action = mode === 'create' ? 'Criar conta' : mode === 'forgot' ? 'Enviar link' : 'Entrar'
  const pending = mode === 'create' ? 'Criando…' : mode === 'forgot' ? 'Enviando…' : 'Entrando…'

  return (
    <main className="login">
      <form className="login-card" onSubmit={submit}>
        <LogoMark name={business.name} logo={business.logo} />
        <div className="name-lockup">
          <h1>{business.name}</h1>
          <BrandSignature />
        </div>
        <p>{title}</p>
        <label className="field">
          <span>E-mail</span>
          <input type="email" autoFocus autoComplete="username" value={email} placeholder="voce@salao.com" onChange={(e) => setEmail(e.target.value)} />
        </label>
        {mode === 'forgot' ? null : (
          <label className="field">
            <span>Senha</span>
            <input type="password" autoComplete={mode === 'create' ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
        )}
        {mode === 'create' ? (
          <label className="field">
            <span>Repita a senha</span>
            <input type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
          </label>
        ) : null}
        {usingSupabase && mode === 'create' ? (
          <label className="field">
            <span>Código de convite do teste</span>
            <input value={code} autoComplete="off" placeholder="XXXX-XXXX" onChange={(e) => setCode(e.target.value)} />
          </label>
        ) : null}
        {notice ? <p className="code-hint">{notice}</p> : null}
        {error ? <p className="warn">{error}</p> : null}
        <button type="submit" className="btn primary wide" disabled={busy}>{busy ? pending : action}</button>
        {usingSupabase ? (
          <div className="login-links">
            {mode === 'enter' ? (
              <>
                <button type="button" onClick={() => switchMode('create')}>Criar conta</button>
                <button type="button" onClick={() => switchMode('forgot')}>Esqueci a senha</button>
              </>
            ) : (
              <button type="button" onClick={() => switchMode('enter')}>Já tenho senha</button>
            )}
          </div>
        ) : null}
        {usingSupabase && mode === 'enter' ? (
          <p className="quiet">Se você entrava só com o link do e-mail, use Esqueci a senha uma vez para criar a senha.</p>
        ) : null}
        {usingSupabase && mode === 'create' ? (
          <p className="quiet">Se você foi convidado para a equipe, deixe o código em branco e use o e-mail do convite.</p>
        ) : null}
        <a className="quiet" href="#agendar">Agendar como cliente</a>
      </form>
    </main>
  )
}

export function SetPassword() {
  const { business, setPassword } = useStore()
  const [password, setPass] = useState('')
  const [again, setAgain] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (password.length < 6) {
      setError('A senha precisa de pelo menos 6 caracteres.')
      return
    }
    if (password !== again) {
      setError('As senhas não coincidem.')
      return
    }
    setError('')
    setBusy(true)
    const message = await setPassword(password)
    setBusy(false)
    if (message) setError(message)
    else location.hash = '#agenda'
  }

  return (
    <main className="login">
      <form className="login-card" onSubmit={submit}>
        <LogoMark name={business.name} logo={business.logo} />
        <div className="name-lockup">
          <h1>{business.name}</h1>
          <BrandSignature />
        </div>
        <p>Escolha a senha desta conta. Depois disso, entre com e-mail e senha.</p>
        <label className="field">
          <span>Nova senha</span>
          <input type="password" autoFocus autoComplete="new-password" value={password} onChange={(e) => setPass(e.target.value)} />
        </label>
        <label className="field">
          <span>Repita a senha</span>
          <input type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
        </label>
        {error ? <p className="warn">{error}</p> : null}
        <button type="submit" className="btn primary wide" disabled={busy}>{busy ? 'Salvando…' : 'Salvar senha'}</button>
      </form>
    </main>
  )
}
