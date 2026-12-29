import { useEffect, useState } from 'react'
import { DocumentDesk } from '../components/DocumentDesk'
import { WhatsappClient } from '../components/WhatsappClient'
import { MediaGallery } from '../components/MediaGallery'
import { Drawer, Field } from '../components/ui'
import { dayLabel, digits, firstName, initials, money, PAY_LABEL, PAY_ORDER, STATUS_LABEL, todayStr } from '../format'
import { prefillClient } from '../nav'
import { useStore } from '../store'
import type { PayMethod } from '../types'

function VisitPhotos({ appointmentId }: { appointmentId: string }) {
  const count = useStore().media.filter((item) => item.ownerKind === 'appointment' && item.ownerId === appointmentId).length
  const [open, setOpen] = useState(false)
  return (
    <div className="visit-photos">
      <button type="button" className="text-btn" onClick={() => setOpen((value) => !value)}>
        {open ? 'Fechar fotos do procedimento' : `Fotos e vídeos do procedimento${count ? ` (${count})` : ''}`}
      </button>
      {open ? <MediaGallery ownerKind="appointment" ownerId={appointmentId} /> : null}
    </div>
  )
}

export function Clients() {
  const { clients, appointments, sales, services, staff, documents, addClient, updateClient, deleteClient, openCheckout, addCredit, readOnly } = useStore()
  const [query, setQuery] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [docsOpen, setDocsOpen] = useState(false)
  const [creditAmount, setCreditAmount] = useState('')
  const [creditMethod, setCreditMethod] = useState<PayMethod>('pix')
  const [form, setForm] = useState({ name: '', phone: '', email: '', notes: '', birthday: '', allergies: '' })
  useEffect(() => {
    function read() {
      const id = sessionStorage.getItem('frexa.openClient')
      if (!id) return
      sessionStorage.removeItem('frexa.openClient')
      setOpenId(id)
    }
    read()
    window.addEventListener('frexa-open-client', read)
    return () => window.removeEventListener('frexa-open-client', read)
  }, [])

  const q = query.trim().toLowerCase()
  const visible = clients.filter((client) => !q || client.name.toLowerCase().includes(q) || digits(client.phone).includes(digits(q)) || client.email.toLowerCase().includes(q))
  const selected = clients.find((client) => client.id === openId)

  function stats(id: string) {
    const history = appointments.filter((appt) => appt.clientId === id)
    const spent = sales.filter((sale) => sale.clientId === id).reduce((sum, sale) => sum + sale.total, 0)
    const visits = history.filter((appt) => appt.status === 'completed').length
    const missed = history.filter((appt) => appt.status === 'no_show').length
    const last = history.filter((appt) => appt.status === 'completed').map((appt) => appt.date).sort().at(-1)
    return { history, spent, visits, missed, last }
  }

  if (selected) {
    const info = stats(selected.id)
    const ordered = [...info.history].sort((a, b) => b.date.localeCompare(a.date) || b.start.localeCompare(a.start))
    const person = staff[0]
    const signedCount = documents.filter((doc) => doc.clientId === selected.id).length
    return (
      <section className="page">
        <button type="button" className="text-btn back" onClick={() => { setDocsOpen(false); setOpenId(null) }}>← Clientes</button>
        <header className="profile-head">
          <i>{initials(selected.name)}</i>
          <div>
            <h2>{selected.name}</h2>
            <p>
              {selected.phone || 'Sem telefone'}
              {selected.email ? ` · ${selected.email}` : ''}
              {` · ${selected.points} pontos · ${money(selected.credit)} de crédito`}
            </p>
          </div>
          <div className="row">
            <button type="button" className="btn" onClick={() => setDocsOpen(true)}>
              Documentos{signedCount ? ` (${signedCount})` : ''}
            </button>
            <button type="button" className="btn" data-write="" onClick={() => prefillClient(selected.id)}>Novo agendamento</button>
            <button
              type="button"
              data-write=""
              className="btn primary"
              onClick={() =>
                openCheckout({
                  clientId: selected.id,
                  clientName: selected.name,
                  staffId: person?.id ?? '',
                  appointmentId: null,
                  completeAppointment: false,
                  lines: [],
                })
              }
              disabled={!person}
            >
              Nova venda
            </button>
          </div>
        </header>
        <div className="stats">
          <div className="stat"><b>{info.visits}</b><span>visitas</span></div>
          <div className="stat"><b>{money(info.spent)}</b><span>gasto total</span></div>
          <div className="stat"><b>{info.missed}</b><span>faltas</span></div>
          <div className="stat"><b>{info.last ? dayLabel(info.last) : '—'}</b><span>última visita</span></div>
        </div>
        <fieldset className="profile-grid" disabled={readOnly}>
          <label className="field">
            <span>Anotações</span>
            <textarea rows={5} defaultValue={selected.notes} key={`${selected.id}-notes`} onBlur={(e) => updateClient(selected.id, { notes: e.target.value })} />
          </label>
          <div>
            <div className="split">
              <label className="field">
                <span>Telefone</span>
                <input defaultValue={selected.phone} key={`${selected.id}-phone`} onBlur={(e) => updateClient(selected.id, { phone: e.target.value })} />
              </label>
              <label className="field">
                <span>E-mail</span>
                <input defaultValue={selected.email} key={`${selected.id}-email`} onBlur={(e) => updateClient(selected.id, { email: e.target.value })} />
              </label>
            </div>
            <label className="field">
              <span>Nome</span>
              <input defaultValue={selected.name} key={`${selected.id}-name`} onBlur={(e) => { if (e.target.value.trim()) updateClient(selected.id, { name: e.target.value.trim() }) }} />
            </label>
            <label className="field">
              <span>Aniversário</span>
              <input type="date" defaultValue={selected.birthday} key={`${selected.id}-birthday`} onBlur={(e) => updateClient(selected.id, { birthday: e.target.value })} />
            </label>
            <label className="field">
              <span>Alergias</span>
              <input defaultValue={selected.allergies} key={`${selected.id}-allergies`} onBlur={(e) => updateClient(selected.id, { allergies: e.target.value.trim() })} placeholder="Amônia, ácidos, látex" />
            </label>
            <label className="field">
              <span>Pontos</span>
              <input
                type="number"
                min={0}
                defaultValue={selected.points}
                key={`${selected.id}-points-${selected.points}`}
                onBlur={(e) => updateClient(selected.id, { points: Math.max(0, Math.round(Number(e.target.value) || 0)) })}
              />
            </label>
          </div>
        </fieldset>
        <WhatsappClient client={selected} />
        <h3>Fotos e vídeos</h3>
        <p className="muted">Referências do cliente. Os arquivos do atendimento ficam em cada visita.</p>
        <MediaGallery ownerKind="client" ownerId={selected.id} />
        <h3>Crédito</h3>
        <div className="row">
          <label className="field">
            <span>Valor</span>
            <input type="number" min={0} step="0.01" value={creditAmount} onChange={(e) => setCreditAmount(e.target.value)} />
          </label>
          <label className="field">
            <span>Pagamento</span>
            <select value={creditMethod} onChange={(e) => setCreditMethod(e.target.value as PayMethod)}>
              {PAY_ORDER.map((method) => (
                <option key={method} value={method}>{PAY_LABEL[method]}</option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="btn"
            data-write=""
            onClick={() => {
              const person = staff[0]
              if (!person) return
              const sale = addCredit({
                clientId: selected.id,
                clientName: selected.name,
                amount: Number(creditAmount) || 0,
                method: creditMethod,
                staffId: person.id,
              })
              if (sale) setCreditAmount('')
            }}
          >
            Adicionar crédito
          </button>
        </div>
        <h3>Histórico</h3>
        <div className="day-list">
          {ordered.length === 0 ? <p className="empty">Nenhum horário ainda.</p> : null}
          {ordered.map((appt) => {
            const service = services.find((item) => item.id === appt.serviceId)
            const pro = staff.find((item) => item.id === appt.staffId)
            return (
              <div className="visit" key={appt.id}>
                <div className="day-row static">
                  <i style={{ background: pro?.color ?? '#a8a29e' }} />
                  <b>{dayLabel(appt.date)}</b>
                  <span>{appt.start}</span>
                  <span>{service?.name}</span>
                  <span className="muted">{pro ? firstName(pro.name) : ''}</span>
                  <em className={`pill s-${appt.status}`}>{STATUS_LABEL[appt.status]}</em>
                </div>
                <VisitPhotos appointmentId={appt.id} />
              </div>
            )
          })}
        </div>
        {docsOpen ? (
          <DocumentDesk
            target={{
              clientId: selected.id,
              clientName: selected.name,
              appointmentId: null,
              date: todayStr(),
              time: '',
              serviceName: '',
              staffName: '',
            }}
            onClose={() => setDocsOpen(false)}
          />
        ) : null}
        <button
          type="button"
          className="btn danger"
          data-write=""
          onClick={() => {
            if (confirm('Remover a ficha deste cliente? Os horários antigos continuam na agenda.')) {
              deleteClient(selected.id)
              setOpenId(null)
            }
          }}
        >
          Remover ficha
        </button>
      </section>
    )
  }

  return (
    <section className="page">
      <div className="page-head">
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar por nome, telefone ou e-mail" />
        <button type="button" className="btn primary" data-write="" onClick={() => { setForm({ name: '', phone: '', email: '', notes: '', birthday: '', allergies: '' }); setCreating(true) }}>Novo cliente</button>
      </div>
      <div className="table" style={{ ['--cols' as string]: '1.4fr 1fr 1.2fr .7fr .8fr' }}>
        <div className="tr head"><span>Cliente</span><span>Telefone</span><span>E-mail</span><span>Visitas</span><span>Gasto</span></div>
        {visible.map((client) => {
          const info = stats(client.id)
          return (
            <button type="button" className="tr" key={client.id} onClick={() => setOpenId(client.id)}>
              <span className="who-cell"><i>{initials(client.name)}</i>{client.name}</span>
              <span>{client.phone || '—'}</span>
              <span className="muted">{client.email || '—'}</span>
              <span>{info.visits}</span>
              <span>{money(info.spent)}</span>
            </button>
          )
        })}
      </div>
      {visible.length === 0 ? <p className="empty">Nenhum cliente encontrado.</p> : null}
      {creating ? (
        <Drawer
          title="Novo cliente"
          onClose={() => setCreating(false)}
          footer={
            <button
              type="button"
              className="btn primary"
              data-write=""
              onClick={() => {
                if (!form.name.trim()) return
                const created = addClient({ name: form.name.trim(), phone: form.phone.trim(), email: form.email.trim(), notes: form.notes.trim(), birthday: form.birthday, allergies: form.allergies.trim(), points: 0, credit: 0 })
                setCreating(false)
                setOpenId(created.id)
              }}
            >
              Salvar
            </button>
          }
        >
          <div className="stack">
            <Field label="Nome"><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="Telefone"><input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
            <Field label="E-mail"><input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
            <Field label="Aniversário"><input type="date" value={form.birthday} onChange={(e) => setForm({ ...form, birthday: e.target.value })} /></Field>
            <Field label="Alergias"><input value={form.allergies} onChange={(e) => setForm({ ...form, allergies: e.target.value })} placeholder="Opcional" /></Field>
            <Field label="Anotações"><textarea rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
          </div>
        </Drawer>
      ) : null}
    </section>
  )
}
