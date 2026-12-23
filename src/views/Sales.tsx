import { useEffect, useState } from 'react'
import { Drawer, Field } from '../components/ui'
import { addDays, formatWhen, money, PAY_LABEL, PAY_ORDER, todayStr } from '../format'
import { useStore } from '../store'
import type { PayMethod } from '../types'

type Range = 'today' | 'week' | 'month' | 'all'

export function Sales() {
  const { sales, staff, openCheckout, refundSale, issueGiftCard } = useStore()
  const [range, setRange] = useState<Range>('today')
  const [openId, setOpenId] = useState<string | null>(null)
  const [reason, setReason] = useState('Estorno pedido pelo cliente')
  const [giftOpen, setGiftOpen] = useState(false)
  const [giftValue, setGiftValue] = useState('100')
  const [giftCode, setGiftCode] = useState('')
  const [giftMethod, setGiftMethod] = useState<PayMethod>('pix')
  const [giftError, setGiftError] = useState('')
  const today = todayStr()
  const from = range === 'today' ? today : range === 'week' ? addDays(today, -6) : range === 'month' ? addDays(today, -29) : '0000-01-01'

  useEffect(() => {
    function read() {
      const id = sessionStorage.getItem('frexa.openSale')
      if (!id) return
      sessionStorage.removeItem('frexa.openSale')
      setOpenId(id)
      setRange('all')
    }
    read()
    window.addEventListener('frexa-open-sale', read)
    return () => window.removeEventListener('frexa-open-sale', read)
  }, [])

  const visible = sales.filter((sale) => sale.createdAt.slice(0, 10) >= from && sale.createdAt.slice(0, 10) <= today)
  const active = visible.filter((sale) => !sale.refundedAt)
  const total = active.reduce((sum, sale) => sum + sale.total, 0)
  const opened = sales.find((sale) => sale.id === openId)

  return (
    <section className="page">
      <div className="page-head">
        <div className="seg">
          {([['today', 'Hoje'], ['week', '7 dias'], ['month', '30 dias'], ['all', 'Tudo']] as [Range, string][]).map(([id, label]) => (
            <button type="button" key={id} className={range === id ? 'on' : ''} onClick={() => setRange(id)}>{label}</button>
          ))}
        </div>
        <button
          type="button"
          className="btn primary"
          data-write=""
          onClick={() => {
            const person = staff.find((item) => item.bookable) ?? staff[0]
            if (!person) return
            openCheckout({ clientId: null, clientName: '', staffId: person.id, appointmentId: null, completeAppointment: false, lines: [] })
          }}
        >
          Nova venda
        </button>
        <button type="button" className="btn" data-write="" onClick={() => { setGiftError(''); setGiftOpen(true) }}>Emitir vale</button>
      </div>
      <div className="stats">
        <div className="stat"><b>{money(total)}</b><span>no período</span></div>
        <div className="stat"><b>{active.length}</b><span>vendas</span></div>
        <div className="stat"><b>{active.length ? money(total / active.length) : money(0)}</b><span>ticket médio</span></div>
      </div>
      <div className="table" style={{ ['--cols' as string]: '1.1fr 1.2fr 1fr .8fr .8fr' }}>
        <div className="tr head"><span>Quando</span><span>Cliente</span><span>Profissional</span><span>Pagamento</span><span>Total</span></div>
        {visible.map((sale) => {
          const person = staff.find((item) => item.id === sale.staffId)
          return (
            <button type="button" className={`tr ${openId === sale.id ? 'on' : ''}`} key={sale.id} onClick={() => setOpenId(openId === sale.id ? null : sale.id)}>
              <span>{formatWhen(sale.createdAt)}</span>
              <span>{sale.clientName}</span>
              <span className="muted">{person?.name ?? '—'}</span>
              <span>{sale.refundedAt ? 'Estornado' : PAY_LABEL[sale.method]}</span>
              <span>{money(sale.total)}</span>
            </button>
          )
        })}
      </div>
      {visible.length === 0 ? <p className="empty">Nenhuma venda neste período.</p> : null}
      {opened ? (
        <article className="receipt inline">
          <h3>{opened.clientName}</h3>
          <ul>
            {opened.items.map((item, index) => (
              <li key={`${item.name}-${index}`}><span>{item.qty}× {item.name}</span><span>{money(item.price * item.qty)}</span></li>
            ))}
          </ul>
          <p>Gorjeta {money(opened.tip)} · desconto {money(opened.discount)}{opened.commission ? ` · comissão ${money(opened.commission)}` : ''}</p>
          <strong>{money(opened.total)} · {opened.refundedAt ? 'Estornado' : PAY_LABEL[opened.method]}</strong>
          {opened.refundedAt ? <p className="warn">{opened.refundReason || 'Estornado'} · {formatWhen(opened.refundedAt)}</p> : (
            <div className="stack">
              <Field label="Motivo do estorno">
                <input value={reason} onChange={(e) => setReason(e.target.value)} />
              </Field>
              <button type="button" className="btn danger" data-write="" onClick={() => { if (confirm('Estornar esta venda? O estoque, os pontos, o crédito e o vale voltam.')) refundSale(opened.id, reason) }}>
                Estornar
              </button>
            </div>
          )}
        </article>
      ) : null}
      {giftOpen ? (
        <Drawer
          title="Emitir vale"
          onClose={() => setGiftOpen(false)}
          footer={
            <button
              type="button"
              className="btn primary"
              data-write=""
              onClick={() => {
                const person = staff.find((item) => item.bookable) ?? staff[0]
                if (!person) return
                const card = issueGiftCard({
                  value: Number(giftValue) || 0,
                  code: giftCode,
                  method: giftMethod,
                  staffId: person.id,
                  clientId: null,
                  clientName: 'Vale presente',
                })
                if (!card) {
                  setGiftError('Informe um valor e um código que ainda não existe.')
                  return
                }
                setGiftOpen(false)
                setGiftCode('')
                setOpenId(null)
              }}
            >
              Emitir
            </button>
          }
        >
          <div className="stack">
            <Field label="Valor"><input type="number" min={1} step="0.01" value={giftValue} onChange={(e) => setGiftValue(e.target.value)} /></Field>
            <Field label="Código"><input value={giftCode} onChange={(e) => setGiftCode(e.target.value)} placeholder="Deixe vazio para gerar" /></Field>
            <Field label="Pagamento">
              <select value={giftMethod} onChange={(e) => setGiftMethod(e.target.value as PayMethod)}>
                {PAY_ORDER.map((method) => <option key={method} value={method}>{PAY_LABEL[method]}</option>)}
              </select>
            </Field>
            {giftError ? <p className="warn">{giftError}</p> : null}
          </div>
        </Drawer>
      ) : null}
    </section>
  )
}
