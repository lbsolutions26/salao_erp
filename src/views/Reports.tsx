import { useState } from 'react'
import { addDays, firstName, money, PAY_LABEL, PAY_ORDER, todayStr, weekdayShort } from '../format'
import { useStore } from '../store'
import type { PayMethod } from '../types'

type Range = '7' | '30'

export function Reports() {
  const { sales, appointments, services, staff } = useStore()
  const [range, setRange] = useState<Range>('7')
  const today = todayStr()
  const days = Number(range)
  const from = addDays(today, -(days - 1))
  const dates = Array.from({ length: days }, (_, index) => addDays(from, index))
  const inRange = (date: string) => date >= from && date <= today
  const periodSales = sales.filter((sale) => inRange(sale.createdAt.slice(0, 10)) && !sale.refundedAt)
  const revenue = periodSales.reduce((sum, sale) => sum + sale.total, 0)
  const done = appointments.filter((appt) => inRange(appt.date) && appt.status === 'completed').length
  const missed = appointments.filter((appt) => inRange(appt.date) && appt.status === 'no_show').length
  const byDay = dates.map((date) => periodSales.filter((sale) => sale.createdAt.slice(0, 10) === date).reduce((sum, sale) => sum + sale.total, 0))
  const max = Math.max(...byDay, 1)
  const serviceMap = new Map<string, { qty: number; total: number }>()
  for (const sale of periodSales) {
    for (const item of sale.items) {
      if (item.kind !== 'service') continue
      const current = serviceMap.get(item.name) ?? { qty: 0, total: 0 }
      current.qty += item.qty
      current.total += item.price * item.qty
      serviceMap.set(item.name, current)
    }
  }
  const topServices = [...serviceMap.entries()].sort((a, b) => b[1].total - a[1].total).slice(0, 5)
  const payMap = new Map<PayMethod, number>()
  for (const method of PAY_ORDER) payMap.set(method, 0)
  for (const sale of periodSales) payMap.set(sale.method, (payMap.get(sale.method) ?? 0) + sale.total)

  return (
    <section className="page">
      <div className="page-head">
        <p className="lede">O que entrou no caixa e como a agenda andou.</p>
        <div className="seg">
          <button type="button" className={range === '7' ? 'on' : ''} onClick={() => setRange('7')}>7 dias</button>
          <button type="button" className={range === '30' ? 'on' : ''} onClick={() => setRange('30')}>30 dias</button>
        </div>
      </div>
      <div className="stats">
        <div className="stat"><b>{money(revenue)}</b><span>faturamento</span></div>
        <div className="stat"><b>{periodSales.length ? money(revenue / periodSales.length) : money(0)}</b><span>ticket médio</span></div>
        <div className="stat"><b>{done}</b><span>concluídos</span></div>
        <div className="stat"><b>{missed}</b><span>faltas</span></div>
      </div>
      <div className="panel">
        <h3>Faturamento por dia</h3>
        <div className="bars">
          {dates.map((date, index) => (
            <div className="bar-col" key={date} title={money(byDay[index])}>
              <div className="bar-track"><div className="bar" style={{ height: `${(byDay[index] / max) * 100}%` }} /></div>
              <span>{days === 7 ? weekdayShort(date) : date.slice(8)}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="split-panels">
        <div className="panel">
          <h3>Serviços</h3>
          {topServices.length === 0 ? <p className="empty">Sem vendas de serviço no período.</p> : null}
          {topServices.map(([name, info]) => (
            <div className="card-row static" key={name}><strong>{name}</strong><span>{info.qty}</span><span>{money(info.total)}</span></div>
          ))}
        </div>
        <div className="panel">
          <h3>Equipe</h3>
          {staff.map((person) => {
            const own = periodSales.filter((sale) => sale.staffId === person.id)
            const total = own.reduce((sum, sale) => sum + sale.total, 0)
            const commission = own.reduce((sum, sale) => sum + (sale.commission || 0), 0)
            const count = appointments.filter((appt) => appt.staffId === person.id && inRange(appt.date) && appt.status === 'completed').length
            return <div className="card-row static" key={person.id}><strong>{firstName(person.name)}</strong><span>{count} visitas</span><span>{money(total)} · comissão {money(commission)}</span></div>
          })}
        </div>
        <div className="panel">
          <h3>Pagamentos</h3>
          {PAY_ORDER.map((method) => (
            <div className="card-row static" key={method}><strong>{PAY_LABEL[method]}</strong><span>{money(payMap.get(method) ?? 0)}</span></div>
          ))}
          <p className="muted">{services.length} serviços no cardápio.</p>
        </div>
      </div>
    </section>
  )
}
