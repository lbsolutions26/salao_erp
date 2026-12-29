import { useRef, useState } from 'react'
import { LogoAdjust } from '../components/LogoAdjust'
import { LogoMark } from '../components/LogoMark'
import { accessRoleLabel, fmtMin } from '../format'
import { loadLogoFile, type LogoSource } from '../logo'
import { clearSupabaseConfig, saveSupabaseConfig } from '../supabase'
import { useStore } from '../store'
import { WhatsappSettings } from '../components/WhatsappSettings'
import { showsSupabaseDevSections, slugOk } from '../trial'

export function Settings() {
  const { business, session, setBusiness, setSessionName, restoreDemo, startBlank, logout, usingSupabase, supabaseUrl, readOnly, changePassword } = useStore()
  const [name, setName] = useState(business.name)
  const [logo, setLogo] = useState(business.logo)
  const [phone, setPhone] = useState(business.phone)
  const [city, setCity] = useState(business.city)
  const [whatsapp, setWhatsapp] = useState(business.contactWhatsapp)
  const [slug, setSlug] = useState(business.slug)
  const [openMin, setOpenMin] = useState(business.openMin)
  const [closeMin, setCloseMin] = useState(business.closeMin)
  const [userName, setUserName] = useState(session?.name ?? '')
  const [currentPassword, setCurrentPassword] = useState('')
  const [nextPassword, setNextPassword] = useState('')
  const [passwordNotice, setPasswordNotice] = useState('')
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')
  const [sbUrl, setSbUrl] = useState(supabaseUrl ?? '')
  const [sbKey, setSbKey] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const [adjust, setAdjust] = useState<LogoSource | null>(null)
  const hours = Array.from({ length: 18 }, (_, index) => (index + 6) * 60)

  async function pickLogo(file: File | undefined) {
    if (!file) return
    setError('')
    try {
      setAdjust(await loadLogoFile(file))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não consegui usar essa imagem.')
    } finally {
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  function clearLogo() {
    setLogo('')
    setBusiness({ logo: '' })
  }

  function save() {
    if (closeMin <= openMin) {
      setError('O fechamento precisa ser depois da abertura.')
      return
    }
    const nextSlug = slug.trim().toLowerCase()
    if (usingSupabase && nextSlug && !slugOk(nextSlug)) {
      setError('O endereço público usa letras minúsculas, números e hífen, com pelo menos 3 caracteres.')
      return
    }
    setError('')
    setBusiness({
      name: name.trim() || 'Meu salão',
      phone: phone.trim(),
      city: city.trim(),
      contactWhatsapp: whatsapp.trim(),
      slug: nextSlug,
      openMin,
      closeMin,
      logo,
    })
    if (userName.trim()) setSessionName(userName.trim())
  }

  const publicHash = !usingSupabase ? '#agendar' : business.slug ? `#agendar/${business.slug}` : ''
  const showSupabaseDev = showsSupabaseDevSections(session?.email, business.slug)

  async function copyLink() {
    if (!publicHash) {
      setError('O link aparece depois que o endereço público do salão estiver definido.')
      return
    }
    const link = `${location.origin}${location.pathname}${publicHash}`
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      setCopied(false)
    }
  }

  return (
    <section className="page narrow">
      <h2>Salão</h2>
      <div className="stack">
        <fieldset className="stack" disabled={readOnly}>
        <div className="logo-row">
          <LogoMark name={name} logo={logo} className="logo-preview" />
          <div className="stack">
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              hidden
              onChange={(e) => void pickLogo(e.target.files?.[0])}
            />
            <div className="row">
              <button type="button" className="btn" data-write="" onClick={() => fileRef.current?.click()}>Escolher logo</button>
              {logo ? <button type="button" className="btn" data-write="" onClick={clearLogo}>Remover</button> : null}
            </div>
            <p className="muted">Substitui a letra ao lado do nome. Depois de escolher, você enquadra a imagem no quadrado.</p>
          </div>
        </div>
        <label className="field"><span>Nome</span><input value={name} onChange={(e) => setName(e.target.value)} /></label>
        <div className="split">
          <label className="field"><span>Telefone</span><input value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
          <label className="field"><span>Cidade</span><input value={city} onChange={(e) => setCity(e.target.value)} /></label>
        </div>
        <div className="split">
          <label className="field"><span>WhatsApp de contato</span><input value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} placeholder="(11) 90000-0000" /></label>
          <label className="field"><span>Endereço público</span><input value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} placeholder="nome-do-salao" /></label>
        </div>
        {publicHash ? <p className="muted">Link deste salão: {location.origin}{location.pathname}{publicHash}</p> : <p className="muted">O link aparece depois que o endereço público do salão estiver definido.</p>}
        <div className="split">
          <label className="field">
            <span>Abre</span>
            <select value={openMin} onChange={(e) => setOpenMin(Number(e.target.value))}>
              {hours.map((mins) => <option key={mins} value={mins}>{fmtMin(mins)}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Fecha</span>
            <select value={closeMin} onChange={(e) => setCloseMin(Number(e.target.value))}>
              {hours.map((mins) => <option key={mins} value={mins}>{fmtMin(mins)}</option>)}
            </select>
          </label>
        </div>
        <label className="field"><span>Seu nome</span><input value={userName} onChange={(e) => setUserName(e.target.value)} /></label>
        <p className="muted">Login: {session?.email}</p>
        {usingSupabase ? (
          <div className="stack">
            <div className="split">
              <label className="field"><span>Senha atual</span><input type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} /></label>
              <label className="field"><span>Nova senha</span><input type="password" autoComplete="new-password" value={nextPassword} onChange={(e) => setNextPassword(e.target.value)} /></label>
            </div>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setPasswordNotice('')
                setError('')
                void changePassword(currentPassword, nextPassword).then((message) => {
                  if (message) setError(message)
                  else {
                    setCurrentPassword('')
                    setNextPassword('')
                    setPasswordNotice('Senha alterada.')
                  }
                })
              }}
            >
              Trocar senha
            </button>
            {passwordNotice ? <p className="code-hint">{passwordNotice}</p> : null}
          </div>
        ) : null}
        </fieldset>
        {error ? <p className="warn">{error}</p> : null}
        <div className="row">
          <button type="button" className="btn primary" data-write="" onClick={save}>Salvar</button>
          <button type="button" className="btn" onClick={() => void copyLink()}>{copied ? 'Link copiado' : 'Copiar link de agendamento'}</button>
          {publicHash ? <a className="btn" href={publicHash}>Abrir página pública</a> : null}
        </div>
      </div>
      {adjust ? (
        <LogoAdjust
          image={adjust}
          onCancel={() => setAdjust(null)}
          onConfirm={(next) => {
            setLogo(next)
            setBusiness({ logo: next })
            setAdjust(null)
          }}
        />
      ) : null}
      <h2>Acesso ao salão</h2>
      <AccessPanel />
      <WhatsappSettings />
      {showSupabaseDev ? (
        <>
          <h2>Supabase</h2>
          <p className="lede">
            {usingSupabase
              ? `Este salão grava no Supabase (${supabaseUrl}). A chave anon é pública. Cada leitura e gravação confere o token da sessão no banco.`
              : 'A agenda ainda está neste navegador. Crie um projeto no Supabase, execute o arquivo supabase/migrations/20261207180000_init.sql no SQL Editor e cole a URL e a chave anon.'}
          </p>
          <div className="stack">
            <label className="field"><span>URL do projeto</span><input value={sbUrl} onChange={(e) => setSbUrl(e.target.value)} placeholder="https://xxxx.supabase.co" /></label>
            <label className="field"><span>Chave anon</span><input value={sbKey} onChange={(e) => setSbKey(e.target.value)} placeholder={usingSupabase ? 'Cole para trocar' : 'eyJ...'} /></label>
            <div className="row">
              <button
                type="button"
                className="btn primary"
                onClick={() => {
                  const url = sbUrl.trim()
                  const key = sbKey.trim()
                  if (!url.startsWith('https://') || !key) {
                    setError('Informe a URL https do projeto e a chave anon.')
                    return
                  }
                  saveSupabaseConfig(url, key)
                  location.reload()
                }}
              >
                Conectar
              </button>
              {usingSupabase ? (
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    if (confirm('Desconectar este navegador do Supabase? Os dados continuam no projeto.')) {
                      clearSupabaseConfig()
                      location.reload()
                    }
                  }}
                >
                  Desconectar
                </button>
              ) : null}
            </div>
          </div>
          <h2>{usingSupabase ? 'Dados no Supabase' : 'Dados neste navegador'}</h2>
          <p className="lede">
            {usingSupabase
              ? 'Restaurar a demonstração substitui o salão inteiro nesse projeto.'
              : 'Agenda, clientes e vendas ficam salvos só neste computador até você conectar o Supabase. Na primeira conexão, o que está aqui sobe para o banco se o salão de lá ainda estiver vazio.'}
          </p>
          <div className="row">
            <button type="button" className="btn" data-write="" onClick={() => { if (confirm('Voltar para a demonstração do Lume Studio? O que você alterou neste navegador será substituído.')) restoreDemo() }}>Restaurar demonstração</button>
            <button type="button" className="btn danger" data-write="" onClick={() => { if (confirm('Apagar clientes, agenda e vendas e começar com o salão vazio?')) startBlank() }}>Começar do zero</button>
          </div>
        </>
      ) : null}
      <div className="row">
        <button type="button" className="btn" onClick={() => { logout(); location.hash = '#agenda' }}>Sair</button>
      </div>
    </section>
  )
}

function AccessPanel() {
  const { session, members, invites, usingSupabase, invitePerson, revokeInvite, removeAccess } = useStore()
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<'partner' | 'employee'>('employee')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const mine = (session?.email ?? '').toLowerCase()
  const me = members.find((person) => person.email.toLowerCase() === mine)
  const canInvite = me ? me.role === 'owner' || me.role === 'partner' : members.length === 0

  async function invite() {
    setBusy(true)
    setError('')
    const message = await invitePerson(email, role)
    setBusy(false)
    if (message) {
      setError(message)
      return
    }
    setEmail('')
  }

  if (!usingSupabase) {
    return <p className="lede">Convites de sócio e empregado funcionam quando o salão está no Supabase. A equipe da agenda continua sendo só a lista de profissionais.</p>
  }

  return (
    <div className="stack">
      <p className="lede">
        Quem tem acesso entra com o próprio e-mail e senha e vê este mesmo salão. A lista da agenda é outra: lá ficam os profissionais dos horários, sem login.
      </p>
      <ul className="access-list">
        {members.map((person) => (
          <li key={person.userId}>
            <span>
              <strong>{person.name || person.email || 'Sem nome'}</strong>
              <small>{person.email} · {accessRoleLabel(person.role)}</small>
            </span>
            {me?.role === 'owner' && person.role !== 'owner' ? (
              <button
                type="button"
                className="btn"
                data-write=""
                disabled={busy}
                onClick={() => {
                  if (!confirm(`Remover o acesso de ${person.email}?`)) return
                  setBusy(true)
                  void removeAccess(person.userId).then((message) => {
                    setBusy(false)
                    setError(message ?? '')
                  })
                }}
              >
                Remover
              </button>
            ) : null}
          </li>
        ))}
        {invites.map((invite) => (
          <li key={invite.id}>
            <span>
              <strong>{invite.email}</strong>
              <small>Convite pendente · {accessRoleLabel(invite.role)}</small>
            </span>
            {canInvite ? (
              <button
                type="button"
                className="btn"
                data-write=""
                disabled={busy}
                onClick={() => {
                  setBusy(true)
                  void revokeInvite(invite.id).then((message) => {
                    setBusy(false)
                    setError(message ?? '')
                  })
                }}
              >
                Cancelar
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      {canInvite ? (
        <>
          <div className="split">
            <label className="field">
              <span>E-mail</span>
              <input type="email" value={email} placeholder="socio@salao.com" onChange={(e) => setEmail(e.target.value)} />
            </label>
            <label className="field">
              <span>Papel</span>
              <select value={role} onChange={(e) => setRole(e.target.value === 'partner' ? 'partner' : 'employee')}>
                <option value="employee">Empregado</option>
                <option value="partner">Sócio</option>
              </select>
            </label>
          </div>
          <p className="muted">O studioevo. não envia e-mail de convite. A pessoa entra neste mesmo site com esse e-mail. Se a conta for nova, ela cai neste salão em vez de criar outro.</p>
          {error ? <p className="warn">{error}</p> : null}
          <div className="row">
            <button type="button" className="btn primary" data-write="" disabled={busy} onClick={() => void invite()}>Convidar</button>
          </div>
        </>
      ) : (
        <p className="muted">Só o dono e os sócios convidam outras pessoas.</p>
      )}
    </div>
  )
}
