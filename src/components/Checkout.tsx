import { useState } from 'react'
import { money, PAY_LABEL, PAY_ORDER } from '../format'
import { priceFor } from '../money'
import { useStore } from '../store'
import type { PayMethod, SaleItem } from '../types'
import { Drawer, Field } from './ui'

export function Checkout() {
  const { checkout, closeCheckout, services, products, sales, clients, loyalty, giftCards, staffPrices, addSale } = useStore()
  const [items, setItems] = useState<SaleItem[]>(checkout?.lines ?? [])
  const [tip, setTip] = useState(0)
  const [discount, setDiscount] = useState(0)
  const [usePoints, setUsePoints] = useState(0)
  const [useCredit, setUseCredit] = useState(0)
  const [giftCode, setGiftCode] = useState('')
  const [applyGift, setApplyGift] = useState(false)
  const [method, setMethod] = useState<PayMethod>('pix')
  const [clientName, setClientName] = useState(checkout?.clientName ?? '')
  const [error, setError] = useState('')
  const [saleId, setSaleId] = useState<string | null>(null)
  const request = checkout

  if (!request) return null
  const staffId = request.staffId

  const existing = request.appointmentId
    ? sales.find((sale) => sale.appointmentId === request.appointmentId)
    : undefined
  const done = saleId ? sales.find((sale) => sale.id === saleId) ?? existing : existing
  const sub = items.reduce((sum, item) => sum + item.price * item.qty, 0)
  const payer = request.clientId ? clients.find((client) => client.id === request.clientId) : undefined
  const spendRate = Math.max(1, loyalty.spendPerPoint || 1)
  const realRate = Math.max(1, loyalty.pointsPerReal || 1)
  const manual = Math.max(0, discount)
  const room = Math.max(0, sub - manual)
  const maxPoints = loyalty.enabled && payer ? Math.min(payer.points || 0, Math.floor(room * realRate)) : 0
  const pointsUsed = Math.min(Math.max(0, Math.floor(usePoints)), maxPoints)
  const pointsValue = Math.round((pointsUsed / realRate) * 100) / 100
  const due = Math.max(0, sub - manual - pointsValue + tip)
  const maxCredit = payer ? Math.min(payer.credit || 0, due) : 0
  const creditUsed = Math.min(Math.max(0, useCredit), maxCredit)
  const card = giftCards.find((item) => item.code.toUpperCase() === giftCode.trim().toUpperCase() && item.balance > 0)
  const maxGift = card ? Math.min(card.balance, Math.max(0, due - creditUsed)) : 0
  const giftUsed = applyGift && card ? maxGift : 0
  const total = Math.max(0, due - creditUsed - giftUsed)

  function addItem(value: string) {
    const [kind, id] = value.split(':')
    if (kind === 'service') {
      const service = services.find((item) => item.id === id)
      if (!service) return
      setItems((prev) => [...prev, { name: service.name, qty: 1, price: priceFor(service, staffId, staffPrices), kind: 'service' }])
    }
    if (kind === 'product') {
      const product = products.find((item) => item.id === id)
      if (!product) return
      setItems((prev) => [...prev, { name: product.name, qty: 1, price: product.price, kind: 'product', productId: product.id }])
    }
  }

  function charge() {
    if (!request) return
    const name = clientName.trim() || 'Cliente avulso'
    if (!items.length) {
      setError('Adicione pelo menos um item.')
      return
    }
    for (const item of items) {
      if (!item.productId) continue
      const product = products.find((entry) => entry.id === item.productId)
      if (product && item.qty > product.stock) {
        setError(`Estoque de ${product.name}: ${product.stock}.`)
        return
      }
    }
    const sale = addSale({
      appointmentId: request.appointmentId,
      clientId: request.clientId,
      clientName: name,
      staffId: request.staffId,
      items,
      tip,
      discount: manual + pointsValue,
      pointsUsed,
      creditUsed,
      giftCardId: giftUsed ? card?.id ?? null : null,
      giftUsed,
      method,
      completeAppointment: request.completeAppointment,
    })
    setSaleId(sale.id)
    setError('')
  }

  return (
    <Drawer
      title={done ? 'Recibo' : 'Receber pagamento'}
      onClose={closeCheckout}
      footer={
        done ? (
          <button type="button" className="btn primary" onClick={closeCheckout}>
            Fechar
          </button>
        ) : (
          <>
            <button type="button" className="btn" onClick={closeCheckout}>
              Cancelar
            </button>
            <button type="button" className="btn primary" data-write="" onClick={charge}>
              Receber {money(total)}
            </button>
          </>
        )
      }
    >
      {done ? (
        <div className="receipt">
          <p className="receipt-ok">Pagamento registrado</p>
          <h3>{money(done.total)}</h3>
          <p>{done.clientName}</p>
          <ul>
            {done.items.map((item, index) => (
              <li key={`${item.name}-${index}`}>
                <span>
                  {item.qty}× {item.name}
                </span>
                <span>{money(item.price * item.qty)}</span>
              </li>
            ))}
          </ul>
          <p className="muted">
            {PAY_LABEL[done.method]}
            {done.tip ? ` · gorjeta ${money(done.tip)}` : ''}
            {done.discount ? ` · desconto ${money(done.discount)}` : ''}
            {done.pointsUsed ? ` · ${done.pointsUsed} pontos` : ''}
            {done.pointsEarned ? ` · +${done.pointsEarned} pontos` : ''}
            {done.creditUsed ? ` · crédito ${money(done.creditUsed)}` : ''}
            {done.giftUsed ? ` · vale ${money(done.giftUsed)}` : ''}
          </p>
        </div>
      ) : (
        <div className="stack">
          <Field label="Cliente">
            <input value={clientName} onChange={(e) => setClientName(e.target.value)} placeholder="Nome de quem está pagando" />
          </Field>
          <div className="lines">
            {items.map((item, index) => (
              <div className="line" key={`${item.name}-${index}`}>
                <div>
                  <strong>{item.name}</strong>
                  <small>{money(item.price)}</small>
                </div>
                <div className="qty">
                  <button type="button" data-write="" onClick={() => setItems((prev) => prev.map((entry, i) => (i === index ? { ...entry, qty: Math.max(1, entry.qty - 1) } : entry)))}>
                    −
                  </button>
                  <span>{item.qty}</span>
                  <button type="button" data-write="" onClick={() => setItems((prev) => prev.map((entry, i) => (i === index ? { ...entry, qty: entry.qty + 1 } : entry)))}>
                    +
                  </button>
                </div>
                <button type="button" className="text-btn" data-write="" onClick={() => setItems((prev) => prev.filter((_, i) => i !== index))}>
                  tirar
                </button>
              </div>
            ))}
          </div>
          <Field label="Adicionar">
            <select defaultValue="" onChange={(e) => { addItem(e.target.value); e.target.value = '' }}>
              <option value="">Escolha um serviço ou produto</option>
              <optgroup label="Serviços">
                {services.map((service) => (
                  <option key={service.id} value={`service:${service.id}`}>
                    {service.name} · {money(priceFor(service, staffId, staffPrices))}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Produtos">
                {products.map((product) => (
                  <option key={product.id} value={`product:${product.id}`}>
                    {product.name} · {money(product.price)} · estoque {product.stock}
                  </option>
                ))}
              </optgroup>
            </select>
          </Field>
          {loyalty.enabled && payer ? (
            <Field label={`Pontos de ${payer.name} · ${payer.points} disponíveis`}>
              <input
                type="number"
                min={0}
                max={maxPoints}
                value={pointsUsed}
                onChange={(e) => setUsePoints(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
              />
            </Field>
          ) : null}
          {loyalty.enabled && payer ? (
            <p className="hint">
              {pointsUsed ? `${pointsUsed} pontos viram ${money(pointsValue)} de desconto. ` : ''}
              Cada R$ {spendRate} pagos geram 1 ponto. {realRate} pontos valem R$ 1. A gorjeta não entra.
            </p>
          ) : null}
          {payer && payer.credit > 0 ? (
            <Field label={`Crédito de ${payer.name} · ${money(payer.credit)}`}>
              <input
                type="number"
                min={0}
                max={maxCredit}
                step="0.01"
                value={creditUsed}
                onChange={(e) => setUseCredit(Math.max(0, Number(e.target.value) || 0))}
              />
            </Field>
          ) : null}
          <Field label="Vale presente">
            <input value={giftCode} onChange={(e) => { setGiftCode(e.target.value); setApplyGift(false) }} placeholder="Código" />
          </Field>
          {giftCode.trim() ? (
            <button type="button" className="btn" data-write="" onClick={() => setApplyGift(true)}>
              {card ? `Usar ${money(maxGift)}` : 'Vale não encontrado'}
            </button>
          ) : null}
          {payer?.allergies ? <p className="warn">Alergia: {payer.allergies}</p> : null}
          <div className="split">
            <Field label="Desconto">
              <input type="number" min={0} step="0.01" value={discount} onChange={(e) => setDiscount(Number(e.target.value) || 0)} />
            </Field>
            <Field label="Gorjeta">
              <input type="number" min={0} step="0.01" value={tip} onChange={(e) => setTip(Number(e.target.value) || 0)} />
            </Field>
          </div>
          <div className="tip-row">
            <button type="button" onClick={() => setTip(0)}>Sem gorjeta</button>
            <button type="button" onClick={() => setTip(Math.round(sub * 0.1))}>10%</button>
            <button type="button" onClick={() => setTip(Math.round(sub * 0.15))}>15%</button>
          </div>
          <div className="pay" role="group" aria-label="Forma de pagamento">
            {PAY_ORDER.map((id) => (
              <button type="button" key={id} className={method === id ? 'on' : ''} onClick={() => setMethod(id)}>
                {PAY_LABEL[id]}
              </button>
            ))}
          </div>
          <p className="total-line">
            <span>Total</span>
            <strong>{money(total)}</strong>
          </p>
          {error ? <p className="warn">{error}</p> : null}
        </div>
      )}
    </Drawer>
  )
}
