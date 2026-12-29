import { useEffect, useState } from 'react'
import { useStore } from '../store'
import type { Client } from '../types'
import {
  fillWhatsappTemplate,
  isDemoSalon,
  nextVisitFields,
  WHATSAPP_UNAVAILABLE,
  whatsappStatusLabel,
  type WhatsappMessage,
  type WhatsappTemplate,
} from '../whatsapp'
import { loadWhatsappMessages, loadWhatsappTemplates, whatsappServer } from '../whatsappRemote'

export function WhatsappClient({ client }: { client: Client }) {
  const { appointments, services, business, readOnly } = useStore()
  const [open, setOpen] = useState(false)
  const [phase, setPhase] = useState<'loading' | 'unavailable' | 'disconnected' | 'ready'>('loading')
  const [templates, setTemplates] = useState<WhatsappTemplate[]>([])
  const [templateId, setTemplateId] = useState('')
  const [message, setMessage] = useState('')
  const [history, setHistory] = useState<WhatsappMessage[]>([])
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const fields = nextVisitFields(client.name, client.id, appointments, services)

  async function loadHistory() {
    try {
      setHistory(await loadWhatsappMessages(client.id))
    } catch {
      setHistory([])
    }
  }

  useEffect(() => {
    let cancel = false
    setPhase('loading')
    setOpen(false)
    setMessage('')
    setTemplateId('')
    setNote('')
    void (async () => {
      try {
        const [connection, models] = await Promise.all([
          whatsappServer<{ state?: string }>('/conexao'),
          loadWhatsappTemplates().catch(() => [] as WhatsappTemplate[]),
        ])
        if (cancel) return
        setTemplates(models)
        const state = typeof connection.state === 'string' ? connection.state : 'disconnected'
        setPhase(state === 'connected' ? 'ready' : 'disconnected')
      } catch (error) {
        if (cancel) return
        setPhase('unavailable')
        setNote(error instanceof Error ? error.message : WHATSAPP_UNAVAILABLE)
      }
      if (!cancel) await loadHistory()
    })()
    return () => { cancel = true }
  }, [client.id])

  function chooseTemplate(id: string) {
    setTemplateId(id)
    const template = templates.find((item) => item.id === id)
    if (!template) return
    setMessage(fillWhatsappTemplate(template.body, fields))
  }

  async function send() {
    const body = message.trim()
    if (!body) {
      setNote('Escreva a mensagem antes de enviar.')
      return
    }
    setBusy(true)
    setNote('')
    try {
      await whatsappServer('/enviar', { clientId: client.id, message: body })
      setNote('Mensagem enviada.')
      setMessage('')
      setTemplateId('')
      await loadHistory()
    } catch (error) {
      setNote(error instanceof Error ? error.message : WHATSAPP_UNAVAILABLE)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="stack">
      <h3>WhatsApp</h3>
      {phase === 'loading' ? <p className="hint">Carregando…</p> : null}
      {phase === 'unavailable' ? <p className="lede">{note || WHATSAPP_UNAVAILABLE}</p> : null}
      {phase === 'disconnected' ? (
        <p className="lede">
          Este salão ainda não está pareado. O dono ou um sócio pareia o WhatsApp em <a href="#ajustes">Ajustes</a>.
        </p>
      ) : null}
      {phase === 'ready' ? (
        <>
          <div className="row">
            <button type="button" className="btn" onClick={() => setOpen((value) => !value)}>
              {open ? 'Fechar mensagem' : 'Escrever mensagem'}
            </button>
          </div>
          {open ? (
            <div className="stack panel">
              {isDemoSalon(business.slug) ? (
                <p className="hint">Neste salão de demonstração, a mensagem sai só para o número de teste.</p>
              ) : null}
              {!fields.data ? <p className="hint">Sem próximo horário: data, hora e serviço ficam em branco para você completar.</p> : null}
              <label className="field">
                <span>Modelo</span>
                <select value={templateId} onChange={(event) => chooseTemplate(event.target.value)}>
                  <option value="">Mensagem livre</option>
                  {templates.map((template) => (
                    <option key={template.id} value={template.id}>{template.name}</option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Mensagem</span>
                <textarea rows={4} value={message} onChange={(event) => setMessage(event.target.value)} />
              </label>
              {readOnly ? <p className="hint">O teste terminou. Dá para ver o histórico, mas não para enviar.</p> : null}
              <div className="row">
                <button type="button" className="btn primary" data-write="" disabled={readOnly || busy} onClick={() => void send()}>
                  Enviar
                </button>
              </div>
              {note ? <p className="hint">{note}</p> : null}
            </div>
          ) : null}
        </>
      ) : null}
      {history.length === 0 ? null : (
        <div className="wa-thread">
          {history.map((item) => (
            <article key={item.id}>
              <small>
                {item.direction === 'in' ? 'Recebida' : 'Enviada'}
                {' · '}
                {whatsappStatusLabel(item.status)}
                {item.createdAt ? ` · ${new Date(item.createdAt).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}` : ''}
              </small>
              <p>{item.body}</p>
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
