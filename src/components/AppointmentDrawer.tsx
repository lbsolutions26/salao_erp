import { useState } from 'react'
import { addDays, dayLabel, firstName, fmtMin, money, parseMin, STATUS_LABEL, STATUS_ORDER, todayStr, waLink } from '../format'
import { priceFor } from '../money'
import { clashes } from '../logic'
import { openSale } from '../nav'
import { useStore } from '../store'
import type { Draft, Status } from '../types'
import { DocumentDesk, type DeskTarget } from './DocumentDesk'
import { MediaGallery } from './MediaGallery'
import { Drawer, Field } from './ui'

export function AppointmentDrawer({ draft, onClose }: { draft: Draft; onClose: () => void }) {
  const {
    appointments,
    clients,
    services,
    staff,
    staffPrices,
    business,
    sales,
    addClient,
    addAppointment,
    updateAppointment,
    deleteAppointment,
    removeWait,
    openCheckout,
    readOnly,
  } = useStore()

  const appt = draft.mode === 'edit' ? appointments.find((item) => item.id === draft.id) : undefined
  const preset = draft.mode === 'create' ? clients.find((client) => client.id === draft.clientId) : undefined
  const [clientId, setClientId] = useState<string | null>(appt?.clientId ?? preset?.id ?? null)
  const [clientName, setClientName] = useState(
    appt?.clientName ?? preset?.name ?? (draft.mode === 'create' ? draft.clientName ?? '' : ''),
  )
  const [phone, setPhone] = useState(draft.mode === 'create' ? draft.phone ?? '' : '')
  const [email, setEmail] = useState('')
  const [serviceId, setServiceId] = useState(
    appt?.serviceId ?? (draft.mode === 'create' ? draft.serviceId : undefined) ?? services[0]?.id ?? '',
  )
  const [repeatEvery, setRepeatEvery] = useState<0 | 7 | 14>(0)
  const [repeatTimes, setRepeatTimes] = useState(4)
  const [staffId, setStaffId] = useState(appt?.staffId ?? (draft.mode === 'create' ? draft.staffId : staff[0]?.id ?? ''))
  const [date, setDate] = useState(appt?.date ?? (draft.mode === 'create' ? draft.date : todayStr()))
  const [start, setStart] = useState(appt?.start ?? (draft.mode === 'create' ? draft.start : '09:00'))
  const [notes, setNotes] = useState(appt?.notes ?? '')
  const [status, setStatus] = useState<Status>(appt?.status ?? 'booked')
  const [suggest, setSuggest] = useState(false)
  const [error, setError] = useState('')
  const [desk, setDesk] = useState<DeskTarget | null>(null)

  if (draft.mode === 'edit' && !appt) {
    return (
      <Drawer title="Agendamento" onClose={onClose}>
        <p>Esse agendamento não está mais na agenda.</p>
      </Drawer>
    )
  }

  const service = services.find((item) => item.id === serviceId)
  const duration = service?.minutes ?? 60
  const person = staff.find((item) => item.id === staffId)
  const startMin = parseMin(start)
  const times: number[] = []
  for (let t = business.openMin; t + duration <= business.closeMin; t += 15) times.push(t)
  if (!times.includes(startMin)) times.push(startMin)
  times.sort((a, b) => a - b)

  const query = clientName.trim().toLowerCase()
  const matches = (query ? clients.filter((client) => client.name.toLowerCase().includes(query) || client.phone.includes(query)) : clients).slice(0, 6)
  const intervals = appointments.map((item) => ({
    id: item.id,
    staffId: item.staffId,
    date: item.date,
    start: parseMin(item.start),
    end: parseMin(item.start) + (services.find((svc) => svc.id === item.serviceId)?.minutes ?? 60),
    status: item.status,
  }))
  const busy = clashes(intervals, {
    staffId,
    date,
    start: startMin,
    end: startMin + duration,
    ignoreId: appt?.id,
  })
  const outside = person ? startMin < parseMin(person.workStart) || startMin + duration > parseMin(person.workEnd) : false
  const knownPhone = clientId ? clients.find((client) => client.id === clientId)?.phone ?? '' : phone
  const wa = knownPhone
    ? waLink(
        knownPhone,
        `Oi ${firstName(clientName || 'tudo bem')}, aqui é o ${business.name}. Seu horário de ${service?.name ?? 'atendimento'} está marcado para ${dayLabel(date)} às ${start}${person ? ` com ${person.name}` : ''}. Pode confirmar?`,
      )
    : ''
  const existingSale = appt ? sales.find((sale) => sale.appointmentId === appt.id) : undefined

  function persist() {
    const name = clientName.trim()
    if (!name) {
      setError('Informe o cliente.')
      return null
    }
    if (!serviceId || !staffId || !date || !start) {
      setError('Preencha serviço, profissional, data e hora.')
      return null
    }
    let cid = clientId
    let cname = name
    if (!cid) {
      const created = addClient({ name, phone: phone.trim(), email: email.trim(), notes: '', birthday: '', points: 0, allergies: '', credit: 0 })
      cid = created.id
      cname = created.name
    }
    const payload = { clientId: cid, clientName: cname, staffId, serviceId, date, start, status, notes: notes.trim() }
    if (draft.mode === 'create') {
      const first = addAppointment(payload)
      if (draft.waitId) removeWait(draft.waitId)
      if (repeatEvery > 0) {
        const count = Math.min(12, Math.max(1, Math.round(repeatTimes) || 1))
        for (let step = 1; step < count; step += 1) {
          addAppointment({ ...payload, date: addDays(date, repeatEvery * step), status: 'booked' })
        }
      }
      return first
    }
    updateAppointment(draft.id, payload)
    return { ...appt!, ...payload }
  }

  function openDoc() {
    if (draft.mode !== 'edit') return
    const saved = persist()
    if (!saved) return
    const chosen = services.find((item) => item.id === saved.serviceId)
    const pro = staff.find((item) => item.id === saved.staffId)
    setDesk({
      clientId: saved.clientId,
      clientName: saved.clientName,
      appointmentId: saved.id,
      date: saved.date,
      time: saved.start,
      serviceName: chosen?.name ?? '',
      staffName: pro?.name ?? '',
    })
  }

  function charge() {
    const saved = persist()
    if (!saved) return
    const chosen = services.find((item) => item.id === saved.serviceId)
    openCheckout({
      clientId: saved.clientId,
      clientName: saved.clientName,
      staffId: saved.staffId,
      appointmentId: saved.id,
      completeAppointment: saved.date <= todayStr(),
      lines: chosen ? [{ name: chosen.name, qty: 1, price: priceFor(chosen, saved.staffId, staffPrices), kind: 'service' }] : [],
    })
    onClose()
  }

  return (
    <>
    <Drawer
      title={draft.mode === 'create' ? 'Novo agendamento' : clientName || 'Agendamento'}
      onClose={onClose}
      closeOnEscape={!desk}
      footer={
        <>
          {draft.mode === 'edit' ? (
            <button
              type="button"
              className="btn danger"
              data-write=""
              onClick={() => {
                if (confirm('Excluir este agendamento?')) {
                  deleteAppointment(draft.id)
                  onClose()
                }
              }}
            >
              Excluir
            </button>
          ) : (
            <span />
          )}
          <span className="spacer" />
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn primary"
            data-write=""
            onClick={() => {
              if (persist()) onClose()
            }}
          >
            Salvar
          </button>
        </>
      }
    >
      <div className="stack">
        <div className="suggest-wrap">
          <Field label="Cliente">
            <input
              value={clientName}
              autoComplete="off"
              placeholder="Nome do cliente"
              onFocus={() => setSuggest(true)}
              onBlur={() => window.setTimeout(() => setSuggest(false), 160)}
              onChange={(e) => {
                setClientName(e.target.value)
                setClientId(null)
                setSuggest(true)
              }}
            />
          </Field>
          {suggest && matches.length ? (
            <div className="suggest">
              {matches.map((client) => (
                <button
                  type="button"
                  key={client.id}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setClientId(client.id)
                    setClientName(client.name)
                    setSuggest(false)
                  }}
                >
                  <strong>{client.name}</strong>
                  <small>{client.phone}</small>
                </button>
              ))}
            </div>
          ) : null}
        </div>
        {clientId && clients.find((client) => client.id === clientId)?.allergies ? (
          <p className="warn">Alergia: {clients.find((client) => client.id === clientId)?.allergies}</p>
        ) : null}
        {!clientId ? (
          <div className="split">
            <Field label="Telefone">
              <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(11) 90000-0000" />
            </Field>
            <Field label="E-mail">
              <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="opcional" />
            </Field>
          </div>
        ) : null}
        <Field label="Serviço">
          <select value={serviceId} onChange={(e) => setServiceId(e.target.value)}>
            {services.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} · {item.minutes} min · {money(priceFor(item, staffId, staffPrices))}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Profissional">
          <select value={staffId} onChange={(e) => setStaffId(e.target.value)}>
            {staff.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
                {item.bookable ? '' : ' (fora da agenda)'}
              </option>
            ))}
          </select>
        </Field>
        <div className="split">
          <Field label="Data">
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label={`Hora · até ${fmtMin(startMin + duration)}`}>
            <select value={start} onChange={(e) => setStart(e.target.value)}>
              {times.map((mins) => (
                <option key={mins} value={fmtMin(mins)}>
                  {fmtMin(mins)}
                </option>
              ))}
            </select>
          </Field>
        </div>
        {draft.mode === 'create' ? (
          <div className="split">
            <Field label="Repetir">
              <select value={String(repeatEvery)} onChange={(e) => setRepeatEvery(Number(e.target.value) as 0 | 7 | 14)}>
                <option value="0">Não</option>
                <option value="7">Toda semana</option>
                <option value="14">A cada 2 semanas</option>
              </select>
            </Field>
            {repeatEvery ? (
              <Field label="Quantidade">
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={repeatTimes}
                  onChange={(e) => setRepeatTimes(Math.min(12, Math.max(1, Math.round(Number(e.target.value) || 1))))}
                />
              </Field>
            ) : (
              <span />
            )}
          </div>
        ) : null}
        {draft.mode === 'create' && repeatEvery ? (
          <p className="hint">Inclui este horário. Os seguintes entram como marcados, no máximo 12.</p>
        ) : null}
        <div className="status-row" role="group" aria-label="Status">
          {STATUS_ORDER.map((item) => (
            <button type="button" key={item} className={status === item ? `pill on s-${item}` : `pill s-${item}`} disabled={readOnly} onClick={() => setStatus(item)}>
              {STATUS_LABEL[item]}
            </button>
          ))}
        </div>
        <Field label="Observações">
          <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Preferências, alergias, combinação de cor" />
        </Field>
        {draft.mode === 'edit' && appt ? (
          <MediaGallery ownerKind="appointment" ownerId={appt.id} />
        ) : (
          <p className="muted">Salve o horário para guardar fotos e vídeos deste procedimento.</p>
        )}
        {busy ? <p className="warn">Esse horário cruza com outro agendamento deste profissional.</p> : null}
        {outside ? <p className="warn">Fora do expediente de {person?.name}. Dá para salvar mesmo assim.</p> : null}
        {error ? <p className="warn">{error}</p> : null}
        {draft.mode === 'edit' ? (
          <div className="row">
            {existingSale ? (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  openSale(existingSale.id)
                  onClose()
                }}
              >
                Ver venda
              </button>
            ) : (
              <button type="button" className="btn primary" data-write="" onClick={charge}>
                Cobrar
              </button>
            )}
            <button type="button" className="btn" disabled={!wa} onClick={() => window.open(wa, '_blank', 'noopener')}>
              Confirmar no WhatsApp
            </button>
            <button type="button" className="btn" data-write="" onClick={openDoc}>
              Chamar documento
            </button>
          </div>
        ) : null}
      </div>
    </Drawer>
    {desk ? <DocumentDesk target={desk} onClose={() => setDesk(null)} /> : null}
    </>
  )
}
