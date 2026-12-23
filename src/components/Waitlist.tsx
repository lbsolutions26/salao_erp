import { useState } from 'react'
import { dayLabel, fmtMin, parseMin } from '../format'
import { useStore } from '../store'
import type { Draft } from '../types'
import { Drawer, Field } from './ui'

export function Waitlist({
  date,
  onClose,
  onBook,
}: {
  date: string
  onClose: () => void
  onBook: (draft: Extract<Draft, { mode: 'create' }>) => void
}) {
  const { waitlist, clients, services, staff, business, addWait, removeWait, addClient } = useStore()
  const [clientId, setClientId] = useState('')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [serviceId, setServiceId] = useState(services[0]?.id ?? '')
  const [staffId, setStaffId] = useState('')
  const [when, setWhen] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')

  const sorted = [...waitlist].sort((a, b) => {
    const rank = (value: string) => (value === date ? 0 : value ? 1 : 2)
    return rank(a.date) - rank(b.date) || a.date.localeCompare(b.date) || a.clientName.localeCompare(b.clientName, 'pt-BR')
  })

  function add() {
    const chosen = clients.find((client) => client.id === clientId)
    const clientName = (chosen?.name ?? name).trim()
    if (!clientName) {
      setError('Informe o cliente.')
      return
    }
    if (!serviceId) {
      setError('Escolha o serviço.')
      return
    }
    let savedId = chosen?.id ?? null
    let savedPhone = chosen?.phone ?? phone.trim()
    if (!savedId) {
      const created = addClient({ name: clientName, phone: savedPhone, email: '', notes: '', birthday: '', points: 0, allergies: '', credit: 0 })
      savedId = created.id
      savedPhone = created.phone
    }
    addWait({
      clientId: savedId,
      clientName,
      phone: savedPhone,
      serviceId,
      staffId,
      date: when,
      note: note.trim(),
    })
    setName('')
    setPhone('')
    setNote('')
    setClientId('')
    setError('')
  }

  function book(id: string) {
    const entry = waitlist.find((item) => item.id === id)
    if (!entry) return
    const person = staff.find((item) => item.id === entry.staffId) ?? staff.find((item) => item.bookable) ?? staff[0]
    if (!person) return
    onBook({
      mode: 'create',
      date: entry.date || date,
      start: fmtMin(Math.max(business.openMin, parseMin(person.workStart))),
      staffId: person.id,
      clientId: entry.clientId ?? undefined,
      clientName: entry.clientName,
      phone: entry.phone,
      serviceId: entry.serviceId,
      waitId: entry.id,
    })
  }

  return (
    <Drawer title={`Fila (${waitlist.length})`} onClose={onClose} wide>
      <div className="stack">
        {sorted.length === 0 ? <p className="empty">Ninguém na fila.</p> : null}
        <div className="doc-rows">
          {sorted.map((entry) => {
            const service = services.find((item) => item.id === entry.serviceId)
            const person = staff.find((item) => item.id === entry.staffId)
            return (
              <article className="notice-card" key={entry.id}>
                <div>
                  <strong>{entry.clientName}</strong>
                  <small>
                    {service?.name ?? 'Serviço'}
                    {person ? ` · ${person.name}` : ' · Qualquer profissional'}
                    {entry.date ? ` · ${dayLabel(entry.date)}` : ' · Dia flexível'}
                  </small>
                </div>
                {entry.note ? <p>{entry.note}</p> : null}
                <div className="row">
                  <button type="button" className="btn primary" data-write="" onClick={() => book(entry.id)}>
                    Encaixar
                  </button>
                  <button type="button" className="btn" data-write="" onClick={() => removeWait(entry.id)}>
                    Tirar da fila
                  </button>
                </div>
              </article>
            )
          })}
        </div>
        <h3>Entrar na fila</h3>
        <Field label="Cliente">
          <select value={clientId} onChange={(e) => setClientId(e.target.value)}>
            <option value="">Não cadastrado</option>
            {clients.map((client) => (
              <option key={client.id} value={client.id}>
                {client.name}
              </option>
            ))}
          </select>
        </Field>
        {clientId ? null : (
          <div className="split">
            <Field label="Nome">
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome de quem espera" />
            </Field>
            <Field label="Telefone">
              <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(11) 90000-0000" />
            </Field>
          </div>
        )}
        <Field label="Serviço">
          <select value={serviceId} onChange={(e) => setServiceId(e.target.value)}>
            {services.map((service) => (
              <option key={service.id} value={service.id}>
                {service.name}
              </option>
            ))}
          </select>
        </Field>
        <div className="split">
          <Field label="Profissional">
            <select value={staffId} onChange={(e) => setStaffId(e.target.value)}>
              <option value="">Qualquer</option>
              {staff.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Dia">
            <input type="date" value={when} onChange={(e) => setWhen(e.target.value)} />
          </Field>
        </div>
        <Field label="Observação">
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Manhã, encaixe, preferência" />
        </Field>
        {error ? <p className="warn">{error}</p> : null}
        <button type="button" className="btn primary" data-write="" onClick={add}>
          Colocar na fila
        </button>
        <p className="hint">Encaixar abre o agendamento. A pessoa sai da fila quando o horário é salvo. Cancelar um horário não chama o próximo sozinho.</p>
      </div>
    </Drawer>
  )
}
