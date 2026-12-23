# Adendo à especificação do trial de 30 dias do studioevo. — preço fundador

Data: 23/12/2026
Decisão: Naira Bassani, registrada pela Musa em 23/12/2026:
"para estes 5 clientes de teste gratuito gostaria de fazer o valor
promocional de 49, para fidelizar eles e começarmos a ter clientes e
feedbacks" e "R$49 enquanto forem clientes".

## O que muda em relação à especificação original

1. Os 5 clientes do primeiro lote do piloto (Estúdio ILLUMINA,
   Studio Bella Cris, Autêntica Fashion & Beauty,
   Bruna Oliveira | Estética Facial e Dra. Tassiane Durgante),
   se converterem do teste, pagam **R$ 49/mês enquanto forem
   clientes** (preço de cliente fundador), sem taxa de implantação.
2. Os planos mensais de R$ 59/99/149 seguem valendo para todos os
   demais clientes (inclusive conversões fora do piloto).
3. No banco: guardar no salão o preço combinado na ativação —
   campos `monthly_price_cents` (inteiro, em centavos) e uma marca
   de cliente fundador (ex.: `founder boolean default false`).
   A ativação manual pós-Pix registra o preço combinado (para os 5
   do piloto: 4900 centavos e founder = true), de forma auditável,
   como o restante da ativação.
4. A lista interna de acompanhamento mostra o preço combinado de
   cada salão convertido.

Nada sai para cliente sem aprovação da Naira e do Rodrigo.
