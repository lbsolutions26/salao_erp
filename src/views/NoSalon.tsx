import { useStore } from '../store'

export function NoSalon() {
  const { logout, lab } = useStore()
  return (
    <main className="login">
      <div className="login-card">
        <h1>Sem salão nesta conta</h1>
        <p>O teste grátis pede um código de convite. Sem código, a conta não abre um salão.</p>
        <p>Se você foi convidado para a equipe, entre com o e-mail desse convite. Se o código já foi usado ou venceu, peça outro à Evolua Lab.</p>
        {lab ? <a className="btn primary" href="#piloto">Abrir acompanhamento</a> : null}
        <button type="button" className="btn" onClick={() => { logout(); location.hash = '#agenda' }}>Sair</button>
      </div>
    </main>
  )
}
