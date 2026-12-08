export function LogoMark({ name, logo, className = '' }: { name: string; logo: string; className?: string }) {
  const letter = name.trim().charAt(0).toLocaleUpperCase('pt-BR') || 'F'
  const cls = className ? `mark ${className}` : 'mark'
  if (logo.startsWith('data:image/')) return <img className={cls} src={logo} alt="" />
  return <span className={cls}>{letter}</span>
}
