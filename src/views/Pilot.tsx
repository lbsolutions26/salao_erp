import { useEffect, useState } from 'react'
import { activateTrialSalon, createTrialInvite, isPilotMonitor, loadOpenTrialInvites, loadTrialRoster, type OpenTrialInvite, type TrialRosterRow } from '../remote'
import { useStore } from '../store'
import { formatCents, MONTHLY_PLANS, planForSalon, planFromLabel } from '../trial'

function dayLabel(value: string | null) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short' }).format(date)
}

function plusThirty() {
  const date = new Date()
  date.setDate(date.getDate() + 30)
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
  return local.toISOString().slice(0, 16)
}

export function Pilot() {
  const { lab, session } = useStore()
  const [rows, setRows] = useState<TrialRosterRow[]>([])
  const [invites, setInvites] = useState<OpenTrialInvite[]>([])
  const [error, setError] = useState('')
  const [prospect, setProspect] = useState('')
  const [whatsapp, setWhatsapp] = useState('')
  const [code, setCode] = useState('')
  const [businessId, setBusinessId] = useState('')
  const [paidUntil, setPaidUntil] = useState(plusThirty)
  const [plan, setPlan] = useState<string>(planForSalon([]).label)
  const [busy, setBusy] = useState(false)

  async function reload() {
    const [roster, open] = await Promise.all([loadTrialRoster(), loadOpenTrialInvites()])
    setError(roster.error || open.error || '')
    setRows(roster.rows)
    setInvites(open.rows)
    if (!businessId && roster.rows[0]) {
      setBusinessId(roster.rows[0].business_id)
      setPlan(planForSalon([roster.rows[0].prospect_name, roster.rows[0].salon_name]).label)
    }
  }

  function chooseSalon(id: string) {
    setBusinessId(id)
    const row = rows.find((item) => item.business_id === id)
    setPlan(planForSalon([row?.prospect_name ?? '', row?.salon_name ?? '']).label)
  }

  useEffect(() => {
    if (!lab) return
    void reload()
  }, [lab])

  async function generate() {
    setBusy(true)
    setCode('')
    const result = await createTrialInvite(prospect, whatsapp)
    setBusy(false)
    if (result.error) {
      setError(result.error)
      return
    }
    setCode(result.code)
    setProspect('')
    setWhatsapp('')
    await reload()
  }

  async function activate() {
    if (!businessId) return
    const when = new Date(paidUntil)
    if (Number.isNaN(when.getTime())) {
      setError('Informe até quando o plano fica pago.')
      return
    }
    const chosen = planFromLabel(plan)
    setBusy(true)
    const message = await activateTrialSalon(businessId, when.toISOString(), chosen.label, chosen.cents, chosen.founder)
    setBusy(false)
    if (message) {
      setError(message)
      return
    }
    setError('')
    await reload()
  }

  if (!lab) {
    return (
      <section className="page narrow">
        <h2>Acompanhamento</h2>
        <p className="lede">Esta tela é da Evolua Lab.</p>
        <a className="btn" href="#agenda">Voltar</a>
      </section>
    )
  }

  return (
    <section className="page">
      <h2>Acompanhamento do piloto</h2>
      {isPilotMonitor(session?.email) ? <p><a href="#convites">Abrir o monitoramento dos convites</a></p> : null}
      <p className="lede">
        Nada é enviado daqui. O código só sai para um cliente em potencial com aprovação da Naira e do Rodrigo.
        Quem converter do teste não paga implantação. A mensalidade é R$ 59, R$ 99 ou R$ 149.
        Os 5 do primeiro lote, se converterem, pagam R$ 49 por mês enquanto forem clientes.
      </p>
      {error ? <p className="warn">{error}</p> : null}
      <h3>Gerar código</h3>
      <div className="split">
        <label className="field">
          <span>Cliente</span>
          <input value={prospect} onChange={(event) => setProspect(event.target.value)} placeholder="Nome do salão" />
        </label>
        <label className="field">
          <span>WhatsApp</span>
          <input value={whatsapp} onChange={(event) => setWhatsapp(event.target.value)} placeholder="(11) 90000-0000" />
        </label>
      </div>
      <div className="row">
        <button type="button" className="btn primary" disabled={busy} onClick={() => void generate()}>Gerar código</button>
        {code ? <strong>Código {code}</strong> : null}
      </div>
      <p className="muted">O código vale 14 dias e funciona uma vez. Copie e guarde. O cadastro usa esse código.</p>
      {invites.length ? (
        <ul className="access-list">
          {invites.map((invite) => (
            <li key={invite.code}>
              <span>
                <strong>{invite.code}</strong>
                <small>
                  {invite.prospect_name} · {invite.prospect_whatsapp || 'sem WhatsApp'} · vence {dayLabel(invite.expires_at)}
                  {invite.expired ? ' · vencido' : ''} · por {invite.created_by}
                </small>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      <h3>Ativar após o Pix</h3>
      <div className="split">
        <label className="field">
          <span>Salão</span>
          <select value={businessId} onChange={(event) => chooseSalon(event.target.value)}>
            {rows.map((row) => (
              <option key={row.business_id} value={row.business_id}>{row.salon_name}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Plano</span>
          <select value={plan} onChange={(event) => setPlan(event.target.value)}>
            {MONTHLY_PLANS.map((item) => (
              <option key={item.label} value={item.label}>{item.label}</option>
            ))}
          </select>
        </label>
      </div>
      <label className="field">
        <span>Pago até</span>
        <input type="datetime-local" value={paidUntil} onChange={(event) => setPaidUntil(event.target.value)} />
      </label>
      <div className="row">
        <button type="button" className="btn primary" disabled={busy || !businessId} onClick={() => void activate()}>Ativar após Pix</button>
      </div>
      <p className="muted">
        A ativação grava quem ativou, quando, o preço combinado e até quando está pago. Os dados do teste permanecem.
        {planFromLabel(plan).founder ? ' Cliente fundador fica em R$ 49 por mês. Os 5 do primeiro lote usam este preço.' : ''}
      </p>
      <h3>Salões</h3>
      <div className="table-wrap">
        <table className="pilot-table">
          <thead>
            <tr>
              <th>Salão</th>
              <th>Dono</th>
              <th>Código</th>
              <th>Teste</th>
              <th>Status</th>
              <th>Uso</th>
              <th>Preço</th>
              <th>Conversão</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.business_id} className={row.notice ? 'notice' : ''}>
                <td>
                  <strong>{row.salon_name}</strong>
                  <small>{row.slug ? `#agendar/${row.slug}` : 'sem endereço'}</small>
                  <small>{row.contact_whatsapp}</small>
                </td>
                <td>
                  {row.owner_name || '—'}
                  <small>{row.owner_email}</small>
                </td>
                <td>
                  {row.trial_code || '—'}
                  <small>{row.prospect_name}</small>
                  <small>{row.prospect_whatsapp}</small>
                </td>
                <td>
                  {dayLabel(row.trial_started_at)} – {dayLabel(row.trial_ends_at)}
                  <small>{row.trial_day ? `dia ${row.trial_day}` : ''}</small>
                  {row.notice ? <small>{row.notice}</small> : null}
                </td>
                <td>{row.status}</td>
                <td>{row.staff_count} prof. · {row.client_count} clientes · {row.appointment_count} horários · {row.sale_count} vendas</td>
                <td>
                  {row.monthly_price_cents != null ? formatCents(row.monthly_price_cents) : '—'}
                  {row.founder ? <small>fundador</small> : null}
                </td>
                <td>
                  {row.converted ? `Pago até ${dayLabel(row.paid_until)}` : '—'}
                  {row.last_activated_by ? <small>{row.last_activated_by} · {dayLabel(row.last_activated_at)}</small> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
