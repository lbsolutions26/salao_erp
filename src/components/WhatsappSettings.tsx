import { useEffect, useState } from 'react'
import { useStore } from '../store'
import { WHATSAPP_UNAVAILABLE, whatsappCanManage, whatsappStateLabel, type WhatsappTemplate } from '../whatsapp'
import { loadWhatsappTemplates, saveWhatsappTemplate, whatsappServer } from '../whatsappRemote'

type Connection = {
  state: string
  connectedNumber: string
  qr: string
}

export function WhatsappSettings() {
  const { session, members, usingSupabase, readOnly } = useStore()
  const visible = whatsappCanManage(usingSupabase, session?.email, members)
  const [connection, setConnection] = useState<Connection>({ state: 'disconnected', connectedNumber: '', qr: '' })
  const [serverNote, setServerNote] = useState('')
  const [templates, setTemplates] = useState<WhatsappTemplate[]>([])
  const [templateNote, setTemplateNote] = useState('')
  const [busy, setBusy] = useState('')

  async function refresh() {
    try {
      const data = await whatsappServer<{ state?: string; connectedNumber?: string }>('/conexao')
      const state = typeof data.state === 'string' ? data.state : 'disconnected'
      setConnection((prev) => ({
        state,
        connectedNumber: typeof data.connectedNumber === 'string' ? data.connectedNumber : '',
        qr: state === 'connected' ? '' : prev.qr,
      }))
      setServerNote('')
    } catch (error) {
      setServerNote(error instanceof Error ? error.message : WHATSAPP_UNAVAILABLE)
    }
  }

  useEffect(() => {
    if (!visible) return
    void refresh()
    void loadWhatsappTemplates()
      .then((rows) => {
        setTemplates(rows)
        setTemplateNote('')
      })
      .catch((error: unknown) => {
        setTemplateNote(error instanceof Error ? error.message : WHATSAPP_UNAVAILABLE)
      })
  }, [visible])

  useEffect(() => {
    if (!connection.qr) return
    const timer = window.setInterval(() => { void refresh() }, 5000)
    return () => window.clearInterval(timer)
  }, [connection.qr])

  if (!visible) return null

  const bothDown = serverNote === WHATSAPP_UNAVAILABLE && templateNote === WHATSAPP_UNAVAILABLE

  async function pair() {
    setBusy('parear')
    setServerNote('')
    try {
      const data = await whatsappServer<{ state?: string; connectedNumber?: string; qr?: string }>('/parear')
      setConnection({
        state: typeof data.state === 'string' ? data.state : 'connecting',
        connectedNumber: typeof data.connectedNumber === 'string' ? data.connectedNumber : '',
        qr: typeof data.qr === 'string' ? data.qr : '',
      })
    } catch (error) {
      setServerNote(error instanceof Error ? error.message : WHATSAPP_UNAVAILABLE)
    } finally {
      setBusy('')
    }
  }

  async function disconnect() {
    if (!confirm('Desconectar o WhatsApp deste salão?')) return
    setBusy('desconectar')
    setServerNote('')
    try {
      await whatsappServer('/desconectar')
      setConnection({ state: 'disconnected', connectedNumber: '', qr: '' })
    } catch (error) {
      setServerNote(error instanceof Error ? error.message : WHATSAPP_UNAVAILABLE)
    } finally {
      setBusy('')
    }
  }

  async function save(template: WhatsappTemplate) {
    setBusy(template.id)
    setTemplateNote('')
    try {
      await saveWhatsappTemplate(template)
      setTemplateNote('Modelo salvo.')
    } catch (error) {
      setTemplateNote(error instanceof Error ? error.message : WHATSAPP_UNAVAILABLE)
    } finally {
      setBusy('')
    }
  }

  return (
    <>
      <h2>WhatsApp</h2>
      {serverNote && !connection.qr ? <p className="lede">{serverNote}</p> : (
        <div className="stack">
          {serverNote ? <p className="hint">{serverNote}</p> : null}
          <p>
            Estado: <strong>{whatsappStateLabel(connection.state)}</strong>
            {connection.connectedNumber ? ` · +${connection.connectedNumber}` : ''}
          </p>
          <div className="row">
            <button type="button" className="btn primary" disabled={readOnly || busy === 'parear'} onClick={() => void pair()}>
              Parear
            </button>
            <button type="button" className="btn" disabled={readOnly || busy === 'desconectar' || connection.state === 'disconnected'} onClick={() => void disconnect()}>
              Desconectar
            </button>
          </div>
          {connection.qr ? (
            <img className="wa-qr" alt="QR Code para parear o WhatsApp" src={connection.qr} />
          ) : null}
          <p className="hint">No celular: WhatsApp, Aparelhos conectados, Conectar aparelho, e leia o QR aqui na tela.</p>
        </div>
      )}
      <h3>Modelos</h3>
      <p className="hint">Use {'{nome}'}, {'{data}'}, {'{hora}'} e {'{servico}'}. Na ficha do cliente, esses campos entram sozinhos quando há um próximo horário.</p>
      {templateNote && !bothDown ? <p className="hint">{templateNote}</p> : null}
      {templates.length === 0 ? null : (
        <div className="stack">
          {templates.map((template) => (
            <fieldset className="stack panel" key={template.id} disabled={readOnly}>
              <label className="field">
                <span>Nome</span>
                <input
                  value={template.name}
                  onChange={(event) => setTemplates((rows) => rows.map((item) => item.id === template.id ? { ...item, name: event.target.value } : item))}
                />
              </label>
              <label className="field">
                <span>Mensagem</span>
                <textarea
                  rows={3}
                  value={template.body}
                  onChange={(event) => setTemplates((rows) => rows.map((item) => item.id === template.id ? { ...item, body: event.target.value } : item))}
                />
              </label>
              <div className="row">
                <button type="button" className="btn" data-write="" disabled={busy === template.id} onClick={() => void save(template)}>
                  Salvar modelo
                </button>
              </div>
            </fieldset>
          ))}
        </div>
      )}
    </>
  )
}
