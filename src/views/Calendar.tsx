import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { AppointmentDrawer } from '../components/AppointmentDrawer'
import { Waitlist } from '../components/Waitlist'
import { Icon } from '../components/Icon'
import {
  addDays,
  dayLabel,
  BRAND_COLOR,
  dayNumber,
  firstName,
  fmtMin,
  initials,
  money,
  parseMin,
  STATUS_LABEL,
  todayStr,
  weekdayShort,
} from '../format'
import { layoutLanes } from '../logic'
import { priceFor } from '../money'
import { dueNotices } from '../crm'
import { useStore } from '../store'
import type { Appointment, Draft } from '../types'

const HOUR_PX = 92
const PPM = HOUR_PX / 60
const PAD = 14

type Mode = 'day' | 'week' | 'list'
type Ghost = {
  id: string
  startMin: number
  staffId: string
  date: string
  moved: boolean
  offsetY: number
  originX: number
  originY: number
  originStart: number
  originStaff: string
  originDate: string
}

function weekDates(date: string) {
  const [y, m, d] = date.split('-').map(Number)
  const weekday = new Date(y, m - 1, d).getDay()
  const start = addDays(date, -((weekday + 6) % 7))
  return Array.from({ length: 7 }, (_, index) => addDays(start, index))
}

export function Calendar() {
  const { business, staff, services, staffPrices, appointments, sales, clients, crm, outreach, waitlist, updateAppointment, demo, readOnly } = useStore()
  const [date, setDate] = useState(todayStr)
  const [mode, setMode] = useState<Mode>('day')
  const [staffFilter, setStaffFilter] = useState('all')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [waitOpen, setWaitOpen] = useState(false)
  const [banner, setBanner] = useState(() => localStorage.getItem('frexa.banner') !== '1')
  const [ghost, setGhost] = useState<Ghost | null>(null)
  const ghostRef = useRef<Ghost | null>(null)
  const suppress = useRef(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const bag = useRef<{
    openMin: number
    closeMin: number
    durationOf: (id: string) => number
    save: (ghost: Ghost) => void
    edit: (id: string) => void
  }>({
    openMin: business.openMin,
    closeMin: business.closeMin,
    durationOf: () => 60,
    save: () => {},
    edit: () => {},
  })

  bag.current = {
    openMin: business.openMin,
    closeMin: business.closeMin,
    durationOf: (id) => {
      const appt = appointments.find((item) => item.id === id)
      return services.find((service) => service.id === appt?.serviceId)?.minutes ?? 60
    },
    save: (next) => updateAppointment(next.id, { start: fmtMin(next.startMin), staffId: next.staffId, date: next.date }),
    edit: (id) => setDraft({ mode: 'edit', id }),
  }

  useEffect(() => {
    function read() {
      const id = sessionStorage.getItem('frexa.prefillClient')
      if (!id) return
      sessionStorage.removeItem('frexa.prefillClient')
      const person = staff.find((item) => item.bookable) ?? staff[0]
      if (!person || readOnly) return
      const now = new Date()
      let startMin = Math.ceil((now.getHours() * 60 + now.getMinutes()) / 15) * 15
      if (startMin < business.openMin) startMin = business.openMin
      if (startMin >= business.closeMin) startMin = business.openMin
      setDate(todayStr())
      setMode('day')
      setDraft({ mode: 'create', date: todayStr(), start: fmtMin(startMin), staffId: person.id, clientId: id })
    }
    read()
    window.addEventListener('frexa-prefill', read)
    return () => window.removeEventListener('frexa-prefill', read)
  }, [staff, business.openMin, business.closeMin, readOnly])

  useEffect(() => {
    function move(e: PointerEvent) {
      const current = ghostRef.current
      if (!current) return
      const el = document.elementFromPoint(e.clientX, e.clientY)
      const col = el?.closest('[data-col]') as HTMLElement | null
      if (!col) return
      if (!current.moved && Math.hypot(e.clientX - current.originX, e.clientY - current.originY) < 8) return
      const rect = col.getBoundingClientRect()
      const y = e.clientY - rect.top - current.offsetY
      const open = bag.current.openMin
      const close = bag.current.closeMin
      const duration = bag.current.durationOf(current.id)
      let startMin = Math.round((open + (y - PAD) / PPM) / 15) * 15
      if (startMin < open) startMin = open
      if (startMin + duration > close) startMin = Math.max(open, Math.floor((close - duration) / 15) * 15)
      const staffId = col.dataset.staff || current.staffId
      const nextDate = col.dataset.date || current.date
      const moved = current.moved || startMin !== current.originStart || staffId !== current.originStaff || nextDate !== current.originDate
      const next = { ...current, startMin, staffId, date: nextDate, moved }
      ghostRef.current = next
      setGhost(next)
    }
    function up() {
      const current = ghostRef.current
      if (!current) return
      ghostRef.current = null
      setGhost(null)
      suppress.current = true
      window.setTimeout(() => {
        suppress.current = false
      }, 0)
      if (current.moved) bag.current.save(current)
      else bag.current.edit(current.id)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
  }, [])

  useEffect(() => {
    const el = scrollRef.current
    if (!el || mode === 'list' || date !== todayStr()) return
    const now = new Date().getHours() * 60 + new Date().getMinutes()
    el.scrollTop = Math.max(0, PAD + (now - business.openMin) * PPM - 48)
  }, [date, mode, business.openMin])

  const today = todayStr()
  const notices = dueNotices({ today, company: business.name, clients, services, appointments, crm, outreach })
  const days = mode === 'week' ? weekDates(date) : [date]
  const people = (staffFilter === 'all' ? staff : staff.filter((person) => person.id === staffFilter)).filter((person) => {
    if (person.bookable) return true
    return appointments.some((appt) => appt.staffId === person.id && appt.date === date && appt.status !== 'cancelled')
  })

  type Col = {
    key: string
    date: string
    staffId: string
    title: string
    subtitle: string
    color: string
    workStart?: string
    workEnd?: string
    mark: string
  }

  const cols: Col[] =
    mode === 'week'
      ? days.map((day) => ({
          key: day,
          date: day,
          staffId: staffFilter === 'all' ? '' : staffFilter,
          title: weekdayShort(day),
          subtitle: String(dayNumber(day)),
          color: day === today ? BRAND_COLOR : '#a8a29e',
          mark: '',
        }))
      : people.map((person) => ({
          key: person.id,
          date,
          staffId: person.id,
          title: person.name,
          subtitle: person.role,
          color: person.color,
          workStart: person.workStart,
          workEnd: person.workEnd,
          mark: initials(person.name),
        }))

  function place(appt: Appointment) {
    if (ghost?.id === appt.id) return { ...appt, date: ghost.date, staffId: ghost.staffId, start: fmtMin(ghost.startMin) }
    return appt
  }

  const rangeAppts = appointments
    .filter((appt) => days.includes(appt.date) && appt.status !== 'cancelled')
    .filter((appt) => staffFilter === 'all' || appt.staffId === staffFilter)
  const inService = rangeAppts.filter((appt) => appt.status === 'in_service' || appt.status === 'arrived').length
  const billed = sales
    .filter((sale) => days.includes(sale.createdAt.slice(0, 10)) && !sale.refundedAt)
    .filter((sale) => staffFilter === 'all' || sale.staffId === staffFilter)
    .reduce((sum, sale) => sum + sale.total, 0)
  const due = rangeAppts
    .filter((appt) => appt.status !== 'no_show' && appt.status !== 'completed' && !sales.some((sale) => sale.appointmentId === appt.id))
    .reduce((sum, appt) => {
      const service = services.find((item) => item.id === appt.serviceId)
      return sum + (service ? priceFor(service, appt.staffId, staffPrices) : 0)
    }, 0)

  const nowMinutes = new Date().getHours() * 60 + new Date().getMinutes()
  const showNow = mode === 'day' && date === today && nowMinutes >= business.openMin && nowMinutes <= business.closeMin

  function onColClick(e: ReactMouseEvent<HTMLDivElement>, col: Col) {
    if (readOnly || suppress.current) return
    if ((e.target as HTMLElement).closest('.appt')) return
    const rect = e.currentTarget.getBoundingClientRect()
    const y = e.clientY - rect.top
    let startMin = Math.round((business.openMin + (y - PAD) / PPM) / 15) * 15
    const fallback = services[0]?.minutes ?? 60
    if (startMin < business.openMin) startMin = business.openMin
    if (startMin + fallback > business.closeMin) startMin = Math.max(business.openMin, Math.floor((business.closeMin - fallback) / 15) * 15)
    const staffId = col.staffId || (staffFilter !== 'all' ? staffFilter : staff.find((person) => person.bookable)?.id ?? staff[0]?.id)
    if (!staffId) return
    setDraft({ mode: 'create', date: col.date, start: fmtMin(startMin), staffId })
  }

  function onDown(e: ReactPointerEvent<HTMLDivElement>, appt: Appointment) {
    if (e.button !== 0) return
    e.stopPropagation()
    if (readOnly) {
      setDraft({ mode: 'edit', id: appt.id })
      return
    }
    const rect = e.currentTarget.getBoundingClientRect()
    const next: Ghost = {
      id: appt.id,
      startMin: parseMin(appt.start),
      staffId: appt.staffId,
      date: appt.date,
      moved: false,
      offsetY: e.clientY - rect.top,
      originX: e.clientX,
      originY: e.clientY,
      originStart: parseMin(appt.start),
      originStaff: appt.staffId,
      originDate: appt.date,
    }
    ghostRef.current = next
    setGhost(next)
  }

  const height = PAD + (business.closeMin - business.openMin) * PPM + 24
  const minWidth = 72 + Math.max(cols.length, 1) * 176
  const listItems = appointments
    .map(place)
    .filter((appt) => appt.date === date && (staffFilter === 'all' || appt.staffId === staffFilter))
    .sort((a, b) => a.start.localeCompare(b.start))

  return (
    <section className="page agenda">
      {demo && banner ? (
        <div className="banner">
          <p>Agenda de demonstração do {business.name}. Troque os dados quando quiser, ou zere tudo em Ajustes.</p>
          <button
            type="button"
            onClick={() => {
              localStorage.setItem('frexa.banner', '1')
              setBanner(false)
            }}
          >
            Entendi
          </button>
        </div>
      ) : null}
      <div className="cal-tools">
        <div className="row">
          <button type="button" className="btn" onClick={() => setDate(today)}>
            Hoje
          </button>
          <button type="button" className="icon-btn" aria-label="Anterior" onClick={() => setDate(addDays(date, mode === 'week' ? -7 : -1))}>
            ‹
          </button>
          <button type="button" className="icon-btn" aria-label="Próximo" onClick={() => setDate(addDays(date, mode === 'week' ? 7 : 1))}>
            ›
          </button>
          <p className="date-title">{mode === 'week' ? `Semana de ${dayLabel(days[0])}` : dayLabel(date)}</p>
          {notices.length ? (
            <a className="text-btn" href="#marketing">
              {notices.length === 1 ? '1 aviso de cliente' : `${notices.length} avisos de clientes`}
            </a>
          ) : null}
        </div>
        <div className="row">
          <select value={staffFilter} onChange={(e) => setStaffFilter(e.target.value)} aria-label="Profissional">
            <option value="all">Toda a equipe</option>
            {staff.map((person) => (
              <option key={person.id} value={person.id}>
                {person.name}
              </option>
            ))}
          </select>
          <div className="seg">
            {(['day', 'week', 'list'] as Mode[]).map((item) => (
              <button type="button" key={item} className={mode === item ? 'on' : ''} onClick={() => setMode(item)}>
                {item === 'day' ? 'Dia' : item === 'week' ? 'Semana' : 'Lista'}
              </button>
            ))}
          </div>
          <button type="button" className="btn" onClick={() => setWaitOpen(true)}>
            Fila ({waitlist.length})
          </button>
          <button
            type="button"
            className="btn primary"
            data-write=""
            onClick={() => {
              const person = staff.find((item) => item.bookable) ?? staff[0]
              if (!person) return
              setDraft({ mode: 'create', date, start: fmtMin(Math.max(business.openMin, parseMin(person.workStart))), staffId: person.id })
            }}
          >
            <Icon name="plus" /> Novo
          </button>
        </div>
      </div>
      <div className="stats">
        <div className="stat">
          <b>{rangeAppts.length}</b>
          <span>na agenda</span>
        </div>
        <div className="stat">
          <b>{inService}</b>
          <span>em atendimento</span>
        </div>
        <div className="stat">
          <b>{money(billed)}</b>
          <span>faturado</span>
        </div>
        <div className="stat">
          <b>{money(due)}</b>
          <span>a receber</span>
        </div>
      </div>
      {mode === 'list' ? (
        <div className="day-list">
          {listItems.length === 0 ? <p className="empty">Nenhum horário neste dia.</p> : null}
          {listItems.map((appt) => {
            const person = staff.find((item) => item.id === appt.staffId)
            const service = services.find((item) => item.id === appt.serviceId)
            return (
              <button type="button" className="day-row" key={appt.id} onClick={() => setDraft({ mode: 'edit', id: appt.id })}>
                <i style={{ background: person?.color ?? '#a8a29e' }} />
                <b>{appt.start}</b>
                <span>{appt.clientName}</span>
                <span className="muted">{service?.name}</span>
                <span className="muted">{person ? firstName(person.name) : ''}</span>
                <em className={`pill s-${appt.status}`}>{STATUS_LABEL[appt.status]}</em>
              </button>
            )
          })}
        </div>
      ) : cols.length === 0 ? (
        <p className="empty">Cadastre um profissional em Equipe para abrir a agenda.</p>
      ) : (
        <div className="cal-scroll" ref={scrollRef}>
          <div style={{ minWidth }}>
            <div className="cal-head">
              <div className="head-gutter" />
              <div className="head-cols" style={{ gridTemplateColumns: `repeat(${cols.length}, minmax(176px, 1fr))` }}>
                {cols.map((col) => (
                  <div className={`head-staff ${col.date === today ? 'is-today' : ''}`} key={col.key}>
                    {col.mark ? <i style={{ background: col.color }}>{col.mark}</i> : <i style={{ background: col.color }}>{col.subtitle}</i>}
                    <div>
                      <strong>{col.title}</strong>
                      <small>{col.mark ? col.subtitle : ''}</small>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="cal-body" style={{ height }}>
              <div className="gutter">
                {Array.from({ length: Math.floor((business.closeMin - business.openMin) / 60) + 1 }, (_, index) => {
                  const mins = business.openMin + index * 60
                  if (mins > business.closeMin) return null
                  return (
                    <span key={mins} className="tick" style={{ top: PAD + (mins - business.openMin) * PPM }}>
                      {fmtMin(mins)}
                    </span>
                  )
                })}
              </div>
              <div className="cols" style={{ gridTemplateColumns: `repeat(${cols.length}, minmax(176px, 1fr))` }}>
                <div className="grid-lines" aria-hidden="true">
                  {Array.from({ length: (business.closeMin - business.openMin) / 15 }, (_, index) => {
                    const mins = business.openMin + index * 15
                    return <div key={mins} className={mins % 60 === 0 ? 'slot-line hour' : 'slot-line'} style={{ top: PAD + (mins - business.openMin) * PPM }} />
                  })}
                </div>
                {showNow ? <div className="now" style={{ top: PAD + (nowMinutes - business.openMin) * PPM }}><span>{fmtMin(nowMinutes)}</span></div> : null}
                {cols.map((col) => {
                  const blocks = appointments.map(place).filter((appt) => appt.date === col.date && (col.staffId ? appt.staffId === col.staffId : staffFilter === 'all' || appt.staffId === staffFilter))
                  const lanes = new Map(
                    layoutLanes(
                      blocks.map((appt) => ({
                        id: appt.id,
                        start: parseMin(appt.start),
                        end: parseMin(appt.start) + (services.find((service) => service.id === appt.serviceId)?.minutes ?? 60),
                      })),
                    ).map((lane) => [lane.id, lane]),
                  )
                  const workStart = col.workStart ? parseMin(col.workStart) : business.openMin
                  const workEnd = col.workEnd ? parseMin(col.workEnd) : business.closeMin
                  return (
                    <div key={col.key} className="col" data-col="" data-date={col.date} data-staff={col.staffId} onClick={(e) => onColClick(e, col)}>
                      {col.workStart ? (
                        <>
                          <div className="off" style={{ top: 0, height: Math.max(0, PAD + (workStart - business.openMin) * PPM) }} />
                          <div className="off" style={{ top: PAD + Math.max(0, workEnd - business.openMin) * PPM, bottom: 0 }} />
                        </>
                      ) : null}
                      {blocks.map((appt) => {
                        const service = services.find((item) => item.id === appt.serviceId)
                        const person = staff.find((item) => item.id === appt.staffId)
                        const allergic = clients.find((client) => client.id === appt.clientId)?.allergies
                        const startMin = parseMin(appt.start)
                        const minutes = service?.minutes ?? 60
                        const lane = lanes.get(appt.id)
                        const count = lane?.lanes ?? 1
                        const index = lane?.lane ?? 0
                        return (
                          <div
                            key={appt.id}
                            className={`appt s-${appt.status} ${ghost?.id === appt.id ? 'is-dragging' : ''}`}
                            style={{
                              top: PAD + (startMin - business.openMin) * PPM,
                              height: Math.max(26, minutes * PPM - 4),
                              width: `calc(${100 / count}% - 8px)`,
                              left: `calc(${index * (100 / count)}% + 4px)`,
                              background: appt.status === 'no_show' ? '#9f1239' : appt.status === 'cancelled' ? '#e7e5e4' : person?.color ?? '#44403c',
                            }}
                            onPointerDown={(e) => onDown(e, appointments.find((item) => item.id === appt.id) ?? appt)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') setDraft({ mode: 'edit', id: appt.id })
                            }}
                            role="button"
                            tabIndex={0}
                            aria-label={`${appt.clientName}, ${service?.name ?? 'serviço'}, ${appt.start}${allergic ? `, alergia ${allergic}` : ''}`}
                          >
                            <strong>{appt.clientName}</strong>
                            <small>
                              {service?.name} · {appt.start}
                              {mode === 'week' && person ? ` · ${firstName(person.name)}` : ''}
                              {allergic ? ' · alergia' : ''}
                            </small>
                          </div>
                        )
                      })}
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        </div>
      )}
      {waitOpen ? (
        <Waitlist
          date={date}
          onClose={() => setWaitOpen(false)}
          onBook={(next) => {
            setWaitOpen(false)
            setDraft(next)
          }}
        />
      ) : null}
      {draft ? <AppointmentDrawer draft={draft} onClose={() => setDraft(null)} /> : null}
    </section>
  )
}
