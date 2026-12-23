import { useState, type FormEvent } from 'react'
import { BrandSignature } from '../components/BrandMark'
import { digits } from '../format'
import { useStore } from '../store'
import { slugOk, slugify } from '../trial'

export function Onboarding() {
  const { business, saveProfile, logout } = useStore()
  const [name, setName] = useState(business.name === 'Meu salão' ? '' : business.name)
  const [city, setCity] = useState(business.city)
  const [whatsapp, setWhatsapp] = useState(business.contactWhatsapp)
  const [slug, setSlug] = useState(business.slug || slugify(business.name === 'Meu salão' ? '' : business.name))
  const [touchedSlug, setTouchedSlug] = useState(Boolean(business.slug))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  function suggest(nextName: string) {
    setName(nextName)
    if (!touchedSlug) setSlug(slugify(nextName))
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    const nextName = name.trim()
    const nextCity = city.trim()
    const nextSlug = slugify(slug)
    if (nextName.length < 2) {
      setError('Informe o nome do salão.')
      return
    }
    if (nextCity.length < 2) {
      setError('Informe a cidade.')
      return
    }
    if (digits(whatsapp).length < 10) {
      setError('Informe o WhatsApp com DDD.')
      return
    }
    if (!slugOk(nextSlug)) {
      setError('O endereço público usa letras minúsculas, números e hífen, com pelo menos 3 caracteres.')
      return
    }
    setError('')
    setBusy(true)
    const message = await saveProfile({ name: nextName, city: nextCity, contactWhatsapp: whatsapp.trim(), slug: nextSlug })
    setBusy(false)
    if (message) setError(message)
  }

  return (
    <main className="login">
      <form className="login-card" onSubmit={(event) => void submit(event)}>
        <BrandSignature />
        <h1>Seu salão</h1>
        <p>Estes dados abrem o teste de 30 dias e o link de agendamento.</p>
        <label className="field">
          <span>Nome do salão</span>
          <input autoFocus value={name} onChange={(event) => suggest(event.target.value)} />
        </label>
        <label className="field">
          <span>Cidade</span>
          <input value={city} onChange={(event) => setCity(event.target.value)} />
        </label>
        <label className="field">
          <span>WhatsApp de contato</span>
          <input value={whatsapp} placeholder="(11) 90000-0000" onChange={(event) => setWhatsapp(event.target.value)} />
        </label>
        <label className="field">
          <span>Endereço público</span>
          <input
            value={slug}
            onChange={(event) => {
              setTouchedSlug(true)
              setSlug(event.target.value.toLowerCase())
            }}
          />
        </label>
        <p className="muted">O link fica #agendar/{slugify(slug) || 'nome-do-salao'}</p>
        {error ? <p className="warn">{error}</p> : null}
        <button type="submit" className="btn primary wide" disabled={busy}>{busy ? 'Salvando…' : 'Começar o teste'}</button>
        <button type="button" className="quiet" onClick={() => { logout(); location.hash = '#agenda' }}>Sair</button>
      </form>
    </main>
  )
}
