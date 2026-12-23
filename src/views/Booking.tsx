import { useEffect, useMemo, useState } from 'react'
import { BrandSignature } from '../components/BrandMark'
import { LogoMark } from '../components/LogoMark'
import { addDays, digits, fmtMin, initials, money, parseMin, todayStr } from '../format'
import { priceFor } from '../money'
import { availableSlots } from '../logic'
import { bookPublic, pullPublic } from '../remote'
import { useStore } from '../store'
import type { Staff, State } from '../types'

export function BookingAsk() {
  return (
    <main className="book">
      <div className="book-card">
        <h1>Agendamento</h1>
        <p className="lede">Peça o link do salão. Ele termina em #agendar/nome-do-salao e abre só aquele salão.</p>
      </div>
    </main>
  )
}

export function BookingMissing() {
  return (
    <main className="book">
      <div className="book-card">
        <h1>Link indisponível</h1>
        <p className="lede">Este link não está recebendo agendamentos. Peça o link atualizado do salão.</p>
      </div>
    </main>
  )
}

export function Booking({ slug = '' }: { slug?: string }) {
  const store = useStore()
  const [remote, setRemote] = useState<State | null>(null)
  const [phase, setPhase] = useState<'ask' | 'load' | 'missing' | 'ready'>(store.usingSupabase ? (slug ? 'load' : 'ask') : 'ready')
  const source = store.usingSupabase ? remote : store
  const business = source?.business ?? store.business
  const services = source?.services ?? []
  const staff = source?.staff ?? []
  const staffPrices = source?.staffPrices ?? []
  const appointments = source?.appointments ?? []
  const clients = source?.clients ?? []
  const { session, usingSupabase, addClient, addAppointment } = store
  const bookable = staff.filter((person) => person.bookable)

  useEffect(() => {
    if (!usingSupabase) {
      setPhase('ready')
      return
    }
    if (!slug) {
      setRemote(null)
      setPhase('ask')
      return
    }
    let cancel = false
    setPhase('load')
    void pullPublic(slug)
      .then((result) => {
        if (cancel) return
        if (!result) {
          setRemote(null)
          setPhase('missing')
          return
        }
        setRemote(result)
        setPhase('ready')
      })
      .catch(() => {
        if (cancel) return
        setRemote(null)
        setPhase('missing')
      })
    return () => {
      cancel = true
    }
  }, [slug, usingSupabase])
  const [serviceId, setServiceId] = useState(services[0]?.id ?? '')
  const [staffId, setStaffId] = useState('')
  const [date, setDate] = useState(todayStr())
  const [start, setStart] = useState<number | null>(null)
  const [step, setStep] = useState(0)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState<{ when: string; service: string; person: string } | null>(null)
  const service = services.find((item) => item.id === serviceId)
  const days = useMemo(() => Array.from({ length: 14 }, (_, index) => addDays(todayStr(), index)), [])

  function busy(person: Staff, day: string) {
    return appointments
      .filter((appt) => appt.staffId === person.id && appt.date === day && appt.status !== 'cancelled')
      .map((appt) => ({
        start: parseMin(appt.start),
        end: parseMin(appt.start) + (services.find((item) => item.id === appt.serviceId)?.minutes ?? 60),
      }))
  }

  function slotsFor(person: Staff, day: string) {
    if (!service) return []
    const slots = availableSlots({
      openMin: business.openMin,
      closeMin: business.closeMin,
      workStart: parseMin(person.workStart),
      workEnd: parseMin(person.workEnd),
      duration: service.minutes,
      busy: busy(person, day),
    })
    if (day !== todayStr()) return slots
    const minStart = Math.ceil((new Date().getHours() * 60 + new Date().getMinutes()) / 15) * 15
    return slots.filter((slot) => slot >= minStart)
  }

  const choices = staffId ? bookable.filter((person) => person.id === staffId) : bookable
  const times = Array.from(new Set(choices.flatMap((person) => slotsFor(person, date)))).sort((a, b) => a - b)

  function pickStaff(slot: number) {
    const pool = staffId ? bookable.filter((person) => person.id === staffId) : bookable
    return pool.find((person) => slotsFor(person, date).includes(slot))
  }

  function confirm() {
    if (!service) return
    if (name.trim().length < 2) {
      setError('Informe seu nome.')
      return
    }
    if (digits(phone).length < 8) {
      setError('Informe um telefone com DDD.')
      return
    }
    if (start === null) {
      setError('Escolha um horário.')
      return
    }
    const person = pickStaff(start)
    if (!person) {
      setError('Esse horário acabou de ser ocupado. Escolha outro.')
      setStep(2)
      return
    }
    const when = `${date.split('-').reverse().join('/')} às ${fmtMin(start)}`
    if (usingSupabase) {
      void bookPublic({
        slug,
        serviceId: service.id,
        staffId: person.id,
        date,
        start: fmtMin(start),
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim(),
      }).then((result) => {
        if (typeof result === 'string') {
          setError(result)
          return
        }
        setDone({ when, service: service.name, person: person.name })
        setError('')
        setStep(4)
      })
      return
    }
    const match = clients.find((client) => digits(client.phone).length >= 8 && digits(client.phone) === digits(phone))
    const client = match ?? addClient({ name: name.trim(), phone: phone.trim(), email: email.trim(), notes: '', birthday: '', points: 0, allergies: '', credit: 0 })
    addAppointment({
      clientId: client.id,
      clientName: client.name,
      staffId: person.id,
      serviceId: service.id,
      date,
      start: fmtMin(start),
      status: 'booked',
      notes: 'Agendado pelo link',
    })
    setDone({ when, service: service.name, person: person.name })
    setError('')
    setStep(4)
  }

  if (usingSupabase && phase === 'ask') return <BookingAsk />
  if (usingSupabase && phase === 'load') {
    return (
      <main className="book">
        <div className="book-card">
          <p>Carregando o salão…</p>
        </div>
      </main>
    )
  }
  if (usingSupabase && (phase === 'missing' || !remote)) return <BookingMissing />

  return (
    <main className="book">
      <header className="book-top">
        <a href={session ? '#agenda' : '#agenda'}>{session ? 'Voltar ao painel' : 'Área do salão'}</a>
      </header>
      <div className="book-card">
        <LogoMark name={business.name} logo={business.logo} />
        <p className="eyebrow">{business.city || 'Agendamento online'}</p>
        <div className="name-lockup">
          <h1>{business.name}</h1>
          <BrandSignature />
        </div>
        <p className="lede">Escolha o serviço, o profissional e o horário.</p>
        {done ? (
          <div className="done-box">
            <p className="receipt-ok">Horário reservado</p>
            <h2>{done.service}</h2>
            <p>{done.when}</p>
            <p>com {done.person}</p>
            <button type="button" className="btn primary" onClick={() => { setDone(null); setStep(0); setStart(null); setName(''); setPhone(''); setEmail('') }}>
              Agendar outro
            </button>
          </div>
        ) : (
          <>
            <ol className="steps">
              {['Serviço', 'Profissional', 'Horário', 'Seus dados'].map((label, index) => (
                <li key={label} className={index === step ? 'on' : index < step ? 'done' : ''}>{label}</li>
              ))}
            </ol>
            {step === 0 ? (
              <div className="choices">
                {services.map((item) => (
                  <button type="button" key={item.id} className={serviceId === item.id ? 'choice on' : 'choice'} onClick={() => { setServiceId(item.id); setStart(null); setStep(1) }}>
                    <strong>{item.name}</strong>
                    <span>{item.minutes} min · {money(staffId ? priceFor(item, staffId, staffPrices) : item.price)}</span>
                  </button>
                ))}
              </div>
            ) : null}
            {step === 1 ? (
              <div className="choices">
                <button type="button" className={staffId === '' ? 'choice on' : 'choice'} onClick={() => { setStaffId(''); setStart(null); setStep(2) }}>
                  <strong>Sem preferência</strong>
                  <span>O primeiro horário livre da equipe</span>
                </button>
                {bookable.map((person) => (
                  <button type="button" key={person.id} className={staffId === person.id ? 'choice on' : 'choice'} onClick={() => { setStaffId(person.id); setStart(null); setStep(2) }}>
                    <i style={{ background: person.color }}>{initials(person.name)}</i>
                    <strong>{person.name}</strong>
                    <span>
                      {person.role}
                      {service ? ` · ${money(priceFor(service, person.id, staffPrices))}` : ''}
                    </span>
                  </button>
                ))}
                {bookable.length === 0 ? <p className="empty">Nenhum profissional disponível para reserva.</p> : null}
              </div>
            ) : null}
            {step === 2 ? (
              <>
                <div className="day-chips">
                  {days.map((day) => (
                    <button type="button" key={day} className={date === day ? 'on' : ''} onClick={() => { setDate(day); setStart(null) }}>
                      <small>{new Date(`${day}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')}</small>
                      {Number(day.slice(8))}
                    </button>
                  ))}
                </div>
                <div className="times">
                  {times.length === 0 ? <p className="empty">Sem horários livres neste dia.</p> : null}
                  {times.map((slot) => (
                    <button type="button" key={slot} className={start === slot ? 'on' : ''} onClick={() => setStart(slot)}>{fmtMin(slot)}</button>
                  ))}
                </div>
              </>
            ) : null}
            {step === 3 ? (
              <div className="stack">
                <p className="summary">{service?.name} · {date.split('-').reverse().join('/')} · {start !== null ? fmtMin(start) : ''}</p>
                <label className="field"><span>Nome</span><input value={name} onChange={(e) => setName(e.target.value)} /></label>
                <label className="field"><span>Telefone</span><input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(11) 90000-0000" /></label>
                <label className="field"><span>E-mail</span><input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="opcional" /></label>
              </div>
            ) : null}
            {error ? <p className="warn">{error}</p> : null}
            {step > 0 && step < 4 ? (
              <div className="row">
                <button type="button" className="btn" onClick={() => { setError(''); setStep(step - 1) }}>Voltar</button>
                {step === 2 ? <button type="button" className="btn primary" disabled={start === null} onClick={() => setStep(3)}>Continuar</button> : null}
                {step === 3 ? <button type="button" className="btn primary" onClick={confirm}>Confirmar</button> : null}
              </div>
            ) : null}
          </>
        )}
      </div>
    </main>
  )
}
