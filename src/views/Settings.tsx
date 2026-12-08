import { useState } from 'react'
import { fmtMin } from '../format'
import { clearSupabaseConfig, saveSupabaseConfig } from '../supabase'
import { useStore } from '../store'

export function Settings() {
  const { business, session, setBusiness, setSessionName, restoreDemo, startBlank, logout, usingSupabase, supabaseUrl } = useStore()
  const [name, setName] = useState(business.name)
  const [phone, setPhone] = useState(business.phone)
  const [city, setCity] = useState(business.city)
  const [openMin, setOpenMin] = useState(business.openMin)
  const [closeMin, setCloseMin] = useState(business.closeMin)
  const [userName, setUserName] = useState(session?.name ?? '')
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')
  const [sbUrl, setSbUrl] = useState(supabaseUrl ?? '')
  const [sbKey, setSbKey] = useState('')
  const hours = Array.from({ length: 18 }, (_, index) => (index + 6) * 60)

  function save() {
    if (closeMin <= openMin) {
      setError('O fechamento precisa ser depois da abertura.')
      return
    }
    setError('')
    setBusiness({ name: name.trim() || 'Meu salão', phone: phone.trim(), city: city.trim(), openMin, closeMin })
    if (userName.trim()) setSessionName(userName.trim())
  }

  async function copyLink() {
    const link = `${location.origin}${location.pathname}#agendar`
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
        <label className="field"><span>Nome</span><input value={name} onChange={(e) => setName(e.target.value)} /></label>
        <div className="split">
          <label className="field"><span>Telefone</span><input value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
          <label className="field"><span>Cidade</span><input value={city} onChange={(e) => setCity(e.target.value)} /></label>
        </div>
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
        {error ? <p className="warn">{error}</p> : null}
        <div className="row">
          <button type="button" className="btn primary" onClick={save}>Salvar</button>
          <button type="button" className="btn" onClick={copyLink}>{copied ? 'Link copiado' : 'Copiar link de agendamento'}</button>
          <a className="btn" href="#agendar">Abrir página pública</a>
        </div>
      </div>
      <h2>Supabase</h2>
      <p className="lede">
        {usingSupabase
          ? `Este salão grava no Supabase (${supabaseUrl}). A chave anon é pública. Quem protege os dados é o RLS do SQL.`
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
        <button type="button" className="btn" onClick={() => { if (confirm('Voltar para a demonstração do Lume Studio? O que você alterou neste navegador será substituído.')) restoreDemo() }}>Restaurar demonstração</button>
        <button type="button" className="btn danger" onClick={() => { if (confirm('Apagar clientes, agenda e vendas e começar com o salão vazio?')) startBlank() }}>Começar do zero</button>
        <button type="button" className="btn" onClick={() => { logout(); location.hash = '#agenda' }}>Sair</button>
      </div>
    </section>
  )
}
