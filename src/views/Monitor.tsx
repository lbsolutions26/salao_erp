import { useEffect, useState } from 'react'
import { addDays } from '../format'
import { createMonitorInvite, isPilotMonitor, loadPilotMonitor, type PilotMonitor } from '../remote'
import { useStore } from '../store'

function whenLabel(value: string | null) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(date)
}

function daysLabel(value: number | null) {
  if (value == null || Number.isNaN(value)) return '—'
  if (value < 0) {
    const gone = Math.abs(value)
    return gone === 1 ? 'encerrado há 1 dia' : `encerrado há ${gone} dias`
  }
  if (value === 0) return 'último dia'
  if (value === 1) return '1 dia'
  return `${value} dias`
}

function accountRoleLabel(role: string) {
  if (role === 'operador') return 'Administrador'
  return role
}

export function saoPauloDay(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

export function inviteExpiryDefault(now = new Date()) {
  return addDays(saoPauloDay(now), 14)
}

export function MonitorInviteForm(props: {
  visible: boolean
  prospect: string
  expiresOn: string
  minDate: string
  busy: boolean
  created: string
  error: string
  onProspect: (value: string) => void
  onExpires: (value: string) => void
  onSubmit: () => void
}) {
  if (!props.visible) return null
  return (
    <form
      className="invite-create"
      onSubmit={(event) => {
        event.preventDefault()
        props.onSubmit()
      }}
    >
      <div className="split">
        <label className="field">
          <span>Cliente</span>
          <input
            value={props.prospect}
            required
            autoComplete="off"
            placeholder="Nome do salão"
            onChange={(event) => props.onProspect(event.target.value)}
          />
        </label>
        <label className="field">
          <span>Validade</span>
          <input
            type="date"
            value={props.expiresOn}
            min={props.minDate}
            required
            onChange={(event) => props.onExpires(event.target.value)}
          />
        </label>
      </div>
      <div className="row">
        <button type="submit" className="btn primary" disabled={props.busy || !props.prospect.trim() || !props.expiresOn}>
          Gerar código
        </button>
        {props.created ? <strong>Código {props.created}</strong> : null}
      </div>
      {props.error ? <p className="warn">{props.error}</p> : null}
      <p className="muted">O código vale até o fim do dia escolhido e funciona uma vez.</p>
    </form>
  )
}

export function Monitor() {
  const { session } = useStore()
  const admin = isPilotMonitor(session?.email)
  const [data, setData] = useState<PilotMonitor | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [prospect, setProspect] = useState('')
  const [expiresOn, setExpiresOn] = useState(() => inviteExpiryDefault())
  const [minDate] = useState(() => saoPauloDay())
  const [busy, setBusy] = useState(false)
  const [created, setCreated] = useState('')
  const [formError, setFormError] = useState('')

  useEffect(() => {
    let live = true
    void loadPilotMonitor().then((result) => {
      if (!live) return
      setLoading(false)
      if (result.data) {
        setData(result.data)
        setError('')
        return
      }
      setError(result.error || 'Não consegui ler o painel do administrador.')
      setData(null)
    })
    return () => {
      live = false
    }
  }, [])

  async function generate() {
    if (!admin) return
    const name = prospect.trim()
    if (!name) {
      setFormError('Informe o nome do cliente')
      return
    }
    if (!expiresOn) {
      setFormError('Informe a data de validade')
      return
    }
    setBusy(true)
    setFormError('')
    setCreated('')
    const result = await createMonitorInvite(name, expiresOn)
    if (result.error || !result.code) {
      setBusy(false)
      setFormError(result.error || 'Não consegui gerar o código')
      return
    }
    setCreated(result.code)
    setProspect('')
    setExpiresOn(inviteExpiryDefault())
    const fresh = await loadPilotMonitor()
    setBusy(false)
    if (fresh.data) {
      setData(fresh.data)
      setError('')
      return
    }
    setFormError(fresh.error || 'O código foi gerado, mas a lista não atualizou.')
  }

  if (loading) {
    return (
      <section className="page">
        <h2>Painel do administrador</h2>
        <p>Carregando os convites…</p>
      </section>
    )
  }

  if (error || !data) {
    return (
      <section className="page narrow">
        <h2>Painel do administrador</h2>
        <p className="warn">{error || 'Não consegui ler o painel do administrador.'}</p>
        <a className="btn" href="#agenda">Voltar</a>
      </section>
    )
  }

  return (
    <section className="page">
      <h2>Painel do administrador</h2>
      <p className="lede">
        A lista é lida ao abrir a página. A linha destacada é um teste com 5 dias ou menos,
        ou o aviso do dia 25 e do dia 29.
      </p>
      <h3>Códigos ({data.invites.length})</h3>
      <MonitorInviteForm
        visible={admin}
        prospect={prospect}
        expiresOn={expiresOn}
        minDate={minDate}
        busy={busy}
        created={created}
        error={formError}
        onProspect={setProspect}
        onExpires={setExpiresOn}
        onSubmit={() => void generate()}
      />
      {data.invites.length ? (
        <div className="table-wrap">
          <table className="pilot-table">
            <thead>
              <tr>
                <th>Cliente</th>
                <th>Código</th>
                <th>Situação</th>
                <th>Usado em</th>
                <th>Salão que usou</th>
              </tr>
            </thead>
            <tbody>
              {data.invites.map((invite) => (
                <tr key={invite.code}>
                  <td>{invite.prospect_name || '—'}</td>
                  <td><strong>{invite.code}</strong></td>
                  <td>{invite.status}</td>
                  <td>{whenLabel(invite.used_at)}</td>
                  <td>{invite.business_name || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="empty">Nenhum código de convite.</p>}
      <h3>Salões em teste ({data.trials.length})</h3>
      {data.trials.length ? (
        <div className="table-wrap">
          <table className="pilot-table">
            <thead>
              <tr>
                <th>Salão</th>
                <th>Dono</th>
                <th>Início</th>
                <th>Fim</th>
                <th>Dias restantes</th>
                <th>Fundador</th>
              </tr>
            </thead>
            <tbody>
              {data.trials.map((row) => (
                <tr key={row.business_id} className={row.urgent ? 'notice' : ''}>
                  <td>
                    <strong>{row.business_name}</strong>
                    <small>{row.status}</small>
                  </td>
                  <td>
                    {row.owner_name || '—'}
                    <small>{row.owner_email}</small>
                  </td>
                  <td>{whenLabel(row.trial_started_at)}</td>
                  <td>{whenLabel(row.trial_ends_at)}</td>
                  <td>
                    {daysLabel(row.days_remaining)}
                    {row.notice ? <small>{row.notice}</small> : null}
                  </td>
                  <td>{row.founder ? 'sim' : 'não'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="empty">Nenhum salão em teste.</p>}
      <h3>Contas criadas nos últimos 14 dias ({data.accounts.length})</h3>
      {data.accounts.length ? (
        <div className="table-wrap">
          <table className="pilot-table">
            <thead>
              <tr>
                <th>Nome</th>
                <th>E-mail</th>
                <th>Papel</th>
                <th>Salão</th>
                <th>Criada em</th>
              </tr>
            </thead>
            <tbody>
              {data.accounts.map((row) => (
                <tr key={`${row.email}-${row.created_at}`}>
                  <td>{row.name || '—'}</td>
                  <td>{row.email}</td>
                  <td>{accountRoleLabel(row.role)}</td>
                  <td>{row.business_name || '—'}</td>
                  <td>{whenLabel(row.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="empty">Nenhuma conta nova nos últimos 14 dias.</p>}
      <h3>Salões criados nos últimos 14 dias ({data.businesses.length})</h3>
      {data.businesses.length ? (
        <div className="table-wrap">
          <table className="pilot-table">
            <thead>
              <tr>
                <th>Salão</th>
                <th>Dono</th>
                <th>Situação</th>
                <th>Criado em</th>
              </tr>
            </thead>
            <tbody>
              {data.businesses.map((row) => (
                <tr key={`${row.name}-${row.created_at}`}>
                  <td><strong>{row.name}</strong></td>
                  <td>
                    {row.owner_name || '—'}
                    <small>{row.owner_email}</small>
                  </td>
                  <td>{row.status}</td>
                  <td>{whenLabel(row.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="empty">Nenhum salão novo nos últimos 14 dias.</p>}
    </section>
  )
}
