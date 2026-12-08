import type { SaleItem, Service, Staff, StaffPrice } from './types'

export function roundMoney(value: number) {
  return Math.round(value * 100) / 100
}

export function priceFor(service: Service, staffId: string, prices: StaffPrice[]) {
  const found = prices.find((item) => item.staffId === staffId && item.serviceId === service.id)
  return found ? found.price : service.price
}

export function commissionFor(staff: Staff | undefined, items: SaleItem[], discount: number) {
  const percent = staff?.commissionPercent ?? 0
  if (percent <= 0) return 0
  const serviceSub = items
    .filter((item) => item.kind === 'service')
    .reduce((sum, item) => sum + item.price * item.qty, 0)
  const sub = items.reduce((sum, item) => sum + item.price * item.qty, 0)
  if (serviceSub <= 0 || sub <= 0) return 0
  const share = Math.min(Math.max(0, discount), sub) * (serviceSub / sub)
  return roundMoney(Math.max(0, serviceSub - share) * (percent / 100))
}
