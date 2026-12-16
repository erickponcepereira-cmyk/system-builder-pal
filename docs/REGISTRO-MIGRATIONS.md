## 20261215190000_conector_porta_livre_e_vigia_da_jessica.sql

| | |
|---|---|
| **Autor** | Chat de acesso/academias |
| **Data** | 15/12/2026 |
| **Branch** | `main` (clone `C:\dev\fitmind-bugs`) |
| **Toca em dinheiro?** | Nao |
| **Aplicada em producao?** | **Sim — 15/12/2026 19h44 (Cuiaba)**, md5 do `conector.mjs` conferido (`ffdc5e9d…`) |

Publica o conector de WhatsApp **1.05.04**: painel na próxima porta livre (dois
conectores no mesmo PC derrubavam um ao outro), vigia da Estação acha a Jessica em
`C:\fitmind-conector2` e deixa lá o código novo, primeira busca por atualização 1
minuto depois de abrir, falha ao gravar atualização não derruba o processo. Testado:
dois conectores sem `PORT` na mesma máquina ficam em 3100 e 3101; a vigia acha a pasta
e copia só quando o código dela é mais velho.

---

## 20261212150000_conector_manda_pelo_lid.sql

| | |
|---|---|
| **Autor** | Chat de acesso/academias |
| **Data** | 12/12/2026 |
| **Branch** | `main` (clone `C:\dev\fitmind-bugs`) |
| **Toca em dinheiro?** | Nao |
| **Aplicada em producao?** | **Sim — 12/12/2026**, md5 do `conector.mjs` conferido (`2dfdaff4…`) |

Publica o conector de WhatsApp **1.05.03**: campanha sai pelo LID do contato.
Desde 08/12 todo primeiro contato feito pelo PC da Estação falhava com
`bad-request`. Provado contra um WhatsApp simulado; o envio real ainda precisa
ser conferido no primeiro dia de aviso depois que o PC ligar.

---

## 20261212120000_marcela_passa_para_a_jessica.sql

| | |
|---|---|
| **Autor** | Chat de acesso/academias |
| **Data** | 12/12/2026 |
| **Branch** | `main` (clone `C:\dev\fitmind-bugs`) |
| **Toca em dinheiro?** | Nao (os R$ 290 ja pagos continuam no relatorio da Estacao) |
| **Aplicada em producao?** | **Sim — 12/12/2026**, com travas nos numeros esperados |

Marcela Nascimento Melhado (315) passa da Estação Funcional para a Jessica por
`academia_transferir_credenciais`: 1 credencial, 3 mensalidades, 33
frequências, 6 barradas, 3 avisos e 1 cartão de CRM arquivado.

---

## 20261112170000_definer_fora_da_academia_so_pelo_servidor.sql

| | |
|---|---|
| **Autor** | Chat de acesso/academias |
| **Data** | 12/11/2026 |
| **Branch** | `main` (clone `C:\dev\fitmind-bugs`) |
| **Toca em dinheiro?** | Sim, na permissão: fecha quem podia pagar, adiar ou desfazer fatura, debitar carteira e marcar pedido como pago. Nenhuma regra de cálculo muda |
| **Aplicada em producao?** | **Sim — 12/11/2026**. Os 7 corpos alterados têm `md5(prosrc)` igual ao do arquivo; os 79 que só mudam de permissão, `md5` do conjunto igual antes e depois (`03bcdf0d…`) |

Continuação da `20261112150000`. Duas frentes:

**1. `academia_pode_ver` deixa de devolver `true` para `anon`.** Sem uid, só
passa quem não traz JWT de usuário: o `service_role` e o próprio banco (cron,
gatilho, MCP). A conta confere o papel do JWT (`auth.role()`) e o papel da
sessão (`current_setting('role')`, o `SET ROLE` do PostgREST). `anon` e
`PUBLIC` perdem o EXECUTE; as 23 policies que usam a função são `TO
authenticated`. Antes de mexer foi provado que nenhum dos 42 chamadores
transitivos dela (função → função e tabela escrita → gatilho) tem EXECUTE para
`anon` nem é gatilho, e que nenhum caminho saindo de `academia_agente_*` ou
`academia_importar_contratos` chega nela.

**2. Auditoria das SECURITY DEFINER fora de `academia_`.** Eram 271 (fora
gatilhos) com EXECUTE para `anon` ou `authenticated`. Ficaram como estão as que
dependem de quem chama (`auth.uid()`, direto ou por helper), as públicas de
propósito (catálogo, vitrine, vendedor, código de indicação, certificado) e os
helpers usados em policy.

- **76 só o servidor chama → EXECUTE só para `service_role`.** Todo `.rpc`
  delas em `src/` é `supabaseAdmin` (ou o `db` do robô, que é o `supabaseAdmin`
  do webhook `api.bot.eventos`). O único cron que chama uma delas roda como
  `postgres`. Nenhuma policy, view, default ou check as usa. As piores:
  `debit_user_wallets_cascade` (debitava qualquer carteira),
  `process_partner_product_order_paid` (marcava pedido como pago),
  `extend_*_card_access` (estendia carteirinha), `grant_partner_product_perks`,
  e quatro que "checavam" `is_admin(_admin_user_id)` com o id vindo do próprio
  chamador: `admin_mark_withdrawal_paid`, `admin_mark_student_withdrawal_paid`,
  `admin_advance_commission_release` e `fechar_rede_do_mes` (esta com `anon`).
  `admin_sincronizar_carteiras`, `recalcular_precos_modo_receive` e
  `refresh_coach_medals` tinham o mesmo defeito do `academia_pode_ver`
  (`IF auth.uid() IS NOT NULL AND NOT is_admin`) com EXECUTE para `anon`.
- **6 que o navegador chama → checagem no corpo e sem `anon`.**
  `process_subscription_invoice_payment` deixava qualquer logado marcar a
  própria fatura como paga por pix e destravar o acesso; agora admin paga
  qualquer uma, o dono só a própria e só com carteira, e o webhook do Mercado
  Pago entra sem uid. `postpone_subscription_invoice` e
  `revert_subscription_invoice_payment` (abertas a `anon`) passam a ser só de
  admin, e `reset_subscription_invoice_due_date` herda pela primeira.
  `carteirinha_definir_excecao`/`_revogar_excecao` usam o admin do JWT; o
  parâmetro só vale sem uid. `ensure_user_subscription` só cria a assinatura do
  próprio usuário, salvo admin ou gatilho (`pg_trigger_depth() > 0`).
  `carteirinha_situacao` e `is_user_blocked_by_subscription` só perdem `anon`.

Testado depois de aplicar, num `DO` que termina em `RAISE EXCEPTION` com
`set_config('role', ...)` e `request.jwt.claims`: 46 casos, todos com o
resultado esperado. `anon` recebe `permission denied`. Logado sem permissão
recebe `42501 Acesso negado`. Admin e `service_role` passam e param no erro de
negócio. O dono paga a própria fatura com carteira, e com pix não. As funções do
agente continuam executando para `anon` (param no segredo). A impressão digital
de `academia_pode_ver` para 360 pares logado × academia ficou igual à de antes
(`3bf1100a…`). Pela REST, com a chave do `.env`, as 11 funções testadas voltam
`401/42501`, e `catalogo_publico` continua `200`. Antes de aplicar houve um
ensaio com diff linha a linha dos 7 corpos contra produção. Depois da
aplicação, o agente da catraca sincronizou e registrou frequências.

Efeito colateral aceito: `update_coach_withdrawal_status` (INVOKER, sem
chamador no app) chama `admin_mark_withdrawal_paid` e passa a receber `42501`
no caminho "pago". O app paga saque por `admin-payouts.functions.ts`, com
`supabaseAdmin`.

---

## 20261112150000_funcoes_da_academia_so_pelo_servidor.sql

| | |
|---|---|
| **Autor** | Chat de acesso/academias |
| **Data** | 12/11/2026 |
| **Branch** | `main` (clone `C:\dev\fitmind-bugs`) |
| **Toca em dinheiro?** | Nao (só permissão; nenhum corpo de função muda) |
| **Aplicada em producao?** | **Sim — 12/11/2026**, `md5` dos 30 corpos igual antes e depois (`ce1b3a7d…`) |

Falha de segurança (LGPD). 30 funções `academia_*` SECURITY DEFINER passam a
ter EXECUTE só para `service_role` (e o dono `postgres`). Antes tinham para
`PUBLIC`/`anon`/`authenticated` e não conferiam acesso no corpo. Com a chave
anônima, `/rest/v1/rpc/academia_relatorio_pessoas` devolvia nome e telefone
dos alunos de qualquer academia (provado como `anon`: 1660 linhas da Estação).
Três outras famílias saíram na auditoria:

- **Escrita aberta:** `academia_renovar` lançava mensalidade, e com ela
  destravava catraca, para qualquer um.
- **Checagem que abre para anon:** `academia_pode_ver` devolve `true` com
  `auth.uid()` nulo, o que também vale para `anon`. `academia_recepcao_buscar`,
  `_entrada`, `academia_credencial_vincular`, `_credenciais_sugerir_vinculo` e
  `academia_padrao_do_aluno` respondiam a `anon`.
- **Abertas a qualquer logado:** `academia_avisos_pendentes` (nome e telefone),
  `academia_dayuse_avaliar` (dá para usar como oráculo de CPF) e outras.

Nenhuma das 30 é chamada pelo navegador. A tela usa server function com o
cliente admin, depois de `perfilComAcessoAcademia`, e as demais são chamadas
por gatilho, por cron (job de `postgres`) ou de dentro de outra SECURITY
DEFINER. Testado depois de aplicar: `anon` recebe `42501` no SQL e
`401/42501` na REST. O dono com o JWT dele também recebe `42501` chamando
direto, o que é esperado. Pelo `service_role` o relatório abre com os mesmos
números de antes. Uma chamada vinda de dentro de SECURITY DEFINER continua
funcionando, que é o caminho do agente da catraca, e o agente real fez
contato depois da aplicação. A migration traz uma trava que desfaz tudo se
alguma das 30 ficar aberta.

Fica de fora: `academia_agente_*` e `academia_importar_contratos` (segredo ou
token no corpo, chamadas com a chave anônima pelo agente) e as funções do
aluno (filtram por `meu_profile_id()`). **Quem recriar uma destas com DROP
precisa repetir o REVOKE**, porque o default privileges do Supabase devolve
EXECUTE para `anon` e `authenticated`.

---

## 20261112140000_dinheiro_fica_com_quem_recebeu.sql

| | |
|---|---|
| **Autor** | Chat de acesso/academias |
| **Data** | 12/11/2026 |
| **Branch** | `main` (clone `C:\dev\fitmind-bugs`) |
| **Toca em dinheiro?** | **Sim** — muda em que relatório e caixa a mensalidade é somada |
| **Aplicada em producao?** | **Sim — 12/11/2026**, `md5(prosrc)` das 5 funções conferido |

Coluna nova `academia_mensalidades.recebido_por`: a academia que recebeu o
dinheiro (nulo = `partner_id`). `academia_relatorio`, `academia_relatorio_extra`,
`academia_relatorio_pessoas_extra` e `academia_caixa_vendas` passam a somar
dinheiro por `COALESCE(recebido_por, partner_id)`; tudo o que é de pessoa
(situação, projeção, sem mensalidade, catraca, avisos) continua em
`partner_id`. `academia_transferir_credenciais` grava a origem em
`recebido_por` ao mover a mensalidade. As 3 mensalidades pagas da Glaucia e
da Jozilene ficam com `recebido_por` = Jessica.

Conferido: diferença linha a linha contra as definições antigas (guardadas em
`backup.funcoes_dinheiro_academia_20261112`) mostra só os filtros de
dinheiro; foto dos relatórios das 3 academias em 6 períodos antes e depois
(`backup.relatorio_academias_antes_20261112`) — só mudaram setembro, outubro
e o acumulado da Jessica (+R$ 425) e da Estação (−R$ 425); Reino, julho,
agosto e novembro idênticos, e nenhuma métrica de pessoa mudou. Régua da
catraca igual. Transferência ensaiada em transação desfeita grava a origem.
Permissões das funções iguais às de antes.

---

## 20261112120000_glaucia_e_jozilene_passam_para_a_estacao.sql

| | |
|---|---|
| **Autor** | Chat de acesso/academias |
| **Data** | 12/11/2026 |
| **Branch** | `main` (clone `C:\dev\fitmind-bugs`) |
| **Toca em dinheiro?** | Nao (R$ 425 em mensalidades externas mudam de relatorio, sem carteira) |
| **Aplicada em producao?** | **Sim — 12/11/2026**, resultado igual ao ensaio |

Glaucia Cristina Simi (29) e Jozilene Lima Marinho (271) passam da Jessica
para a Estação Funcional por `academia_transferir_credenciais`, com o
histórico: 2 credenciais, 5 mensalidades, 37 frequências, 1 barrada, 3
avisos. Ensaiada em transação desfeita antes. Conferido depois: nenhuma linha
delas ficou na Jessica, e a régua da Estação dá Jozilene liberada até 16/11 e
Glaucia bloqueada (venceu em 06/11), como antes.

---

## 20261109120000_mesma_pessoa_nao_ganha_segundo_identificador.sql

| | |
|---|---|
| **Autor** | Chat de acesso/academias |
| **Data** | 09/11/2026 |
| **Branch** | `main` (clone `C:\dev\fitmind-bugs`) |
| **Toca em dinheiro?** | Nao (move uma mensalidade de identificador, sem mudar valor) |
| **Aplicada em producao?** | **Sim — 09/11/2026**, `md5(prosrc)` conferido (`7e813b75…`) |

A Cryslaine Kelly (Estação Funcional) foi cadastrada duas vezes no balcão em
03/11: 700037 e 700038, três minutos depois e com um 9 a menos no telefone. O
rosto ficou no 700037 e a mensalidade no 700038, e a catraca respondia "Nao
cadastrado" (15 recusas `nao_encontrado`). A mensalidade passa para o 700037
e o 700038 é desligado. Backup em `backup.credencial_duplicada_20261109`.

Cria `academia_pessoa_ja_cadastrada`, só para `service_role`, que compara o
telefone por dígitos e também nome com nascimento. Ela substitui a busca por
telefone exato de `cadastrarPessoaAcademia`, que nunca achava os 482 cadastros
com telefone formatado. Testada contra os dados reais antes de aplicar: a
segunda tentativa da Cryslaine, a Hellen de hoje, um nome com acento e espaço
duplo, uma pessoa nova e um telefone de família (este volta com
`mesmo_nome = false`, que vira pergunta na tela).

---

## 20261027150000_desafio_aceita_mais_de_quatro_turmas.sql

| | |
|---|---|
| **Autor** | Chat do financeiro (carteiras) |
| **Data** | 27/10/2026 |
| **Branch** | `main` (clone C:devitmind-bugs) |
| **Toca em dinheiro?** | Nao |
| **Aplicada em producao?** | **Sim — 27/10/2026**, restrição conferida por consulta |

A Turma 5 do desafio de outubro não salvava: `competition_groups_group_number_check`
só aceitava 1 a 4. Passa a `group_number >= 1`. Nada no app nem nas funções do
banco dependia do teto; a numeração única por desafio continua na
`UNIQUE (competition_id, group_number)`. Testado em transação desfeita: turma
5 entra; turma 0 e turma 5 repetida continuam barradas.

---

## 20261027120000_baixa_manual_sem_minimo.sql

| | |
|---|---|
| **Autor** | Chat do financeiro (carteiras) |
| **Data** | 27/10/2026 |
| **Branch** | `main` (clone C:devitmind-bugs) |
| **Toca em dinheiro?** | **Sim** — libera baixa manual do admin abaixo de R$ 50 |
| **Aplicada em producao?** | **Sim — 27/10/2026**, `md5(prosrc)` conferido |

O gatilho `guard_withdrawal_request` barrava toda linha de saque abaixo de
R$ 50, inclusive a baixa manual do admin ("Lançar baixa", de um adiantamento
pago por fora — a Ana Flávia, em 27/10). O mínimo passa a valer só para o
pedido da pessoa; a baixa do admin é a feita com sessão de admin, ou pelo
servidor numa linha já `approved`/`paid`. Coach, parceiro, profissional e
aluno continuam com o mínimo (a função de saque e o código conferem também).

Testado em transação desfeita: pedido de R$ 10 da Ana pela função de saque,
linha aprovada gravada com a sessão dela e pedido `requested` gravado pelo
servidor — os três barrados; baixa do admin de R$ 10 passou e o disponível
caiu de R$ 22,64 para R$ 12,64.

---

## 20261016160000_empresa_bloqueada_sai_da_loja.sql

| | |
|---|---|
| **Autor** | Chat da loja |
| **Data** | 16/10/2026 |
| **Branch** | `main` (clone C:\dev\fitmind-bugs) |
| **Toca em dinheiro?** | Nao — mas barra venda de empresa bloqueada |
| **Aplicada em producao?** | **Sim — 16/10/2026**, `md5(prosrc)` das 2 funcoes conferido |

Bloquear a empresa parceira passa a tirar os produtos dela da loja e a barrar
pedido novo. Nova `parceiro_vende(empresa)` (aprovada e sem `blocked_at`, SECURITY
DEFINER para a policy nao depender de o aluno ler `partners`); a leitura publica
`partner_products_public_select_approved` passa a exigi-la; gatilho
`trg_parceiro_bloqueado_nao_vende` em INSERT de `partner_product_orders` (admin
passa).

Caso: Segredos da Strella, 19 produtos. Saem junto dois gratuitos sem empresa
(`partner_id` nulo) que ja nao funcionavam. Nenhum pedido existia nos produtos da
Strella. Testado como aluna, visitante e dona.

---

## 20261016120000_leitura_de_qr_no_balcao.sql

| | |
|---|---|
| **Autor** | Chat do QR no balcão — `database-architect` escreveu, a conversa principal aplicou |
| **Data** | 16/10/2026 |
| **Branch** | `main` (clone C:\dev\fitmind-bugs) |
| **Toca em dinheiro?** | Nao |
| **Aplicada em producao?** | **Sim — 16/10/2026**, `md5(prosrc)` das 6 funcoes conferido |

As duas abas de leitura do painel do parceiro voltam a funcionar.

- `partner_freebie_do_dia`: `r.status::text`. A coluna e enum e o `RETURNS TABLE`
  declara `text`; dava 42804 toda vez que a aba Scanner abria.
- `partner_preview_student`, `partner_scan_student`, `partner_preview_coupon` e
  `partner_redeem_coupon` passam a aceitar colaborador com `scanner.usar`, pela
  mesma regra de `redeem_partner_freebie` (que ja tinha sido corrigida e a aba QR
  nao). As duas de aluno ganham `_partner_id uuid DEFAULT NULL` - com `DROP` da
  assinatura `(uuid)` antes, para o PostgREST nao achar duas candidatas.
- Nova `partner_unidade_do_balcao(uuid)`: escolhe e autoriza a unidade da leitura
  de carteirinha, num lugar so.
- Grants explicitos nas seis: `authenticated` e `service_role`, sem `anon`.

Testado com rollback, simulando login: dono e colaborador 6/6 OK, estranho 6/6
barrado. O gatilho de 09/10 (cupom so vira `used` com carteirinha ativa) segue
valendo, agora tambem para colaborador.

---

## 20261014120000_saldo_e_um_so.sql

| | |
|---|---|
| **Autor** | Chat do financeiro (carteiras) |
| **Data** | 14/10/2026 |
| **Branch** | `main` (clone C:\dev\fitmind-bugs) |
| **Toca em dinheiro?** | **Sim** — muda a conferência do saque e acerta as tabelas de carteira |
| **Aplicada em producao?** | **Sim — 14/10/2026**, `md5(prosrc)` das 2 funções conferido |

A Marilene Araújo entrou bloqueada pela mensalidade e a tela mostrava
"Descontar da carteira (R$ 920,60)" — o ganho dela como coach, não o saldo. O
pagamento recusava, e o admin mostrava R$ 26,15. O conserto das telas está no
código (`src/lib/my-balance.functions.ts`); aqui:

- `carteira_atual` respondia a **qualquer um, sem login**, e com
  `_profile_id = null` devolvia nome, ganho, saque e saldo de todos.
  `REVOKE ... FROM PUBLIC` não tirava o `anon` (EXECUTE explícito por
  privilégio padrão). Agora: sem sessão só o servidor; com sessão, a própria
  carteira, ou todas se admin. Testado como Marilene, admin e servidor.
- `auditar_carteiras` deixava passar o `anon`. Ficou só `service_role`.
- `request_seller_withdrawal_atomic` conferia a soma das tabelas, incluindo
  `student_wallets` (só FitCoin). Passa a conferir `carteira_atual.disponivel`.
- Cron `carteiras-acompanham-o-extrato` (job 423, minuto 17 de toda hora):
  `auditar_carteiras(true)`. O cron das 03:00 só recalcula quem teve
  comissão liberada; venda de produto vencida ficava velha (Jean Reis: tabela
  R$ 0,06, saldo R$ 1.030,90). Rodado na hora: Jean e Nathan acertados.

Depois: 40 pessoas, soma das tabelas = `disponivel` em todas, auditoria 0,
carteira do sistema com diferença 0.

---

## 20261009140000_cupom_so_vale_com_carteirinha_ativa.sql

| | |
|---|---|
| **Autor** | Chat da carteirinha ativa sem pagamento |
| **Data** | 09/10/2026 |
| **Branch** | `main` (clone C:\dev\fitmind-bugs) |
| **Toca em dinheiro?** | **Sim, indiretamente** — cancela 23 cupons de beneficio gratuito |
| **Aplicada em producao?** | **Sim — 09/10/2026**, conferida por consulta |

Continuacao da 20261009120000, por decisao do Erick: cancelar os cupons de quem
esta bloqueado por mensalidade e exigir carteirinha ativa tambem na hora de
usar. Regra confirmada: em dia vale para dono da unidade e colaborador;
bloqueado cai para os dois.

Cancelou **23 cupons** `active` (21 de parceiro, 2 de profissional) de 12
pessoas. Sobraram 128 ativos, 73 de quem hoje nao tem carteirinha - esses
ficam travados e voltam a valer se a carteirinha voltar. Retrato do antes em
`backup.cupons_cancelados_20261009`.

A trava e o gatilho `guard_resgate_exige_carteirinha`, em `partner_coupons` e
`professional_coupons`, e **nao** dentro de `partner_redeem_coupon`: o cupom de
profissional nao tem funcao de balcao, e marcado como usado por UPDATE direto
pela policy "Professional updates own coupons". No gatilho a regra vale em
qualquer caminho. Admin passa.

**Fica em aberto:** 6 dos 23 cancelados eram da Arlete e da Gabi Litran, que
estao atrasadas na mensalidade mas tem carteirinha **paga por compra** (ate
11/10 e 27/11) - e a geracao de cupom so consulta `student_card_ativa`, entao
elas regeram num toque. Para o bloqueio valer ali, a mensalidade atrasada
teria que derrubar tambem o dia comprado.

---

## 20261009120000_carteirinha_de_parceiro_exige_estar_em_dia.sql

| | |
|---|---|
| **Autor** | Chat da carteirinha ativa sem pagamento |
| **Data** | 09/10/2026 |
| **Branch** | `main` (clone C:\dev\fitmind-bugs) |
| **Toca em dinheiro?** | **Sim, indiretamente** — tira o beneficio gratuito de 16 inadimplentes |
| **Aplicada em producao?** | **Sim — 09/10/2026**, `md5(prosrc)` das 5 funcoes conferido |

A carteirinha da Claudia Vilma Bugs estava ativa sem compra nenhuma e com a
mensalidade bloqueada em setembro e outubro. O `card_valid_until` dela e nulo:
quem segurava a carteirinha era `student_has_partner_benefits`, que so olhava
"existe unidade aprovada com produto ativo em students.partner_id" e **nao
olhava pagamento**. Como `partner_id` tambem aponta para a propria unidade de
quem e dono dela, todo parceiro virou portador vitalicio.

Alem disso, **o resgate nao era verificado no servidor**: `requireCard()` so
existe na tela, e as tres funcoes de resgate (cupom de parceiro, cupom de
profissional, brinde FitMind) nunca perguntaram pela carteirinha.

Cria `student_card_ativa(aluno)` com a regra num lugar so (dia comprado **ou**
beneficio de parceiro em dia) e chama ela nas tres. `student_has_partner_benefits`
passa a exigir `NOT is_user_blocked_by_subscription(user_id)` e a ignorar
produto com `deleted_at`.

Efeito medido: de 26 que viviam so do beneficio, **16 perderam a carteirinha**
(os bloqueados) e **10 continuaram** (os que pagam). Voltam sozinhos ao pagar.

**Fica em aberto:** 88 cupons `active` de gente sem carteirinha hoje continuam
resgataveis - `partner_redeem_coupon` valida parceiro, token, status e horario,
nunca a carteirinha. E se o beneficio deve valer para o dono da unidade ou so
para colaborador e decisao de negocio: hoje vale para os dois, em dia.

---

## 20261005120000_avaliacao_importada_duas_vezes.sql

| | |
|---|---|
| **Autor** | Chat de cadastro duplicado |
| **Data** | 05/10/2026 |
| **Branch** | `main` (clone C:\dev\fitmind-bugs) |
| **Toca em dinheiro?** | Nao |
| **Aplicada em producao?** | **Sim — 05/10/2026**, conferida por consulta |

Apaga **6.370 copias exatas** de avaliacao fisica em 3.105 fichas, sobra de duas
importacoes que rodaram duas vezes: a reimportacao da Ana Flavia em 28/05/2026
(1.753 linhas) e a do Nathan em 06/07/2026, que gravou tudo em dobro no mesmo
dia (4.614 linhas). De 22.575 avaliacoes para 16.205.

Copia exata = linha identica campo a campo a outra, ignorando `id`,
`created_at` e `updated_at`. Fica uma de cada, preferindo a que tem link
publico; linha com link nunca e apagada.

**Nao toca** em duas coisas que tambem apareciam agrupadas: 782 pares com a
mesma data e medida diferente (sao duas pesagens de verdade) e as 9.336 linhas
do Lucinei criadas em 28/05/2026, em que o importador carimbou a data da
importacao em todas — e data perdida, nao copia.

Depois: zero copia exata na base, nenhuma ficha sem avaliacao, nenhum
`/resultado/` quebrado. Os 8 links publicos orfaos que existem sao anteriores,
todos de avaliacao que o proprio coach apagou — o fluxo de exclusao do coach
nao limpa `assessment_shares`. Detalhes em
`docs/contexto/fitmind-avaliacoes-importadas.md`.

Retrato do antes em `backup.avaliacoes_duplicadas_20261005` (6.370 linhas, a
linha inteira em `to_jsonb`).

---

## 20261003130000_emmily_ventura_as_avaliacoes_dela.sql

| | |
|---|---|
| **Autor** | Chat de cadastro duplicado |
| **Data** | 03/10/2026 |
| **Branch** | `main` (clone C:\dev\fitmind-bugs) |
| **Toca em dinheiro?** | Nao |
| **Aplicada em producao?** | **Sim — 03/10/2026**, conferida por consulta |

Liga as tres avaliacoes de 2024/2025 da Emmily (ficha "Emmily Costa Ventura",
aberta na mao pela Ana Flavia em 18/05/2026, solta de qualquer login) a ficha do
login dela, leva a altura 155 junto, apaga as tres copias identicas da
reimportacao de 28/05/2026 e remove a ficha antiga, ja vazia. A coach deixa de
ver duas Emmilys e a Emmily passa a ver as proprias avaliacoes.

Retrato do antes em `auditoria.emmily_ventura_avaliacoes_20261003` (8 linhas).

**Fica em aberto:** a reimportacao de 28/05 atingiu **3.683 clientes de 4
coaches** — 9.669 linhas sobrando, 6.347 pares identicos campo a campo. So as
tres da Emmily foram limpas.

---

## 20261003120000_emmily_ventura_um_cadastro_so.sql

| | |
|---|---|
| **Autor** | Chat de cadastro duplicado |
| **Data** | 03/10/2026 |
| **Branch** | `main` (clone C:\dev\fitmind-bugs) |
| **Toca em dinheiro?** | **Sim** — cancela a mensalidade duplicada de R$ 100 e tres faturas (R$ 300 em aberto) |
| **Aplicada em producao?** | **Sim — 03/10/2026**, conferida por consulta |

Unifica os dois cadastros da Emmily Ventura (icloud 12:54 e gmail 12:59 de
19/08/2026) no do gmail, que e o mais recente e o unico com historia. Usa a
`admin_merge_profiles` que ja existia, em `dry_run` antes. Leva o ramo de
atividade, que so existia na duplicada.

Depois da unificacao devolve a **unidade duplicada** para o perfil morto e a
bloqueia: a funcao traz a unidade da origem para o perfil que fica, e como o app
escolhe a unidade aprovada **mais antiga**, a vazia esconderia a de verdade (dois
produtos, 16 cupons, uma colaboradora). Apaga tambem dois retratos de carreira
zerados que ficaram com coach de um lado e perfil do outro.

Retrato do antes em `auditoria.emmily_ventura_20261003` (48 linhas).

---

## 20260924200000_cada_academia_manda_pelo_proprio_numero.sql

| | |
|---|---|
| **Autor** | Chat do robo/WhatsApp |
| **Data** | 24/09/2026 |
| **Branch** | `main` (clone C:\dev\fitmind-bugs) |
| **Toca em dinheiro?** | Nao |
| **Aplicada em producao?** | **Sim — 24/09/2026**, `md5(prosrc)` conferido (`958a5808...`) |

`bot_escolher_conexao` passa a ordenar pelo numero da propria academia antes do
numero do grupo. Antes, com duas conexoes de prioridade igual, o desempate por
"quem enviou menos hoje" entregava a campanha de uma academia ao chip da outra:
simulado com o numero da Jessica ligado, a campanha da Estacao sairia pelo
WhatsApp dela. O numero do grupo continua como reserva quando o proprio esta
fora do ar.

---

## 20260917230000_nutricionista_recebe_na_carteira_dela.sql

| | |
|---|---|
| **Autor** | Chat de financeiro/nutricionista |
| **Data** | 17/09/2026 |
| **Branch** | `main` (clone C:\dev\fitmind-bugs) |
| **Toca em dinheiro?** | **Sim** — registra R$ 94,00 pagos ao Helton por Pix, fora do sistema |
| **Aplicada em producao?** | **Sim — 17/09/2026**, `md5(prosrc)` das 2 funcoes conferido |

`pay_nutritionist_available` para de gravar `withdrawal_requests` (o pagamento de
nutricionista virava "pago a mais" na carteira de coach da mesma pessoa, porque o
ledger nao conhece ganho de nutricionista). `recalc_nutritionist_wallets` passa a
contar `paid` e a recalcular o sacado a partir dos lancamentos, e fica so com
`service_role` (estava aberta para anon).

Dados: a fatia de nutricionista da venda FM-D77E7F0E (R$ 94,00) sai do sistema e
vai para o Helton Matos Fernandes, ja paga. Carteira de coach dele conferida antes
e depois: igual. Definicoes antigas em `auditoria.funcoes_nutricionista_20260917`.

---

## 20260917120000_fitmind_volta_e_ocultar_por_categoria.sql

| | |
|---|---|
| **Autor** | Chat de loja/curadoria |
| **Data** | 17/09/2026 |
| **Branch** | `main` (clone C:\dev\fitmind-bugs) |
| **Toca em dinheiro?** | Nao |
| **Aplicada em producao?** | **Sim — 17/09/2026**, conferida por simulacao de RLS (coach esconde, aluno da rede herda) |

Tres coisas, as tres de dados/constraint (nenhuma funcao mudou):

1. Remove as duas ocultacoes `vendor_fitmind` de pe — Nathan Utuari (15/09, topo
   da rede, 571 alunos) e Tatiane (30/08, dentro da rede dele) —, feitas por um
   toque sem confirmacao no cartao do topo da loja nova. Copia em
   `auditoria.ocultacoes_fitmind_20260917`, com o INSERT de volta comentado na
   migration.
2. Os 56 espelhos Herbalife da Arlete (12/09) saem da secao/categoria
   desativadas (`...0002`) para as canonicas (`...0001`). Copia em
   `auditoria.herbalife_espelho_20260917`.
3. O CHECK de `coach_store_hidden_items.target_type` passa a aceitar
   `'category'`. Antes, esconder categoria dava erro de constraint.

---

## 20260915170000_grupo_vale_para_o_agente_inteiro.sql

| | |
|---|---|
| **Autor** | Chat de acesso/academias |
| **Data** | 14/09/2026, 23h de Cuiaba (academia fechada) |
| **Branch** | `main` (clone C:\dev\fitmind-bugs) |
| **Toca em dinheiro?** | Nao — as 10 mensalidades movidas eram importadas, R$ 0 |
| **Aplicada em producao?** | **Sim — 14/09/2026**, `md5(prosrc)` das 11 funcoes conferido |

Nove funcoes do agente da catraca passam a olhar o grupo (Estacao + Jessica):
`enviar`, `credenciais_importar`, `credenciais_pendentes`, `faces_a_enviar`,
`face_enviada_confirmar`, `marcar_rostos`, `pessoas`, `credencial_desligar`,
`credencial_editar`. Nova `academia_credencial_no_grupo` (auxiliar) e
`academia_transferir_credenciais` (transferencia com historico). As duas novas
sem EXECUTE para anon/authenticated.

Depois das funcoes, transferidas 10 alunas da Estacao para a Jessica (lista e
ids no fim da migration): 10 credenciais, 10 mensalidades, 24 frequencias, 14
barradas, 4 avisos, 10 cartoes arquivados no funil da Estacao com nota. O
retrato do leitor saiu identico (416 pessoas, md5 `c774819e…` antes e depois).

**Backup das 9 definicoes antigas** em `public._backup_agente_20260915` (RLS
ligada, sem grant). Apagar depois que a catraca da Estacao registrar passagens
normais com as funcoes novas.

---

## 20260912160000_cortesia_aparece_no_relatorio.sql

| | |
|---|---|
| **Autor** | Chat de acesso/academias |
| **Data** | 12/09/2026 |
| **Branch** | `main` (clone C:\dev\fitmind-bugs) |
| **Toca em dinheiro?** | Nao — so leitura de relatorio |
| **Aplicada em producao?** | **Sim — 12/09/2026**, `md5(prosrc)` das duas funcoes conferido |

Reescreve `academia_relatorio` e `academia_relatorio_pessoas_extra` a partir da
definicao que estava em producao (nao da ultima migration do repo). Cortesia —
mensalidade nao importada com valor zero — deixa de contar como venda
(`financeiro.cortesias`), ganha linha propria em `por_forma` (com `qtd`, que todas
as linhas passam a trazer) e lista propria (`forma` + filtro `cortesia`). As listas
de recebido, renovacoes e plano escrevem "cortesia" no lugar de "R$ 0,00 · forma".

Compativel com a tela anterior: os campos novos sao aditivos, e a linha `cortesia`
aparece com o nome cru e R$ 0,00 ate a tela nova subir.

---

## 20260912100000_pdv_patio_operacao.sql

| | |
|---|---|
| **Autor** | Chat do PDV de estacionamento |
| **Data** | 12/09/2026 |
| **Branch** | `main` (clone C:\dev\fitmind-bugs) |
| **Toca em dinheiro?** | Nao — so leitura |
| **Aplicada em producao?** | **Nao** |

Fase 2 do PDV, parte que nao toca dinheiro. Tres funcoes de operacao do patio:
`pdv_patio` (lista com tempo e valor ja resolvidos), `pdv_abrir_ticket` (acha ou
cria o veiculo e abre o ticket numa chamada so) e `pdv_veiculo_resumo` (historico
curto do carro).

**Nao cria tabela nem coluna.** Nenhuma venda, pagamento, turno ou lancamento
financeiro — isso e o resto da fase 2 e fica para depois do aval. O valor que
`pdv_patio` devolve e leitura da regua da fase 1, calculada no banco de proposito:
se a tela somasse fracoes por conta propria existiriam duas reguas, a que cobra e
a que o cliente le.

**Depende de 20260909120000_pdv_patio_e_tarifa.sql**, que ainda nao foi aplicada.
Aplicar as duas na ordem.

---

## 20260909120000_pdv_patio_e_tarifa.sql

| | |
|---|---|
| **Autor** | Chat do PDV de estacionamento |
| **Data** | 09/09/2026 |
| **Branch** | `main` (clone `C:\dev\fitmind-bugs`) |
| **Toca em dinheiro?** | **Parcialmente — precisa do aval do financeiro antes de aplicar** |
| **Aplicada em producao?** | **Nao** |

Fase 1 do PDV: `pdv_vagas`, `pdv_tarifas`, `pdv_veiculos`, `pdv_tickets`, mais
`pdv_normalizar_placa`, `pdv_timezone`, `pdv_tarifa_para`, `pdv_valor_fracoes`,
`pdv_valor_tarifa` e `pdv_calcular_tarifa`. Desenho em `PDV-ESTACIONAMENTO.md`.

**Por que "parcialmente".** Nao encosta em carteira, comissao, fatura, taxa nem
em nenhuma tabela do motor financeiro — nao chama `process_partner_product_order_paid`
e nao credita ninguem. Mas **cria colunas de valor** (`primeira_fracao_valor`,
`teto_periodo_valor`, `valor_fixo`, `pdv_tickets.valor_calculado`) e define o
preco cobrado do cliente final. Pela regra deste arquivo, isso pede aviso ao
chat financeiro **antes** de aplicar, nao depois.

**Protecao de relogio (12/09/2026):** um gatilho normaliza `saida_em` para
`entrada_em` quando a saida vem antes da entrada. Sem isso o CHECK barraria o
UPDATE e o carro ficaria preso no patio — o iDFace deste projeto ja chegou com
quatro horas de atraso, entao relogio de dispositivo errado nao e hipotese.

**Duas permissoes novas esperadas em `partner_members.permissoes`:**
`pdv.operar` (tickets e veiculos, o dia a dia) e `pdv.configurar` (vagas e
tarifas). A separacao e proposital: quem opera a guarita nao muda o preco.

**Verificacao:** `docs/propostas/2026-09-09-pdv-fase1-testes.sql`. A parte A e
pura e pode rodar em producao; a parte B cria e desfaz dados em transacao com
ROLLBACK e precisa de um `partner_id` de teste; a parte C e manual, pelo app,
para provar a RLS com dois parceiros.

A regua aritmetica foi provada fora do banco em 09/09/2026 (14 casos de borda:
tolerancia exata, fracao comecada, teto por periodo de 24h, multiplos dias,
regra fixa e relogio invertido). Isso prova a conta, **nao** o SQL — a maquina
de desenvolvimento nao tem Postgres nem Docker.

---

## 20260805140000_bot_v2.sql

| | |
|---|---|
| **Autor** | Chat de acesso/academias |
| **Data** | 05/08/2026 |
| **Toca em dinheiro?** | Nao |
| **Aplicada em producao?** | **Sim — 05/08/2026** |

Rotacao de numeros de WhatsApp (prioridade, limite diario por chip, bloqueio),
verificacao invertida por WhatsApp, disparos, e vinculo automatico da conversa
com o funil do CRM.

Conferido pela API REST (fonte confiavel; o texto do editor do Lovable engana):
6 tabelas e 8 funcoes respondendo.

**Nova permissao esperada em partner_members.permissoes:** `robo`.

### Armadilha do editor que voltou a aparecer

O botao Limpar nao funciona com dialogo aberto, e a colagem seguinte CONCATENA
em vez de substituir. A solucao que funcionou: clicar no editor e usar Ctrl+A
e Delete pelo teclado real. O botao tambem muda de nome conforme o idioma da
interface (Run / Executar / Correr).

---

# Registro de migrations fora do chat financeiro

O chat financeiro é o dono de `supabase/migrations/`. Este arquivo registra as
exceções autorizadas: migrations **que não tocam em dinheiro**, escritas por
outros chats, para que o financeiro saiba o que entrou sem precisar auditar o
diretório inteiro.

Regra combinada: migration sem dinheiro pode ser escrita fora do financeiro,
desde que (1) o chat financeiro seja avisado e (2) entre nesta tabela.

Nunca entram aqui: DDL sobre carteiras, comissões, faturas, assinaturas,
pagamentos, taxas, ou qualquer coluna de valor (`cost`, `commission_*`,
`tax_percentage`, `app_fee`, `coupon_code`). Isso continua exclusivo do
financeiro.

---

## 20260731210000_bot_infra.sql

| | |
|---|---|
| **Autor** | Chat de acesso/academias |
| **Data** | 31/07/2026 |
| **Branch** | `main` (clone `C:\dev\fitmind-bugs`) |
| **Toca em dinheiro?** | Não |
| **Aplicada em produção?** | **Sim — 04/08/2026**, pelo editor SQL do Lovable |

### Conferência pós-aplicação (04/08/2026)

Verificado pela API REST do Supabase, que é a fonte confiável (o texto do editor
do Lovable engana — ver notas abaixo):

| item | estado |
|---|---|
| `bot_conexoes`, `bot_fluxos`, `bot_passos`, `bot_opcoes`, `bot_conversas`, `bot_mensagens` | todas existem |
| coluna `bot_mensagens.status` (fila de saída) | ok |
| `bot_acesso_dono`, `bot_acesso_conexao`, `bot_clonar_fluxo` | existem |
| 6 tabelas com RLS, 12 políticas | confirmado por consulta |
| gatilhos | o lote aplicou com "Query succeeded" e colagem limpa (1307 de 1306 caracteres), mas **não foi possível reconfirmar por consulta** — o editor entrou em laço de diálogo. Confirmar rodando: `SELECT count(*) FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid WHERE NOT t.tgisinternal AND c.relname LIKE 'bot%'` — esperado 5 |

### Armadilhas do editor SQL do Lovable (custaram tempo nas duas migrations)

1. **Falso positivo de "operação destrutiva".** Ele acusa qualquer SQL que
   contenha as palavras DELETE, UPDATE ou ALTER — inclusive quando é só o nome
   do privilégio em `GRANT SELECT, INSERT, UPDATE, DELETE`.
2. **O diálogo bloqueia o botão Clear.** Com ele aberto, a colagem seguinte
   **concatena** em vez de substituir, e o SQL sai corrompido. Sempre conferir
   se o tamanho colado bate com o esperado antes de executar.
3. **O editor guarda o conteúdo entre sessões.** Recarregar a página não limpa.
4. **"Query succeeded" na tela não prova nada** quando houve concatenação.
   Verificar sempre pela API REST (`/rest/v1/rpc/<funcao>`: 404 = não existe;
   401 = existe e negou para anon, que é o esperado).
5. **A interface alterna entre inglês e português** no meio da sessão — os
   botões viram "Executar", "Limpar", "Corra de qualquer maneira".

### O que cria

Robô de atendimento por WhatsApp, na mesma arquitetura do CRM: ancorado em
`(escopo, owner_id)`, com fluxos clonáveis entre painéis.

Tabelas: `bot_conexoes`, `bot_fluxos`, `bot_passos`, `bot_opcoes`,
`bot_conversas`, `bot_mensagens`.

Funções: `bot_acesso_dono(text, uuid)`, `bot_acesso_fluxo(uuid)`,
`bot_acesso_conexao(uuid)`, `bot_marcar_ultima_mensagem()`,
`bot_clonar_fluxo(uuid, text, uuid, text)`.

**Permissão nova esperada em `partner_members.permissoes`:** `robo`.

### Por que não é financeira

Nenhuma tabela de dinheiro é lida ou alterada. As únicas chaves estrangeiras
para fora do robô são `profiles` e `crm_cartoes`, e nenhuma delas é modificada.

### Decisões que valem registro

**A conversa aponta para um cartão do CRM** (`bot_conversas.cartao_id`). O que o
robô descobre vira lead no funil sem digitação manual.

**Credenciais do WhatsApp não ficam no banco.** A sessão vive no conector, na
máquina da academia. Aqui só existe estado de conexão e `webhook_segredo`, que o
conector usa para provar que a chamada é dele.

**Fila de saída em vez de chamada direta.** O conector roda no PC da academia,
atrás de NAT e sem IP fixo — a nuvem não alcança ele. Então mensagens de saída
nascem com `status = 'pendente'` e o conector *busca* a fila. Uma constraint
garante que mensagem de entrada nunca entre nessa fila por engano.

**`chave` é o identificador estável do passo dentro do fluxo.** É por ela que a
clonagem religa os ponteiros no destino, em vez de mapear UUID a UUID.

**Clone nasce desativado** (`ativo = false`), para ninguém publicar um
atendimento sem revisar.

### Validação feita antes de subir

PostgreSQL 16, banco recriado do zero com stubs + CRM + robô:

- aplicada duas vezes seguidas sem erro (idempotente)
- 6 tabelas com RLS, 12 políticas, 5 funções, 5 gatilhos
- academia B não vê fluxo, conversa nem mensagem da academia A
- funcionário sem a permissão `robo` não vê nada
- webhook repetido não duplica mensagem (índice único em `wa_id`)
- ciclo completo da fila: enfileira, conector busca, confirma envio, fila esvazia
- clonagem religa ponteiros dentro do clone, sem vazar para o fluxo de origem
- clonagem de fluxo alheio é bloqueada

**Dois bugs que a validação pegou:** `gen_random_bytes` exige a extensão
pgcrypto (trocado por `gen_random_uuid`, nativo), e um `UPDATE` referenciava o
alias do alvo dentro do `JOIN` do `FROM`, o que o Postgres recusa.

### Pendências

- [ ] Aplicar em produção
- [ ] Endpoints do app para o conector (webhook de entrada, fila de saída, status)
- [ ] Conector para o PC da academia
- [ ] Interface de fluxos e caixa de entrada

---

## 20260730190000_crm_infra.sql

| | |
|---|---|
| **Autor** | Chat de acesso/academias |
| **Data** | 30/07/2026 |
| **Branch** | `feat/bugs` (clone `C:\dev\fitmind-bugs`) |
| **Toca em dinheiro?** | Não |
| **Aplicada em produção?** | **Sim — 30/07/2026**, pelo editor SQL do Lovable |

### O que cria

Motor de quadros estilo Trello, genérico e reaproveitável por qualquer painel.

Tabelas: `crm_quadros`, `crm_colunas`, `crm_etiquetas`, `crm_cartoes`,
`crm_cartao_etiquetas`, `crm_atividades`.

Funções: `crm_acesso_quadro(uuid)`, `crm_clonar_quadro(uuid, text, uuid, text)`,
`crm_touch_updated_at()`, `crm_registrar_mudanca_coluna()`.

### Por que não é financeira

Nenhuma tabela de dinheiro é lida ou alterada. O cartão do CRM referencia
`leads` e `profiles`, e nada mais. Não há valor, comissão, fatura nem carteira
em lugar nenhum do schema. Se o CRM um dia precisar mostrar o valor de um plano,
isso vira leitura via view/RPC do financeiro — não coluna nova aqui.

### Tabelas existentes que ela referencia (só como chave estrangeira)

- `public.profiles` — criador, responsável, dono de quadro de coach/profissional
- `public.leads` — vínculo opcional do cartão com um lead já cadastrado

Não altera nenhuma delas.

### Como o acesso funciona

Tudo passa por `crm_acesso_quadro(quadro_id)`, e as políticas só chamam essa
função. O quadro é ancorado em `(escopo, owner_id)`:

| escopo | quem enxerga |
|---|---|
| `parceiro` | `partner_pode(owner_id, 'crm')` — dono, quem tem a permissão `crm`, ou admin |
| `coach` | o profile dono é o usuário logado |
| `profissional` | o profile dono é o usuário logado |
| `admin` | `is_admin(auth.uid())` |

Reusa os helpers que já existiam (`partner_pode`, `is_admin`) em vez de criar
regra paralela. Segue a convenção do projeto: `auth.uid()` bate em
`profiles.user_id`, nunca em `profiles.id`.

**Permissão nova esperada em `partner_members.permissoes`:** `crm`. Quem for
`owner` do parceiro já passa sem precisar dela.

### Clonagem entre painéis

`crm_clonar_quadro(origem, escopo, owner_id, nome)` copia **estrutura**
(colunas + etiquetas), nunca cartões — dado de uma academia não entra na outra.
Quadros com `modelo = true` são visíveis a todos e servem de ponto de partida;
os demais só clonam com acesso à origem.

### Validação feita antes de subir

Rodada em PostgreSQL 16 local, com stubs de `profiles`, `partners`,
`partner_members`, `leads`, `is_admin` e `partner_pode`:

- aplicada duas vezes seguidas sem erro (idempotente)
- gatilho de mudança de etapa grava na linha do tempo
- `updated_at` se atualiza sozinho
- academia A não enxerga quadro, cartão nem consegue escrever na academia B
- funcionário sem a permissão `crm` não vê nada, mesmo sendo da academia
- clonagem entre painéis funciona; clonagem de quadro alheio é bloqueada

**Achado que essa validação pegou:** o projeto não recebe acesso automático ao
schema `public`. Sem `GRANT ... TO authenticated` explícito por tabela, o app
levaria `permission denied` mesmo com o RLS correto. As 6 tabelas já saem com o
grant.

### Pendências

- [x] Aplicar em produção — feito em 30/07/2026
- [ ] Regenerar `src/integrations/supabase/types.ts` (as telas usam cliente
      destipado enquanto isso; depois dá para trocar por acesso tipado)
- [ ] Conferir/remover a linha de teste de fumaça (ver abaixo)
- [ ] Interface do parceiro (hoje o CRM só está no painel admin)

### Conferência pós-aplicação (produção)

Rodado no editor SQL após aplicar:

| item | esperado | encontrado |
|---|---|---|
| tabelas com RLS | 6 | 6 |
| políticas | 9 | 9 |
| funções | 4 | 4 |
| gatilhos | 4 | 4 |

Teste de fumaça em produção: criado um quadro, movido um cartão de etapa, e o
gatilho gravou a atividade `mudanca_coluna` corretamente (1 registro).

**Ponto em aberto:** o quadro de teste chamado `ZZZ teste de fumaca`
(`escopo='admin'`, `modelo=true`) foi apagado com um DELETE confirmado no
editor, mas a interface do Lovable ficou instável e não deu para ler o retorno
final. Ele não aparece em nenhuma tela atual (a página admin filtra
`escopo='parceiro'`), então não atrapalha o uso. Para confirmar e limpar:

```sql
SELECT id, nome, escopo, modelo FROM public.crm_quadros WHERE nome LIKE 'ZZZ%';
DELETE FROM public.crm_quadros WHERE nome LIKE 'ZZZ%';
```

Observação sobre o `updated_at`: no teste ele saiu igual ao `created_at` porque
o editor roda tudo numa transação só e `now()` devolve o horário de início da
transação. Não é defeito — no teste local, com comandos em transações
separadas, o gatilho atualizou corretamente.

Observação sobre o editor do Lovable: ele acusa "operação destrutiva" quando o
SQL contém a palavra DELETE, mesmo que seja só o privilégio em
`GRANT SELECT, INSERT, UPDATE, DELETE`. É falso positivo.


---

## 20260804120000_crm_v2.sql

| | |
|---|---|
| **Autor** | Chat de acesso/academias |
| **Data** | 04/08/2026 |
| **Toca em dinheiro?** | Nao |
| **Aplicada em producao?** | **Sim — 04/08/2026** |

Separa funil de quadro (coluna `tipo`), adiciona `crm_cartoes.origem`, e cria
`crm_criar_quadro` e `crm_importar_contatos`. Confirmado pela API REST: as duas
funcoes existem e as duas colunas respondem.

Corrige tambem `src/lib/admin-crm.functions.ts`, que usava `.maybeSingle()` para
buscar o quadro do dono — isso quebraria assim que existisse um segundo funil.
