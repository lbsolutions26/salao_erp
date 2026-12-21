export function Wordmark({ className = '' }: { className?: string }) {
  const cls = className ? `wordmark ${className}` : 'wordmark'
  return (
    <span className={cls}>
      <span className="wordmark-studio">studio</span><span className="wordmark-evo">evo.</span>
    </span>
  )
}

export function BrandSignature({ className = '' }: { className?: string }) {
  const cls = className ? `brand-sign ${className}` : 'brand-sign'
  return (
    <div className={cls}>
      <Wordmark />
      <p>studioevo. by EVOLUA LAB</p>
      <p className="brand-slogan">A evolucao da sua gestao.</p>
      <p className="brand-desc">Sistema de gestao para saloes, barbearias e estetica.</p>
    </div>
  )
}
