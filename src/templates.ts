import type { DocTemplate } from './types'

export function defaultTemplates(): DocTemplate[] {
  return [
    {
      id: 'tpl_simples',
      name: 'Anamnese simples',
      body: `Anamnese

Cliente: {{cliente}}
Telefone: {{telefone}}
Data: {{data}}

Declaro ao {{empresa}} que as respostas abaixo são verdadeiras e que avisei qualquer condição de saúde que possa interferir no atendimento.`,
      fields: [
        { id: 'sim_motivo', label: 'Motivo da visita', kind: 'long' },
        { id: 'sim_medicacao', label: 'Usa medicação contínua?', kind: 'yesno' },
        { id: 'sim_qual', label: 'Qual medicação', kind: 'short' },
        { id: 'sim_alergia', label: 'Possui alergia?', kind: 'yesno' },
        { id: 'sim_alergia_qual', label: 'Descreva as alergias', kind: 'long' },
        { id: 'sim_gestante', label: 'Está gestante?', kind: 'yesno' },
      ],
    },
    {
      id: 'tpl_completa',
      name: 'Anamnese completa',
      body: `Anamnese completa

Eu, {{cliente}}, informo ao {{empresa}} meu histórico de saúde para o atendimento de {{servico}} com {{profissional}}, em {{data}} às {{hora}}.

Comprometo-me a atualizar estas respostas se algo mudar antes do procedimento.`,
      fields: [
        { id: 'comp_motivo', label: 'Queixa ou objetivo', kind: 'long' },
        { id: 'comp_doencas', label: 'Doenças, cirurgias ou tratamentos', kind: 'long' },
        { id: 'comp_pele', label: 'Problema de pele, queloide ou cicatrização ruim?', kind: 'yesno' },
        { id: 'comp_implante', label: 'Marca-passo, pinos ou implantes?', kind: 'yesno' },
        { id: 'comp_medicacao', label: 'Medicações e cosméticos em uso', kind: 'long' },
        { id: 'comp_alergia', label: 'Alergias', kind: 'long' },
        { id: 'comp_gestante', label: 'Gestante ou amamentando?', kind: 'yesno' },
        { id: 'comp_ok', label: 'Autorizo o procedimento descrito', kind: 'yesno' },
      ],
    },
    {
      id: 'tpl_imagem',
      name: 'Direito de imagem',
      body: `Autorização de uso de imagem

Eu, {{cliente}}, autorizo o {{empresa}} a fotografar ou filmar o resultado do atendimento realizado em {{data}}, com {{profissional}}.

Esta autorização vale só para os usos que eu marcar abaixo. Posso revogá-la a qualquer momento, por escrito, para usos futuros.`,
      fields: [
        { id: 'img_rede', label: 'Pode publicar nas redes sociais do salão?', kind: 'yesno' },
        { id: 'img_portfolio', label: 'Pode usar no portfólio interno?', kind: 'yesno' },
        { id: 'img_rosto', label: 'Pode mostrar o rosto?', kind: 'yesno' },
        { id: 'img_restricao', label: 'Restrições', kind: 'long' },
      ],
    },
    {
      id: 'tpl_resp',
      name: 'Responsabilização de procedimento',
      body: `Termo de responsabilidade

Eu, {{cliente}}, declaro que fui informado(a) pelo {{empresa}} sobre o procedimento {{servico}}, a ser realizado por {{profissional}} em {{data}} às {{hora}}.

Entendi os cuidados, as limitações do resultado e que o efeito depende também do meu organismo e das orientações que eu seguir depois.`,
      fields: [
        { id: 'resp_info', label: 'Fui informado sobre o procedimento e os cuidados', kind: 'yesno' },
        { id: 'resp_saude', label: 'Informei meu histórico de saúde', kind: 'yesno' },
        { id: 'resp_pos', label: 'Concordo em seguir as orientações depois do atendimento', kind: 'yesno' },
        { id: 'resp_duvida', label: 'Dúvidas que quero deixar registradas', kind: 'long' },
      ],
    },
  ]
}
