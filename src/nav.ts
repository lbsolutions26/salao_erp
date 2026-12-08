export function signal(key: string, value: string, hash: string, event: string) {
  sessionStorage.setItem(key, value)
  if (location.hash === hash) window.dispatchEvent(new Event(event))
  else location.hash = hash
}

export function openClient(id: string) {
  signal('frexa.openClient', id, '#clientes', 'frexa-open-client')
}

export function prefillClient(id: string) {
  signal('frexa.prefillClient', id, '#agenda', 'frexa-prefill')
}

export function openSale(id: string) {
  signal('frexa.openSale', id, '#vendas', 'frexa-open-sale')
}
