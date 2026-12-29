import { useState } from 'react'
import { dueNotices, type Notice } from '../crm'
import { mailLink, todayStr, waLink } from '../format'
import { readAppToken } from '../supabase'
import { useStore } from '../store'
import type { CrmSettings } from '../types'
import { WHATSAPP_TEST_SERVER, whatsappTestEnabled } from '../whatsappTest'

export function Marketing() {
  const { clients, services, appointments, business, crm, outreach, loyalty, setCrm, setLoyalty, markReached, readOnly } = useStore()
  const showWhatsappTest = whatsappTestEnabled(business.slug)
  const [testNote, setTestNote] = useState<Record<string, string>>({})
  const [testBusy, setTestBusy] = useState('')
  const notices = dueNotices({
    today: todayStr(),
    company: business.name,
    clients,
    services,
    appointments,
    crm,
    outreach,
  })

  function patch(next: Partial<CrmSettings>) {
    setCrm(next)
  }

  async function sendWhatsappTest(notice: Notice) {
    setTestBusy(notice.ref)
    setTestNote((prev) => ({ ...prev, [notice.ref]: 'Enviando…' }))
    try {
      const response = await fetch(`${WHATSAPP_TEST_SERVER}/enviar`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          token: readAppToken(),
          noticeRef: notice.ref,
          noticeTitle: notice.title,
          message: notice.message,
        }),
      })
      const data = (await response.json()) as { ok?: boolean; error?: string }
      setTestNote((prev) => ({
        ...prev,
        [notice.ref]: data.ok ? 'Enviado ao número de teste.' : data.error || 'O teste não aceitou o envio.',
      }))
    } catch {
      setTestNote((prev) => ({ ...prev, [notice.ref]: 'O teste local não está no ar neste computador.' }))
    } finally {
      setTestBusy('')
    }
  }

  return (
    <section className="page narrow">
      <p className="lede">
        Avisos de aniversário, de retorno, de quem sumiu e de horário para hoje e amanhã. O WhatsApp e o e-mail abrem com a mensagem pronta. O envio sai do seu celular ou do seu programa de e-mail. Os pontos de fidelidade também ficam aqui.
      </p>
      {showWhatsappTest ? (
        <p className="hint">WhatsApp (teste) manda o texto deste aviso para o celular de teste, pela Evolution API deste computador.</p>
      ) : null}
      <h2>Para falar hoje</h2>
      {notices.length === 0 ? <p className="empty">Nenhum aviso agora.</p> : null}
      <div className="doc-rows">
        {notices.map((notice) => {
          const wa = waLink(notice.phone, notice.message)
          const mail = mailLink(notice.email, `${business.name}: ${notice.title.toLowerCase()}`, notice.message)
          return (
            <article className="notice-card" key={notice.ref}>
              <div>
                <strong>{notice.clientName}</strong>
                <small>
                  {notice.title} · {notice.detail}
                </small>
              </div>
              <p>{notice.message}</p>
              <div className="row">
                <a
                  className={wa ? 'btn primary' : 'btn'}
                  href={wa || undefined}
                  target="_blank"
                  rel="noreferrer"
                  aria-disabled={!wa}
                  onClick={(e) => {
                    if (!wa) {
                      e.preventDefault()
                      return
                    }
                    if (!readOnly) markReached({ clientId: notice.clientId, kind: notice.kind, ref: notice.ref })
                  }}
                >
                  WhatsApp
                </a>
                <a
                  className="btn"
                  href={mail || undefined}
                  aria-disabled={!mail}
                  onClick={(e) => {
                    if (!mail) {
                      e.preventDefault()
                      return
                    }
                    if (!readOnly) markReached({ clientId: notice.clientId, kind: notice.kind, ref: notice.ref })
                  }}
                >
                  E-mail
                </a>
                {showWhatsappTest ? (
                  <button
                    type="button"
                    className="btn"
                    disabled={testBusy === notice.ref}
                    onClick={() => void sendWhatsappTest(notice)}
                  >
                    WhatsApp (teste)
                  </button>
                ) : null}
                <button
                  type="button"
                  className="btn"
                  data-write=""
                  onClick={() => markReached({ clientId: notice.clientId, kind: notice.kind, ref: notice.ref })}
                >
                  Já avisei
                </button>
              </div>
              {showWhatsappTest && testNote[notice.ref] ? <small>{testNote[notice.ref]}</small> : null}
            </article>
          )
        })}
      </div>

      <h2>Regras</h2>
      <fieldset className="stack panel" disabled={readOnly}>
        <label className="check">
          <input
            type="checkbox"
            checked={crm.birthdayEnabled}
            onChange={(e) => patch({ birthdayEnabled: e.target.checked })}
          />
          Avisar aniversário
        </label>
        <label className="field">
          <span>Dias antes do aniversário</span>
          <input
            type="number"
            min={0}
            value={crm.birthdayLeadDays}
            onChange={(e) => patch({ birthdayLeadDays: Math.max(0, Number(e.target.value) || 0) })}
          />
        </label>
        <label className="field">
          <span>Mensagem de aniversário</span>
          <textarea rows={3} value={crm.birthdayMessage} onChange={(e) => patch({ birthdayMessage: e.target.value })} />
        </label>
        <label className="field">
          <span>Mensagem de retorno</span>
          <textarea rows={3} value={crm.followMessage} onChange={(e) => patch({ followMessage: e.target.value })} />
        </label>
        <p className="hint">O prazo de cada procedimento fica no serviço, no campo “Avisar depois de”. Zero desliga aquele serviço.</p>
        <label className="check">
          <input type="checkbox" checked={crm.lapsedEnabled} onChange={(e) => patch({ lapsedEnabled: e.target.checked })} />
          Avisar quem sumiu
        </label>
        <label className="field">
          <span>Dias sem voltar</span>
          <input
            type="number"
            min={1}
            value={crm.lapsedDays}
            onChange={(e) => patch({ lapsedDays: Math.max(1, Number(e.target.value) || 1) })}
          />
        </label>
        <label className="field">
          <span>Mensagem de quem sumiu</span>
          <textarea rows={3} value={crm.lapsedMessage} onChange={(e) => patch({ lapsedMessage: e.target.value })} />
        </label>
        <label className="check">
          <input type="checkbox" checked={crm.reminderEnabled} onChange={(e) => patch({ reminderEnabled: e.target.checked })} />
          Lembrar horário de hoje e de amanhã
        </label>
        <label className="field">
          <span>Mensagem de lembrete</span>
          <textarea rows={3} value={crm.reminderMessage} onChange={(e) => patch({ reminderMessage: e.target.value })} />
        </label>
        <label className="check">
          <input type="checkbox" checked={loyalty.enabled} onChange={(e) => setLoyalty({ enabled: e.target.checked })} />
          Pontos de fidelidade
        </label>
        <div className="split">
          <label className="field">
            <span>Reais para ganhar 1 ponto</span>
            <input
              type="number"
              min={1}
              value={loyalty.spendPerPoint}
              onChange={(e) => setLoyalty({ spendPerPoint: Math.max(1, Math.round(Number(e.target.value) || 1)) })}
            />
          </label>
          <label className="field">
            <span>Pontos para R$ 1 de desconto</span>
            <input
              type="number"
              min={1}
              value={loyalty.pointsPerReal}
              onChange={(e) => setLoyalty({ pointsPerReal: Math.max(1, Math.round(Number(e.target.value) || 1)) })}
            />
          </label>
        </div>
        <p className="hint">A gorjeta não gera ponto. O desconto, inclusive o dos pontos, sai da conta antes de somar os pontos novos.</p>
        <p className="hint">Você pode usar {'{{cliente}}'}, {'{{empresa}}'}, {'{{servico}}'}, {'{{data}}'} e {'{{hora}}'}.</p>
      </fieldset>
    </section>
  )
}
