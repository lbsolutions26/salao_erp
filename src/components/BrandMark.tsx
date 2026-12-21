export function Wordmark({ className = '' }: { className?: string }) {
  const cls = className ? `wordmark ${className}` : 'wordmark'
  return (
    <span className={cls}>
      studioevo<span className="wordmark-dot">.</span>
    </span>
  )
}

export function BrandSignature({ className = '' }: { className?: string }) {
  const cls = className ? `brand-sign ${className}` : 'brand-sign'
  return (
    <div className={cls}>
      <Wordmark />
      <p>StudioEvo by EVOLUA LAB</p>
      <p className="brand-slogan">A evolucao da sua gestao.</p>
    </div>
  )
}
