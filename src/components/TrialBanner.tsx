import { waLink } from '../format'
import { trialBannerText, type SalonAccess } from '../trial'

export function TrialBanner({ access, whatsapp, salonName }: { access: SalonAccess; whatsapp: string; salonName: string }) {
  if (access.status === 'trial' && access.daysLeft !== null) {
    return (
      <div className={access.daysLeft <= 7 ? 'trial-banner soon' : 'trial-banner'} role="status">
        {trialBannerText(access.daysLeft)}
      </div>
    )
  }
  if (access.status === 'expired' || access.status === 'cancelled') {
    const text = `Olá! O teste de ${salonName} no studioevo. terminou e quero continuar.`
    const href = whatsapp ? waLink(whatsapp, text) : ''
    return (
      <div className="trial-banner ended" role="status">
        <strong>Seu teste terminou</strong>
        {href ? (
          <a className="btn primary" data-contact="evolua" href={href} target="_blank" rel="noreferrer">Falar no WhatsApp</a>
        ) : (
          <button type="button" className="btn primary" data-contact="evolua">Falar no WhatsApp</button>
        )}
      </div>
    )
  }
  return null
}
