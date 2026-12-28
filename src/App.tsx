import { useEffect, useState } from 'react'
import { BrandSignature, Wordmark } from './components/BrandMark'
import { Checkout } from './components/Checkout'
import { Icon, type IconName } from './components/Icon'
import { LogoMark } from './components/LogoMark'
import { accessRoleLabel, initials } from './format'
import { openClient } from './nav'
import { StoreProvider, useStore } from './store'
import { accessOf, bookingSlug, needsOwnerSetup } from './trial'
import { TrialBanner } from './components/TrialBanner'
import { Booking } from './views/Booking'
import { Calendar } from './views/Calendar'
import { Catalog } from './views/Catalog'
import { Clients } from './views/Clients'
import { Documents } from './views/Documents'
import { Login, SetPassword } from './views/Login'
import { Marketing } from './views/Marketing'
import { NoSalon } from './views/NoSalon'
import { Onboarding } from './views/Onboarding'
import { Monitor } from './views/Monitor'
import { Pilot } from './views/Pilot'
import { isPilotMonitor } from './remote'
import { Reports } from './views/Reports'
import { Sales } from './views/Sales'
import { Settings } from './views/Settings'
import { Team } from './views/Team'

const NAV: { hash: string; label: string; icon: IconName }[] = [
  { hash: '#agenda', label: 'Agenda', icon: 'calendar' },
  { hash: '#vendas', label: 'Vendas', icon: 'card' },
  { hash: '#clientes', label: 'Clientes', icon: 'users' },
  { hash: '#marketing', label: 'Marketing', icon: 'bell' },
  { hash: '#documentos', label: 'Documentos', icon: 'doc' },
  { hash: '#servicos', label: 'Serviços', icon: 'spark' },
  { hash: '#equipe', label: 'Equipe', icon: 'team' },
  { hash: '#relatorios', label: 'Relatórios', icon: 'chart' },
  { hash: '#ajustes', label: 'Ajustes', icon: 'settings' },
]

function useHash() {
  const [hash, setHash] = useState(() => location.hash || '#agenda')
  useEffect(() => {
    const onHash = () => setHash(location.hash || '#agenda')
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  return hash
}

function Root() {
  const hash = useHash()
  const { session, business, clients, members, checkout, usingSupabase, ready, syncError, pendingInvite, acceptPending, mustSetPassword, readOnly, lab, noSalon, labWhatsapp } = useStore()
  const [query, setQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [joining, setJoining] = useState(false)
  const [joinError, setJoinError] = useState('')
  const publicSlug = bookingSlug(hash)

  useEffect(() => {
    if (publicSlug !== null) {
      document.title = !usingSupabase && business.name ? `Agendar · ${business.name}` : 'Agendar · studioevo.'
      return
    }
    const page = hash === '#piloto' ? 'Acompanhamento' : hash === '#convites' ? 'Painel do administrador' : NAV.find((item) => item.hash === hash)?.label
    document.title = page ? `${page} · ${business.name}` : business.name || 'studioevo.'
  }, [hash, business.name, publicSlug, usingSupabase])

  if (publicSlug !== null) return <Booking slug={publicSlug} />

  if (usingSupabase && !ready) {
    return (
      <main className="login">
        <div className="login-card">
          <BrandSignature />
          <p>Carregando o salão…</p>
        </div>
      </main>
    )
  }
  if (session && mustSetPassword) return <SetPassword />
  if (!session) return <Login />
  if (noSalon) {
    if (hash === '#piloto') return <Pilot />
    if (hash === '#convites') return <Monitor />
    return <NoSalon />
  }
  if (needsOwnerSetup({ usingSupabase, email: session.email, members, business }) && hash !== '#piloto' && hash !== '#convites') return <Onboarding />

  const q = query.trim().toLowerCase()
  const results = q.length < 2 ? [] : clients.filter((client) => client.name.toLowerCase().includes(q) || client.phone.includes(query.trim()) || client.email.toLowerCase().includes(q)).slice(0, 6)
  const known = NAV.some((item) => item.hash === hash) || hash === '#piloto' || hash === '#convites'
  const title = hash === '#piloto' ? 'Acompanhamento' : hash === '#convites' ? 'Painel do administrador' : NAV.find((item) => item.hash === hash)?.label ?? 'Agenda'
  const bookingHref = !usingSupabase ? '#agendar' : business.slug ? `#agendar/${business.slug}` : ''

  let page = <Calendar />
  if (hash === '#vendas') page = <Sales />
  else if (hash === '#clientes') page = <Clients />
  else if (hash === '#marketing') page = <Marketing />
  else if (hash === '#documentos') page = <Documents />
  else if (hash === '#servicos') page = <Catalog />
  else if (hash === '#equipe') page = <Team />
  else if (hash === '#relatorios') page = <Reports />
  else if (hash === '#ajustes') page = <Settings />
  else if (hash === '#piloto') page = <Pilot />
  else if (hash === '#convites') page = <Monitor />

  return (
    <div className={readOnly ? 'shell is-readonly' : 'shell'}>
      <aside className="sidebar">
        <div className="brand">
          <LogoMark name={business.name} logo={business.logo} />
          <span>
            <strong>{business.name}</strong>
            <BrandSignature />
          </span>
        </div>
        <nav className="nav">
          {NAV.map((item) => {
            const active = item.hash === hash || (item.hash === '#agenda' && !known)
            return (
              <a key={item.hash} className={active ? 'nav-btn active' : 'nav-btn'} href={item.hash} title={item.label}>
                <Icon name={item.icon} />
                <span>{item.label}</span>
              </a>
            )
          })}
        </nav>
        {bookingHref ? <a className="side-link" href={bookingHref}>Página de agendamento</a> : <p className="side-link">O link público aparece depois do endereço do salão.</p>}
        {lab ? <a className="side-link" href="#piloto">Acompanhamento</a> : null}
        {isPilotMonitor(session.email) ? <a className="side-link" href="#convites">Painel do administrador</a> : null}
      </aside>
      <div className="main">
        <TrialBanner access={accessOf(business, usingSupabase)} whatsapp={labWhatsapp} salonName={business.name} />
        {syncError ? <p className="warn">{syncError}</p> : null}
        {session && pendingInvite ? (
          <div className="invite-banner">
            <p>
              Você foi convidado para <strong>{pendingInvite.businessName}</strong> como {accessRoleLabel(pendingInvite.role).toLowerCase()}.
              Este login passa a abrir esse salão.
            </p>
            {joinError ? <p className="warn">{joinError}</p> : null}
            <button
              type="button"
              className="btn primary"
              disabled={joining}
              onClick={() => {
                setJoining(true)
                setJoinError('')
                void acceptPending().then((message) => {
                  setJoining(false)
                  if (message) setJoinError(message)
                })
              }}
            >
              {joining ? 'Entrando…' : 'Entrar nesse salão'}
            </button>
          </div>
        ) : null}
        <header className="topbar">
          <div className="top-title">
            <LogoMark name={business.name} logo={business.logo} className="top-mark" />
            <span className="top-lockup">
              <Wordmark className="top-wordmark" />
              <span className="top-sign">
                <span>studioevo. by EVOLUA LAB</span>
                <span className="brand-slogan">A evolucao da sua gestao.</span>
                <span className="brand-desc">Sistema de gestao para saloes, barbearias e estetica.</span>
              </span>
              <strong>{business.name}</strong>
              <h1>{title}</h1>
            </span>
          </div>
          <div className="search">
            <Icon name="search" />
            <input
              value={query}
              placeholder="Buscar cliente"
              aria-label="Buscar cliente"
              onChange={(e) => {
                setQuery(e.target.value)
                setSearchOpen(true)
              }}
              onFocus={() => setSearchOpen(true)}
              onBlur={() => window.setTimeout(() => setSearchOpen(false), 160)}
            />
            {searchOpen && results.length ? (
              <div className="search-pop">
                {results.map((client) => (
                  <button
                    type="button"
                    key={client.id}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      openClient(client.id)
                      setQuery('')
                      setSearchOpen(false)
                    }}
                  >
                    <i>{initials(client.name)}</i>
                    <span>
                      <strong>{client.name}</strong>
                      <small>{client.phone}</small>
                    </span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
          <div className="who" title={session.email}>
            <i>{initials(session.name)}</i>
            <span>{session.name}</span>
          </div>
        </header>
        {page}
      </div>
      {checkout ? (
        <Checkout key={`${checkout.appointmentId ?? 'avulso'}-${checkout.clientName}-${checkout.lines.map((line) => line.name).join('|')}`} />
      ) : null}
    </div>
  )
}

export function App() {
  return (
    <StoreProvider>
      <Root />
    </StoreProvider>
  )
}
