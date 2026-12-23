import { useState } from 'react'
import { Drawer, Field } from '../components/ui'
import { fmtMin, initials, money, PALETTE, parseMin } from '../format'
import { useStore } from '../store'
import type { Staff } from '../types'

const empty = (): Omit<Staff, 'id'> => ({
  name: '',
  role: 'Profissional',
  color: PALETTE[0],
  email: '',
  phone: '',
  bookable: true,
  workStart: '09:00',
  workEnd: '18:00',
  commissionPercent: 0,
})

export function Team() {
  const { staff, services, staffPrices, appointments, business, addStaff, updateStaff, setStaffPrices } = useStore()
  const [form, setForm] = useState<(Omit<Staff, 'id'> & { id?: string }) | null>(null)
  const [prices, setPrices] = useState<Record<string, string>>({})
  const hours = Array.from({ length: 17 }, (_, index) => (index + 6) * 60)

  function save() {
    if (!form || !form.name.trim()) return
    if (parseMin(form.workStart) >= parseMin(form.workEnd)) return
    const payload = {
      ...form,
      name: form.name.trim(),
      role: form.role.trim() || 'Profissional',
      commissionPercent: Math.min(100, Math.max(0, Math.round(form.commissionPercent || 0))),
    }
    if (form.id) {
      updateStaff(form.id, payload)
      setStaffPrices(
        form.id,
        Object.entries(prices).flatMap(([serviceId, raw]) => {
          if (!raw.trim()) return []
          const price = Number(raw)
          if (!Number.isFinite(price) || price < 0) return []
          return [{ staffId: form.id!, serviceId, price }]
        }),
      )
    } else addStaff(payload)
    setForm(null)
  }

  function open(person: Staff) {
    const map: Record<string, string> = {}
    for (const row of staffPrices) if (row.staffId === person.id) map[row.serviceId] = String(row.price)
    setPrices(map)
    setForm({ ...person })
  }

  return (
    <section className="page">
      <div className="page-head">
        <p className="lede">Quem aparece na agenda e em quais horários pode ser reservado.</p>
        {business.status === 'trial' && staff.length >= 10 ? (
          <p className="warn">O teste grátis permite até 10 profissionais.</p>
        ) : (
          <button type="button" className="btn primary" data-write="" onClick={() => setForm({ ...empty(), color: PALETTE[staff.length % PALETTE.length] })}>Adicionar</button>
        )}
      </div>
      <div className="team-grid">
        {staff.map((person) => {
          const count = appointments.filter((appt) => appt.staffId === person.id && appt.status !== 'cancelled').length
          return (
            <button
              type="button"
              className="team-card"
              key={person.id}
              onClick={() => open(person)}
            >
              <i style={{ background: person.color }}>{initials(person.name)}</i>
              <strong>{person.name}</strong>
              <span>{person.role}</span>
              <small>
                {person.workStart}–{person.workEnd} · {count} horários
                {person.commissionPercent ? ` · comissão ${person.commissionPercent}%` : ''}
              </small>
              {!person.bookable ? <em>Fora da agenda</em> : null}
            </button>
          )
        })}
      </div>
      {form ? (
        <Drawer
          title={form.id ? form.name || 'Profissional' : 'Novo profissional'}
          onClose={() => setForm(null)}
          footer={<button type="button" className="btn primary" data-write="" onClick={save}>Salvar</button>}
        >
          <div className="stack">
            <Field label="Nome"><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="Função"><input value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} /></Field>
            <div className="split">
              <Field label="E-mail"><input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
              <Field label="Telefone"><input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
            </div>
            <div className="split">
              <Field label="Entra">
                <select value={form.workStart} onChange={(e) => setForm({ ...form, workStart: e.target.value })}>
                  {hours.map((mins) => <option key={mins} value={fmtMin(mins)}>{fmtMin(mins)}</option>)}
                </select>
              </Field>
              <Field label="Sai">
                <select value={form.workEnd} onChange={(e) => setForm({ ...form, workEnd: e.target.value })}>
                  {hours.map((mins) => <option key={mins} value={fmtMin(mins)}>{fmtMin(mins)}</option>)}
                </select>
              </Field>
            </div>
            <div className="swatches" role="group" aria-label="Cor na agenda">
              {PALETTE.map((color) => (
                <button type="button" key={color} className={form.color === color ? 'on' : ''} style={{ background: color }} onClick={() => setForm({ ...form, color })} aria-label={color} />
              ))}
            </div>
            <Field label="Comissão sobre serviços (%)">
              <input
                type="number"
                min={0}
                max={100}
                value={form.commissionPercent}
                onChange={(e) => setForm({ ...form, commissionPercent: Number(e.target.value) || 0 })}
              />
            </Field>
            {form.id ? (
              <>
                <h3>Preço deste profissional</h3>
                <p className="hint">Em branco usa o preço do serviço.</p>
                {services.map((service) => (
                  <Field key={service.id} label={`${service.name} · tabela ${money(service.price)}`}>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={prices[service.id] ?? ''}
                      placeholder={String(service.price)}
                      onChange={(e) => setPrices((prev) => ({ ...prev, [service.id]: e.target.value }))}
                    />
                  </Field>
                ))}
              </>
            ) : null}
            <label className="check">
              <input type="checkbox" checked={form.bookable} onChange={(e) => setForm({ ...form, bookable: e.target.checked })} />
              Aparece na agenda e no link de agendamento
            </label>
            {parseMin(form.workStart) >= parseMin(form.workEnd) ? <p className="warn">O fim do expediente precisa ser depois do início.</p> : null}
          </div>
        </Drawer>
      ) : null}
    </section>
  )
}
