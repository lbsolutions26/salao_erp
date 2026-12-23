import { useRef, useState } from 'react'
import { DocumentDesk, type DeskTarget } from '../components/DocumentDesk'
import { Drawer, Field } from '../components/ui'
import { DOC_TOKENS, FIELD_LABEL, TOKEN_LABEL } from '../docs'
import { formatWhen } from '../format'
import { freshId } from '../seed'
import { useStore } from '../store'
import type { DocField, DocFieldKind, DocTemplate } from '../types'

type Editor = { id?: string; name: string; body: string; fields: DocField[] }

const blankEditor = (): Editor => ({
  name: '',
  body: '{{cliente}}\n\n{{empresa}}\nData: {{data}}',
  fields: [],
})

export function Documents() {
  const { templates, documents, addTemplate, updateTemplate, deleteTemplate } = useStore()
  const [editor, setEditor] = useState<Editor | null>(null)
  const [viewing, setViewing] = useState<DeskTarget | null>(null)
  const bodyRef = useRef<HTMLTextAreaElement>(null)
  const recent = [...documents].sort((a, b) => b.signedAt.localeCompare(a.signedAt)).slice(0, 12)

  function insert(token: string) {
    if (!editor) return
    const el = bodyRef.current
    const snippet = `{{${token}}}`
    if (!el) {
      setEditor({ ...editor, body: editor.body + snippet })
      return
    }
    const start = el.selectionStart ?? editor.body.length
    const end = el.selectionEnd ?? editor.body.length
    const body = editor.body.slice(0, start) + snippet + editor.body.slice(end)
    setEditor({ ...editor, body })
    const pos = start + snippet.length
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(pos, pos)
    })
  }

  function save() {
    if (!editor || !editor.name.trim()) return
    const payload = {
      name: editor.name.trim(),
      body: editor.body,
      fields: editor.fields.map((field) => ({ ...field, label: field.label.trim() })).filter((field) => field.label),
    }
    if (editor.id) updateTemplate(editor.id, payload)
    else addTemplate(payload)
    setEditor(null)
  }

  function openSaved(template: DocTemplate) {
    setEditor({ id: template.id, name: template.name, body: template.body, fields: template.fields.map((field) => ({ ...field })) })
  }

  return (
    <section className="page">
      <p className="lede">
        Crie os textos padrão do salão, como anamnese, direito de imagem ou o termo que você quiser. Na ficha do cliente e no agendamento, chame o modelo, preencha com a pessoa e recolha a assinatura na tela. Estes textos são modelos editáveis, não orientação jurídica.
      </p>
      <div className="page-head">
        <h2>Modelos</h2>
        <button type="button" className="btn primary" data-write="" onClick={() => setEditor(blankEditor())}>
          Novo modelo
        </button>
      </div>
      {templates.length === 0 ? <p className="empty">Nenhum modelo ainda.</p> : null}
      <div className="doc-rows">
        {templates.map((template) => (
          <button type="button" className="doc-row" key={template.id} onClick={() => openSaved(template)}>
            <strong>{template.name}</strong>
            <small>{template.fields.length ? `${template.fields.length} campos para preencher` : 'Só texto'}</small>
          </button>
        ))}
      </div>
      {recent.length ? (
        <>
          <h2>Assinados recentemente</h2>
          <div className="doc-rows">
            {recent.map((doc) => (
              <button
                type="button"
                className="doc-row"
                key={doc.id}
                onClick={() =>
                  setViewing({
                    clientId: doc.clientId,
                    clientName: doc.clientName,
                    appointmentId: doc.appointmentId,
                    date: doc.signedAt.slice(0, 10),
                    time: '',
                    serviceName: '',
                    staffName: '',
                    startId: doc.id,
                  })
                }
              >
                <strong>{doc.templateName}</strong>
                <small>
                  {doc.clientName} · {formatWhen(doc.signedAt)}
                </small>
              </button>
            ))}
          </div>
        </>
      ) : null}
      {editor ? (
        <Drawer
          wide
          title={editor.id ? 'Editar modelo' : 'Novo modelo'}
          onClose={() => setEditor(null)}
          footer={
            <>
              {editor.id ? (
                <button
                  type="button"
                  className="btn danger"
                  data-write=""
                  onClick={() => {
                    if (confirm('Excluir este modelo? Os documentos já assinados continuam na ficha do cliente.')) {
                      deleteTemplate(editor.id!)
                      setEditor(null)
                    }
                  }}
                >
                  Excluir
                </button>
              ) : (
                <span />
              )}
              <span className="spacer" />
              <button type="button" className="btn" onClick={() => setEditor(null)}>
                Cancelar
              </button>
              <button type="button" className="btn primary" data-write="" onClick={save} disabled={!editor.name.trim()}>
                Salvar modelo
              </button>
            </>
          }
        >
          <div className="stack">
            <Field label="Nome do modelo">
              <input value={editor.name} placeholder="Ex.: Anamnese simples" onChange={(e) => setEditor({ ...editor, name: e.target.value })} />
            </Field>
            <Field label="Texto">
              <textarea ref={bodyRef} className="doc-text" rows={10} value={editor.body} onChange={(e) => setEditor({ ...editor, body: e.target.value })} />
            </Field>
            <div className="token-row">
              {DOC_TOKENS.map((token) => (
                <button type="button" key={token} onMouseDown={(e) => e.preventDefault()} onClick={() => insert(token)}>
                  {TOKEN_LABEL[token]}
                </button>
              ))}
            </div>
            <div className="row">
              <h3>Campos do cliente</h3>
              <span className="spacer" />
              <button
                type="button"
                className="btn"
                data-write=""
                onClick={() => setEditor({ ...editor, fields: [...editor.fields, { id: freshId(), label: '', kind: 'short' }] })}
              >
                Adicionar campo
              </button>
            </div>
            {editor.fields.length === 0 ? <p className="hint">Sem campos extras, o cliente só lê o texto e assina.</p> : null}
            {editor.fields.map((field) => (
              <div className="field-row" key={field.id}>
                <Field label="Pergunta">
                  <input
                    value={field.label}
                    placeholder="Ex.: Possui alergia?"
                    onChange={(e) =>
                      setEditor({
                        ...editor,
                        fields: editor.fields.map((item) => (item.id === field.id ? { ...item, label: e.target.value } : item)),
                      })
                    }
                  />
                </Field>
                <Field label="Tipo">
                  <select
                    value={field.kind}
                    onChange={(e) =>
                      setEditor({
                        ...editor,
                        fields: editor.fields.map((item) =>
                          item.id === field.id ? { ...item, kind: e.target.value as DocFieldKind } : item,
                        ),
                      })
                    }
                  >
                    {(Object.keys(FIELD_LABEL) as DocFieldKind[]).map((kind) => (
                      <option key={kind} value={kind}>
                        {FIELD_LABEL[kind]}
                      </option>
                    ))}
                  </select>
                </Field>
                <button
                  type="button"
                  className="text-btn"
                  data-write=""
                  onClick={() => setEditor({ ...editor, fields: editor.fields.filter((item) => item.id !== field.id) })}
                >
                  Tirar
                </button>
              </div>
            ))}
          </div>
        </Drawer>
      ) : null}
      {viewing ? <DocumentDesk target={viewing} onClose={() => setViewing(null)} /> : null}
    </section>
  )
}
