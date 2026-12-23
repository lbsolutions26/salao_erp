import { useState } from 'react'
import { applyDoc, escapeHtml } from '../docs'
import { formatWhen, nowStamp } from '../format'
import { useStore } from '../store'
import type { DocAnswer, DocField, DocTemplate, SignedDoc } from '../types'
import { SignaturePad } from './SignaturePad'
import { Drawer } from './ui'

export type DeskTarget = {
  clientId: string | null
  clientName: string
  appointmentId: string | null
  date: string
  time: string
  serviceName: string
  staffName: string
  startId?: string
}

type FillMode = {
  kind: 'fill'
  templateId: string
  body: string
  answers: Record<string, string>
  signature: string
  editingId?: string
  previousSignature?: string
}

type Mode = { kind: 'list' } | { kind: 'pick' } | FillMode | { kind: 'view'; id: string }

function brDate(iso: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split('-').reverse().join('/') : iso
}

function showValue(value: string) {
  const trimmed = value.trim()
  if (!trimmed) return '—'
  return brDate(trimmed)
}

function printDoc(doc: SignedDoc, company: string) {
  const answers = doc.answers
    .map(
      (answer) =>
        `<p><strong>${escapeHtml(answer.label)}</strong><br>${escapeHtml(showValue(answer.value))}</p>`,
    )
    .join('')
  const src = doc.signature.startsWith('data:image/') ? doc.signature : ''
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${escapeHtml(doc.templateName)}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;700&display=swap">
<style>
  body { font-family: Inter, sans-serif; font-weight: 400; max-width: 720px; margin: 32px auto; color: #101111; }
  h1 { font-size: 22px; margin-bottom: 4px; font-weight: 700; }
  .muted { color: #78716c; }
  pre { white-space: pre-wrap; font-family: inherit; line-height: 1.5; }
  img { max-width: 320px; display: block; }
</style></head><body>
<p class="muted">${escapeHtml(company)}</p>
<h1>${escapeHtml(doc.templateName)}</h1>
<p>${escapeHtml(doc.clientName)} · assinado em ${escapeHtml(formatWhen(doc.signedAt))}</p>
<pre>${escapeHtml(doc.body)}</pre>
${answers}
<p><strong>Assinatura</strong></p>
${src ? `<img src="${src}" alt="Assinatura">` : '<p>—</p>'}
</body></html>`
  const popup = window.open('', '_blank')
  if (!popup) return false
  popup.opener = null
  popup.document.write(html)
  popup.document.close()
  popup.focus()
  popup.print()
  return true
}

export function DocumentDesk({ target, onClose }: { target: DeskTarget; onClose: () => void }) {
  const { templates, documents, clients, business, addDocument, updateDocument, deleteDocument } = useStore()
  const [mode, setMode] = useState<Mode>(target.startId ? { kind: 'view', id: target.startId } : { kind: 'list' })
  const [error, setError] = useState('')
  const [printError, setPrintError] = useState('')
  const client = clients.find((item) => item.id === target.clientId)
  const clientName = client?.name || target.clientName
  const mine = documents
    .filter((doc) => (target.clientId ? doc.clientId === target.clientId : doc.appointmentId === target.appointmentId))
    .sort((a, b) => b.signedAt.localeCompare(a.signedAt))

  function startTemplate(template: DocTemplate) {
    const body = applyDoc(template.body, {
      cliente: clientName,
      telefone: client?.phone ?? '',
      email: client?.email ?? '',
      empresa: business.name,
      data: brDate(target.date),
      hora: target.time || '—',
      servico: target.serviceName || '—',
      profissional: target.staffName || '—',
    })
    const answers: Record<string, string> = {}
    for (const field of template.fields) answers[field.id] = ''
    setError('')
    setMode({ kind: 'fill', templateId: template.id, body, answers, signature: '' })
  }

  function revise(doc: SignedDoc) {
    const answers: Record<string, string> = {}
    for (const answer of doc.answers) answers[answer.fieldId] = answer.value
    const template = templates.find((item) => item.id === doc.templateId)
    if (template) {
      for (const field of template.fields) {
        if (!(field.id in answers)) answers[field.id] = ''
      }
    }
    setError('')
    setMode({
      kind: 'fill',
      templateId: doc.templateId,
      body: doc.body,
      answers,
      signature: '',
      editingId: doc.id,
      previousSignature: doc.signature,
    })
  }

  function fieldsFor(current: FillMode): DocField[] {
    const template = templates.find((item) => item.id === current.templateId)
    if (template) return template.fields
    const saved = documents.find((item) => item.id === current.editingId)
    return (saved?.answers ?? []).map((answer) => ({ id: answer.fieldId, label: answer.label, kind: 'long' as const }))
  }

  function save(current: FillMode) {
    if (!current.signature) {
      setError('Peça a assinatura na tela antes de guardar.')
      return
    }
    const template = templates.find((item) => item.id === current.templateId)
    const saved = documents.find((item) => item.id === current.editingId)
    const answers: DocAnswer[] = fieldsFor(current).map((field) => ({
      fieldId: field.id,
      label: field.label,
      value: (current.answers[field.id] ?? '').trim(),
    }))
    const payload = {
      templateId: current.templateId,
      templateName: template?.name ?? saved?.templateName ?? 'Documento',
      body: current.body,
      clientId: target.clientId,
      clientName,
      appointmentId: current.editingId ? (saved?.appointmentId ?? target.appointmentId) : target.appointmentId,
      answers,
      signature: current.signature,
    }
    if (current.editingId) {
      updateDocument(current.editingId, { ...payload, signedAt: nowStamp() })
      setMode({ kind: 'view', id: current.editingId })
    } else {
      const created = addDocument(payload)
      setMode({ kind: 'view', id: created.id })
    }
    setError('')
  }

  const when = target.time ? `${brDate(target.date)} às ${target.time}` : ''
  const viewing = mode.kind === 'view' ? documents.find((item) => item.id === mode.id) : undefined
  const filling = mode.kind === 'fill' ? mode : null
  const fillFields = filling ? fieldsFor(filling) : []
  const title =
    mode.kind === 'pick' ? 'Chamar modelo' : mode.kind === 'fill' || mode.kind === 'view' ? viewing?.templateName || templates.find((item) => item.id === filling?.templateId)?.name || 'Documento' : `Documentos de ${clientName}`

  return (
    <Drawer
      key={mode.kind === 'view' ? mode.id : mode.kind}
      wide
      title={title}
      onClose={onClose}
      footer={
        mode.kind === 'list' ? (
          <button type="button" className="btn primary" data-write="" onClick={() => setMode({ kind: 'pick' })}>
            Chamar modelo
          </button>
        ) : mode.kind === 'pick' ? (
          <button type="button" className="btn" onClick={() => setMode({ kind: 'list' })}>
            Voltar
          </button>
        ) : mode.kind === 'fill' ? (
          <>
            <button type="button" className="btn" onClick={() => setMode(filling?.editingId ? { kind: 'view', id: filling.editingId } : { kind: 'pick' })}>
              Voltar
            </button>
            <span className="spacer" />
            <button type="button" className="btn primary" data-write="" onClick={() => save(mode)}>
              Guardar assinatura
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className="btn danger"
              data-write=""
              onClick={() => {
                if (!viewing) return
                if (confirm('Excluir este documento assinado?')) {
                  deleteDocument(viewing.id)
                  setMode({ kind: 'list' })
                }
              }}
            >
              Excluir
            </button>
            <span className="spacer" />
            <button type="button" className="btn" onClick={() => setMode({ kind: 'list' })}>
              Voltar
            </button>
            {viewing ? (
              <button type="button" className="btn" data-write="" onClick={() => revise(viewing)}>
                Assinar de novo
              </button>
            ) : null}
            <button
              type="button"
              className="btn primary"
              onClick={() => {
                if (!viewing) return
                setPrintError(printDoc(viewing, business.name) ? '' : 'O navegador bloqueou a janela de impressão.')
              }}
            >
              Imprimir
            </button>
          </>
        )
      }
    >
      <div className="stack">
        {mode.kind !== 'view' ? (
          <p className="muted">
            {clientName}
            {when ? ` · ${when}` : ''}
          </p>
        ) : null}

        {mode.kind === 'list' ? (
          mine.length === 0 ? (
            <p className="empty">Nenhum documento assinado com este cliente.</p>
          ) : (
            <div className="doc-rows">
              {mine.map((doc) => (
                <button type="button" className="doc-row" key={doc.id} onClick={() => setMode({ kind: 'view', id: doc.id })}>
                  <strong>{doc.templateName}</strong>
                  <small>Assinado em {formatWhen(doc.signedAt)}</small>
                </button>
              ))}
            </div>
          )
        ) : null}

        {mode.kind === 'pick' ? (
          templates.length === 0 ? (
            <div className="stack">
              <p className="empty">Nenhum modelo ainda. Crie um em Documentos.</p>
              <a className="btn" href="#documentos">
                Abrir Documentos
              </a>
            </div>
          ) : (
            <div className="doc-rows">
              {templates.map((template) => (
                <button type="button" className="doc-row" key={template.id} onClick={() => startTemplate(template)}>
                  <strong>{template.name}</strong>
                  <small>{template.fields.length ? `${template.fields.length} campos` : 'Só texto'}</small>
                </button>
              ))}
            </div>
          )
        ) : null}

        {filling ? (
          <>
            <p className="hint">O texto já veio com os dados de {clientName}. Ajuste com a pessoa antes de assinar.</p>
            <label className="field">
              <span>Texto</span>
              <textarea className="doc-text" rows={8} value={filling.body} onChange={(e) => setMode({ ...filling, body: e.target.value })} />
            </label>
            {fillFields.map((field) => (
              <div className="field" key={field.id}>
                <span>{field.label}</span>
                {field.kind === 'yesno' ? (
                  <div className="yesno" role="group" aria-label={field.label}>
                    {['Sim', 'Não'].map((option) => (
                      <button
                        type="button"
                        key={option}
                        className={filling.answers[field.id] === option ? 'pill on' : 'pill'}
                        onClick={() => setMode({ ...filling, answers: { ...filling.answers, [field.id]: option } })}
                      >
                        {option}
                      </button>
                    ))}
                  </div>
                ) : field.kind === 'long' ? (
                  <textarea
                    rows={3}
                    value={filling.answers[field.id] ?? ''}
                    onChange={(e) => setMode({ ...filling, answers: { ...filling.answers, [field.id]: e.target.value } })}
                  />
                ) : (
                  <input
                    type={field.kind === 'date' ? 'date' : 'text'}
                    value={filling.answers[field.id] ?? ''}
                    onChange={(e) => setMode({ ...filling, answers: { ...filling.answers, [field.id]: e.target.value } })}
                  />
                )}
              </div>
            ))}
            <div className="field">
              <span>Assinatura</span>
              {filling.previousSignature?.startsWith('data:image/') ? (
                <img className="sign-preview" src={filling.previousSignature} alt="Assinatura anterior" />
              ) : null}
              <SignaturePad
                key={`${filling.templateId}-${filling.editingId ?? 'novo'}`}
                onChange={(signature) => {
                  if (signature) setError('')
                  setMode((prev) => (prev.kind === 'fill' ? { ...prev, signature } : prev))
                }}
              />
            </div>
            {filling.editingId ? <p className="hint">Guardar substitui a assinatura anterior.</p> : null}
            {error ? <p className="warn">{error}</p> : null}
          </>
        ) : null}

        {mode.kind === 'view' ? (
          viewing ? (
            <article className="doc-sheet">
              <p className="muted">
                {viewing.clientName} · {formatWhen(viewing.signedAt)}
              </p>
              <pre className="doc-text">{viewing.body}</pre>
              {viewing.answers.map((answer) => (
                <p className="doc-answer" key={answer.fieldId}>
                  <b>{answer.label}</b>
                  <span>{showValue(answer.value)}</span>
                </p>
              ))}
              <p className="doc-answer">
                <b>Assinatura</b>
              </p>
              {viewing.signature.startsWith('data:image/') ? (
                <img className="sign-preview" src={viewing.signature} alt={`Assinatura de ${viewing.clientName}`} />
              ) : (
                <p className="muted">Sem assinatura</p>
              )}
              {printError ? <p className="warn">{printError}</p> : null}
            </article>
          ) : (
            <p className="empty">Este documento não está mais salvo.</p>
          )
        ) : null}
      </div>
    </Drawer>
  )
}
