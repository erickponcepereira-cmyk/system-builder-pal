---
name: fitmind-vertical-acesso
description: "Decisões do Erick sobre a vertical de acesso da FitMind: unidade = parceiro, mensalidade de academia é nova, sincronização em vez de cache, bloqueio em D+4"
metadata: 
  node_type: memory
  type: project
  originSessionId: 6e4322ed-4790-4527-8909-cd39a08137f1
  modified: 2026-08-13T00:16:52.930Z
---

Decidido em 12/08/2026, depois da prova física da catraca
([[catraca-solution-protocolo]]). Plano completo em
`C:\dev\fitmind-acesso\PLANO-VERTICAL-ACESSO.html`.

**A unidade é o parceiro.** Academias são cadastradas dentro de Parceiros — não
existe nem deve existir tabela `unidades` separada. Uma migration já derrubou
`partners_profile_id_key`, então um mesmo dono tem várias unidades. Eu errei isso
na primeira leitura por procurar `unidade/gym/tenant` em vez de *parceiro*.

**Mensalidade de academia não existe no sistema e é coisa a criar.** As tabelas
`subscriptions`/`subscription_invoices`/`recurring_charges` são o **custo da
plataforma**, não mensalidade de aluno de academia. Não reaproveitar
`end_date`/`valid_until`/`due_date`/`expires_at` para acesso: entra um campo novo
`valido_ate`, chaveado por `(partner_id, student_id)`.

**Invariante inegociável:** a unidade só *monitora* quem frequenta. O aluno
continua sendo do **coach responsável**, que mantém integralmente a comissão das
compras dele. Nenhuma consulta de comissão pode passar pelo vínculo com a
unidade — se passar, o modelo foi quebrado.

**Offline: sincronização, não cache.** Retrato local atualizado ao ligar o PC, ao
abrir o app, no instante em que a internet volta, e por um botão manual
"Sincronizar agora" — este último é obrigatório, é o caso do aluno que acabou de
pagar na recepção.

Outras decisões: bloqueio em **D+4** (libera até o fim do D+3); cada academia só
libera os seus alunos (coprodução entre academias fica para depois); liberação
manual pela recepção existe e **exigir senha é configurável por academia**;
day-use/aula experimental é **caminho separado** com regra por academia (uma vez
na vida, uma vez por mês, livre, desativado).

**Superfícies de teste** vão para uma aba dentro do painel de parceiro, perfil
"teste academia parceiro", nunca na área pública. O Erick nomeou
`erickponcepereira@outlook.com` e `nathan.utuari@gmail.com` — mas a decisão
anterior foi gatear por `profiles.is_master_admin` e não por lista de e-mail
(ver [[fitmind-loja-unificada]]); confirmar antes de implementar.

Interface usa o padrão gráfico que a FitMind já tem, sem identidade nova. O
gancho de white label já existe no banco: `brand_themes` + `partners.brand_theme_key`.

**Tudo tem que ser configurável.** O que a academia solta para o aluno se
configura dentro do parceiro; o perfil da academia, pelo admin.

## Estado em 12/08/2026

Entregue na aba "Academia (teste)" do painel de parceiro, gate duplo
(`is_master_admin` **e** membro/dono da academia). Commits `dbab1c4f`,
`a1608be1`, `5a35c25b`, `2cd62cb1` em `main`.

Existe: `academia_mensalidades` (com `status` e cancelamento que preserva o
histórico), `partner_acesso_config`, `partner_taxas_externas`, `academia_avisos`,
`academia_avisos_modelos`. Régua em `acesso_classificar`, consumida por
`acesso_avaliar` (catraca) e `acesso_avaliar_academia` (tela). Avisos em d3, d2,
d1, d0 e `ultimo_dia` (= `-dias_carencia`), com texto editável por academia.

**Regra que se repetiu três vezes:** toda lógica de negócio mora no banco, uma
vez só. Já houve duplicação da régua em TS e da montagem de campanha — as duas
foram consolidadas em SQL.

**Nada envia sozinho.** `academia_avisos_preparar` monta `bot_disparos` em
rascunho; o envio é o `dispararCampanha` da aba Robô, onde ficam limite diário do
chip, intervalo e deduplicação. `academia_avisos` registra que o aviso foi
*gerado*; entrega é `bot_disparo_alvos.status`. ~~O `pg_cron` não foi agendado
ainda, de propósito.~~ **Desatualizado: em 02/09/2026 havia três jobs ativos —
ver a seção de 02/09 no fim deste arquivo.**

Armadilha: o robô substitui `{nome}` no envio, mas **não** `{data}` — a data é
resolvida na montagem da campanha.

Falta: agendar o cron, day-use, e toda a ponte iDFace → decisão → catraca
(endpoint de decisão, agente local, idempotência em disco, anti-replay).

## 19/08/2026 — o cutover funcionou, e a divergência era relatório

Primeira janela de sombra com alunos reais deu 14 comparações, 10 divergentes,
quase todas "eu negado, ele liberado". **A hipótese de que a academia liberava
vencido por cortesia está descartada.** A lista mestra de clientes do Next Fit
mostra 149 contratos ativos; os relatórios de detalhe por plano trazem só 96.
Os relatórios de plano saem filtrados — não é política frouxa, é fonte
incompleta.

Consequência prática: **faltam 53 pessoas com contrato ativo e sem data de
validade**, e sem data não dá para lançar mensalidade. Enquanto isso não for
resolvido o cutover definitivo barra gente que entra hoje. O relatório a pedir é
contratos sem filtro de período, com **matrícula + telefone + validade** — a
conferência é chegar a 149 ativos, não 96. A matrícula importa porque
`academia_importar_contratos` casa por **nome** (normaliza só caixa e espaço).

O único caso real de gente no leitor sem cadastro no Next Fit é a referência 317.

Reinstalar o agente **cria pareamento novo** e o registro antigo continua ativo
com segredo válido — chegou a haver três "PC da recepcao". Desativados na mão;
o painel ainda não tem botão para isso.

## 25/08/2026 — produção, e a armadilha de RLS no navegador

**A academia mora em `646c99dd` ("Estação Funcional", Várzea Grande/MT), não em
`094db4de` ("[TESTE] Bancada Academia").** Toda a operação foi migrada em 25/08:
408 credenciais, 401 mensalidades, CRM, planos, config, taxas, avisos, agente e
as conexões do robô. A bancada continua existindo com membros, carteira e cursos
próprios — está vazia de academia **de propósito**.

O agente da catraca **não precisou reparear** na migração: ele só conhece
`agenteId` e segredo, e o retrato sai do `partner_id` da linha dele em
`academia_agentes`.

**Armadilha que custou uma ida à academia:** o seletor de perfis consultava
`partner_acesso_config` direto do navegador para decidir se mostrava "Academia".
Isso passa por RLS, e **política que devolve vazio não dá erro** — o item some da
lista sem log nem mensagem. A flag agora vem de `minhas_unidades_parceiro`
(`tem_academia`), que é `SECURITY DEFINER`. Regra geral: decisão de UI que
depende de tabela com RLS vai por RPC `SECURITY DEFINER`, nunca por consulta
direta do cliente.

Duas colunas que colidem com nome de variável em plpgsql e derrubam bloco
inteiro por ambiguidade: `academia_mensalidades.origem` e `partner_id`. Prefixar
com `v_`.

## 25/08 noite — a pessoa existe na nuvem e não existe no leitor

Sintoma: "cadastro novo não aparece na catraca", com mensalidade em dia e
retrato correto. Causa: o cadastro de balcão (`cadastrarPessoaAcademia`, criado
pelo Lovable) cria a credencial **só na nuvem**, com identificador **sorteado**
entre 100000 e 999999, conferido apenas contra credenciais `tipo='pin'` — nem
contra as 408 faciais, nem contra o equipamento.

O leitor não conhece esse id, então **nunca reporta ele**, e a catraca não chega
a ser acionada. Prova: credencial 537364 (Jullya), `importado_em` nulo, zero
fotos na fila, no retrato até 26/09.

Sinal diagnóstico confiável: `academia_credenciais.importado_em IS NULL`
significa "nunca foi vista no equipamento".

Corrigido: identificador passa a sair da faixa 700001+ por max+1 conferindo
contra TODAS as credenciais; e o agente (1.13.00) cria no leitor, a cada
sincronização, quem tem `importado_em` nulo — via
`academia_agente_credenciais_pendentes`.

**Armadilha do Supabase:** função RPC nova só fica visível para o PostgREST
depois de `NOTIFY pgrst, 'reload schema'`. Sem isso o agente chama e leva erro,
sem nada aparecer no banco.

## 31/08/2026 — a conciliação é o gargalo, e ela não acontece sozinha

Medido na Estação: **413 das 414 credenciais ativas não têm `student_id`**. Sem
esse vínculo a pessoa existe para a catraca e **não existe para o aplicativo** —
`academia_meu_qr`, `academia_minhas_academias` e `academia_reservar_aula` todas
partem do aluno. Não é faxina de cadastro: é o que trava QR, reserva e app.

Dessas 413, **só ~26 têm algum candidato** (20 de confiança alta por telefone
idêntico + nome, 3 média, 3 baixa). As outras **~387 não têm com quem casar
porque a pessoa não tem conta na FitMind**. Qualquer tela que mostre só os pares
faz a conciliação parecer quase pronta quando ela mal começou.

**Não existe gatilho que ligue a credencial quando a pessoa se cadastra.** Conferi
todos os triggers de `students` e `profiles`: nenhum toca `academia_credenciais`.
Logo a conciliação é **rotina recorrente**, não mutirão único — depois de cada
leva de cadastros alguém tem que voltar e ligar. Se um dia isso incomodar, o
gatilho seguro é só a faixa 'alta' (telefone único dos dois lados **e** nome
conferindo); telefone sozinho casa família inteira.

A régua de conciliação já existia pronta no banco desde antes
(`academia_credenciais_sugerir_vinculo` + `academia_credencial_vincular`, que
ainda religa mensalidade paga como aluno para a credencial) — estava órfã, sem
tela. Mesma história de `academia_constancia`, `academia_faltas` e
`academia_padrao_do_aluno`. **Antes de escrever régua nova, procurar a função no
banco: neste projeto ela costuma já existir e só faltar quem a chame.**

Constância precisa de **duas semanas completas por pessoa**. Com 5 dias de
catraca, as 410 pessoas da Estação saem todas como 'novo' — está certo, e a tela
tem que dizer isso em voz alta ou parece defeito.

## 31/08/2026 — Reino Muay Thai, e a armadilha do white label

**A unidade a implantar é `af6dd958-950e-4c56-a030-63878ce04028` ("Reino Muay
Thai", Rua Arenapolis, CPA II).** Existe uma segunda, `570afb0e` ("Reino Muay
Thai JR Fitness", Rua São Mateus), mesmo dono e mesmo CNPJ — **as duas ganharam
`partner_acesso_config` por engano**; a JR Fitness continua vazia. Não confundir.

Importadas 59 pessoas do sistema antigo do Jean como `tipo='qrcode'`,
referências 700001–700059 (ele não tem catraca). `academia_importar_contratos`
**não serve aqui**: ela casa por nome contra credencial que já existe, e no Jean
não existia nenhuma. Entrou coluna nova `academia_credenciais.cpf` — a lista
dele tem CPF e não havia onde guardar.

**A lista de clientes do sistema dele NÃO tem data de validade nem plano por
pessoa.** A coluna é "Criado em", que é criação do cadastro. Sem isso não dá
para lançar mensalidade — mesmo buraco de 19/08 na Estação. O relatório a pedir
é o de contratos, com **plano + início + vencimento por aluno**.

**White label:** o tema `reino-muay-thai` estava com `background:#ff0000` e
`primary:#ff5252` — 1,25:1, botão invisível. A causa não é falta de conferência:
`auditarContraste` em `src/lib/palette.ts` já rodava na tela e reprovava **cinco
pares**; ela só avisava, e o save passava. Agora `saveBrandTheme` recusa quando
texto reprova, com escape `ignorar_contraste`.

E `.painel-academia` tinha paleta **fixa**, então white label nenhum chegava no
painel da academia. Agora deriva de `--background/--card/--muted/--border/
--foreground/--primary`. Duas regras que valem manter: **estado não segue a
marca** (verde=em dia, vermelho=bloqueado em qualquer unidade, com variante
`.light` porque o âmbar some no claro), e o texto do botão sai de
`--aca-acao-ink` (= `--primary-foreground`) — fixo em branco, a primária amarela
da Mutação Fit escreveria branco sobre amarelo.

### 31/08 noite — o Reino importado, e a lição do WhatsApp

**Lista colada em WhatsApp vem truncada, e a página final CHEIA não prova nada.**
Aconteceu três vezes seguidas com o mesmo dado: clientes vieram 59, depois 65,
e o arquivo completo tinha **113**; contratos vieram 102 e eram **108** — a
página que faltava era a mais RECENTE, com 6 contratos ativos. Toda vez a última
página tinha 6 de 6 linhas. **Peça o arquivo, não a colagem**, e confira contando
páginas.

Estado final do Reino (`af6dd958`): 113 credenciais `tipo=qrcode` (83 ativas,
103 com CPF), 4 planos, 84 mensalidades — uma por pessoa, a do **último
contrato**. `acesso_avaliar_academia` dá 22 liberados e 62 bloqueados.

**A checagem que provou o conjunto:** as 29 pessoas sem mensalidade nenhuma são
**exatamente** as 29 inativas sem contrato. Nenhum "Ativo" ficou sem plano e
nenhum contrato ficou sem cadastro. Quando os dois lados fecham assim, a
importação está completa — foi isso que faltava nas duas tentativas anteriores.

`valor = 0` em todas, de propósito: o dinheiro entrou no sistema antigo, e
lançar R$ 220 inventaria receita no fluxo de caixa da FitMind. Mesmo critério do
`academia_importar_contratos` (`origem=externa`, `forma_pagamento=outro`);
só o `importado_de` muda, aqui é `sistema-antigo`.

`academia_importar_contratos` **não serve para academia sem catraca**: ela casa
por nome contra credencial que já existe, e no Jean não existia nenhuma. O
caminho foi criar a credencial a partir da própria lista de clientes.

**Nenhum dos 113 tem QR ainda** — zero `student_id`. Sem conciliação a academia
abre com a porta na mão.

## 01/09/2026 — medida a conciliação do Reino: 77 das 83 não têm conta

Números do Reino (`af6dd958`), medidos: 113 credenciais, 83 ativas, **zero com
`student_id`**, 103 com CPF, e **todas as 113 com telefone**. Nenhuma vista no
equipamento — o Jean não tem catraca, então `importado_em` nulo aqui é normal, e
não o sinal de defeito que é na Estação.

A régua `academia_credenciais_sugerir_vinculo` devolve **7 pares para 6
credenciais**: 2 'alta', 3 'media', 2 'baixa' (as duas do mesmo Jean). Ou seja
**77 das 83 ativas não têm candidato nenhum** — mesma proporção da Estação, e
pelo mesmo motivo: a pessoa não tem conta na FitMind. A tela
(`ConciliarCredenciais.tsx`) já existe e já trata `sem_candidato` como número de
primeira classe, então o que falta **não é tela nem régua: é conta**. Conciliar
não abre a porta do Reino; só cadastro abre.

**E ligar essas pessoas é trabalho da academia, não do sistema.** O Erick
concilia na mão conforme cada uma se cadastra, igual ao que já se faz na Estação
Funcional. Então o número alto de "sem candidato" **não é pendência de
desenvolvimento** e não deve voltar como bloqueio a cada sessão: é a fila normal
de uma operação que começou fora do app. O que cabe ao sistema é a régua ser
confiável quando a pessoa finalmente aparecer — por isso o CPF entrou como
desempate.

**O CPF do Reino não salva a conciliação, e vale saber por quê.** Casa apenas
**1** das 83 — não porque falte CPF na credencial (76 das ativas têm), mas
porque `profiles.cpf` está preenchido em só **53 de 479** perfis (11%). Telefone
está em 452 de 479 (94%). Então, para casar, telefone continua sendo a chave
prática e CPF é chave de **desempate**, não de varredura. Quem for propor
"casar por CPF" precisa saber disso antes de investir.

Onde o CPF vale muito: **desempatar**. A credencial "Jean Reis" tem dois alunos
no mesmo telefone e por isso cai em 'baixa' ("confirme quem é"). A credencial
tem CPF `03706027143`, e exatamente uma das duas contas tem esse CPF — a outra
não tem CPF nenhum. O CPF resolve sozinho o que a régua manda o humano resolver.

**Telefone de dígito repetido é falso positivo.** "Davi Martins Pego de
Freitas" casa com "João do Açaí" em `(99) 99999-9999` e sai como **'media'** —
e `academia_credencial_vincular` religa mensalidade paga para a credencial
ligada, então par errado aqui mexe em dinheiro. Só que o problema é pequeno e
contido: em toda a base há **1 perfil e 2 credenciais** com dígito repetido, e
na Estação a única (`consumidor`, `00000000000`) não forma par com ninguém.
Vale blindar como prevenção, não como incêndio.

**A Estação não tem nenhum CPF** (0 de 416), o que torna qualquer regra de CPF
inócua lá por construção. Distribuição atual dela: 21 'alta', 3 'media', 5
'baixa', **nenhum par apoiado em telefone-lixo**. Isso é o que permite mexer na
régua compartilhada sem risco para a Estação — mas confira de novo antes de
mexer, porque no dia em que a Estação ganhar CPF a conta muda.

### 01/09 — CPF vira desempate na régua, e telefone-lixo sai de evidência

Aplicado em `academia_credenciais_sugerir_vinculo`
(`supabase/migrations/20260901230000_cpf_desempata_conciliacao.sql`,
`md5(prosrc)` = `d3b827ea788e7dcfe69e2f64afd65e52`, conferido e batendo de
primeira). Três mudanças, **sem alterar a assinatura nem as colunas de saída** —
`ConciliarCredenciais.tsx` e `academia-conciliacao.functions.ts` seguem valendo
sem tocar em nada.

1. **CPF idêntico e único dos dois lados vale 'alta'**, mesmo quando o telefone é
   ambíguo. É o que resolve o Jean: a régua mandava o humano escolher entre duas
   contas no mesmo número, e o documento já estava no banco decidindo sozinho.
2. **CPF divergente derruba para 'baixa'.** Quando os dois documentos existem e
   são diferentes, não é a mesma pessoa — por mais que telefone e nome combinem.
3. **Telefone de dígito repetido vira NULL** nos dois lados, então não forma par.

Também entrou o CPF no universo de candidatos (antes era só "aluno da unidade"
ou "telefone que a academia já tem"). Continua estreito de propósito: casamento
exato de documento, não varredura da plataforma.

Reino antes: 7 pares / 6 credenciais, 2 'alta'. Depois: 6 pares / 5 credenciais,
3 'alta', e o par Davi ↔ João do Açaí sumiu. A segunda conta do Jean (a sem CPF)
continua aparecendo em 'baixa' — está certo: é candidata de verdade, e cabe ao
humano recusar.

**Estação medida antes e depois: 21 'alta', 3 'media', 5 'baixa' — idêntica.**
Era o resultado esperado (0 CPF em 416 credenciais torna as regras de CPF
inócuas lá), mas foi conferido, não presumido.

### 01/09 noite — a recepção sem catraca, que era o que faltava para o Reino abrir

O Reino não tem catraca e não vai ter tão cedo: a leitura de QR sai do **celular
de quem estiver na recepção**. Um leitor iDFace fica para o futuro. Isso muda o
que é pendência: fila de fotos, rota `/identificar` e a ponte iDFace → decisão →
catraca **não valem nada aqui**.

O que valia era um buraco que ninguém tinha visto. Só **duas** coisas escreviam
`academia_frequencias`: `academia_agente_enviar` (a catraca, que o Reino não tem)
e `academia_qr_validar` (que exige conta no app mais conciliação — hoje ~6 das 83
ativas). Ou seja, a recepção não conseguia fazer as duas coisas que mais importam
onde a porta é humana: **saber se a pessoa está em dia** e **registrar que ela
entrou**. E a constraint da tabela já previa `origem = 'manual'` desde sempre,
com nada escrevendo esse valor — a peça estava desenhada e nunca construída.

Entraram `academia_recepcao_buscar` (nome ou CPF, mínimo três letras, devolve a
situação avaliada e se a pessoa já entrou hoje) e `academia_recepcao_entrada`
(grava a frequência com origem `manual`), mais a busca na tela `RecepcaoQR`.

**Quem está devendo entra, e isso é decisão, não descuido.** Sem catraca a porta
é física: a recepção vai deixar passar de qualquer jeito, e um sistema que finge
ter barrado produz relatório de frequência falso. No Reino de hoje isso seria 62
das 83 pessoas, ou seja o caso comum e não a exceção. Então a entrada é gravada,
a observação da frequência diz que foi liberação de quem estava bloqueado, e a
ocorrência vai para `academia_acessos_negados` com o nome de quem liberou. A tela
pede confirmação antes, dizendo a situação em português.

A janela de 5 minutos é a mesma do QR, pelo mesmo motivo: reconferir a mesma
pessoa é a recepção checando, não alguém treinando duas vezes.

**Provado em transação com ROLLBACK, contra os dados reais do Reino:** três
chamadas (em dia, a mesma de novo, e uma bloqueada há 135 dias) produziram 2
frequências e 1 ocorrência — a repetida devolveu `repetido: true` e não contou
treino em dobro. O `ROLLBACK` devolveu o Reino a 0 e 0. `md5(prosrc)` das duas
funções bate com o corpo da migration.

`validacao_frequencia` do Reino era `'ambos'` (catraca e QR) numa academia sem
catraca; virou `'qrcode'`. Vale saber que **essa chave não é lida por nenhuma
função de decisão** — só pela tela de configuração. É rótulo, não trava; quem for
mexer nela não está mudando comportamento nenhum.

Não exercitei a tela no navegador — o painel exige login. O que foi exercitado de
verdade foram as duas funções do banco, contra os dados reais.

### 01/09 — o Reino trabalha por reserva, e a agenda some onde não há grade

Corrigido: o Reino estava em `regime_turma = 'livre'` e **trabalha por reserva**.
Isso não era só rótulo — `academia_minhas_academias` só oferece o botão de
reservar quando o regime é `reserva`, então com `livre` o aluno nunca veria a
reserva no aplicativo. Agora é `reserva`, com 7 turmas de Muay Thai: 06, 07, 08,
17, 18, 19 e 20 horas, de uma hora cada. **Dias assumidos: segunda a sexta**, pelo
mesmo padrão da Estação — o Erick não disse os dias, e muda na aba Frequência.

Na recepção, a agenda de aulas agora só aparece se a academia tiver grade
(`academia_temGrade` conta as turmas ativas). Sem isso o bloco repetia "cadastre a
grade" para sempre e ocupava meia tela de celular numa academia de treino livre.
A contagem é da grade inteira e não das aulas de hoje, senão num sábado a
academia perderia a navegação para segunda.

### 01/09 — CRM e disparos do Reino: o funil cabe nos avisos, não nas colunas

O funil pedido tem 9 etapas: vencimento próximo (3 dias), dia do vencimento, 2
dias depois do último dia de entrada, 7, 30, 60 e 90 dias, e a lista fria de quem
não voltou. **Descoberta que muda o desenho:** `academia_crm_sincronizar` casa
`gatilho = motivo` de `acesso_avaliar_academia`, e os motivos são só cinco. Quem
venceu há 2 dias e quem venceu há 200 têm o **mesmo motivo**. Ou seja, as etapas
de 7, 30, 60, 90 e fria **não existem como gatilho** e não dá para configurá-las
— só construindo faixas por `dias_restantes`, o que ainda não foi feito.

O que salva o funil é que a régua fina já mora do outro lado.
`academia_avisos_modelos` tem `referencia` (vencimento ou bloqueio) e `quando`
(dias, negativo = depois), `marco` é texto livre — não tem CHECK — e
`academia_avisos_preparar` lê os modelos genericamente. Então a cadência inteira é
**configuração pura**, inclusive um marco que não existia.

Criados para o Reino (`af6dd958`), que estava com **zero** modelos:

| marco | referência | quando | o que é |
|---|---|---|---|
| `d3` | vencimento | +3 | faltam 3 dias |
| `d0` | vencimento | 0 | vence hoje |
| `pos_bloqueio_2` | bloqueio | −2 | dois dias sem acesso |
| `retorno_7` | bloqueio | −7 | chamando de volta |
| `retorno_30` | bloqueio | −30 | remarketing |
| `retorno_60` | bloqueio | −60 | remarketing — **marco novo**, não existia |
| `retorno_90` | bloqueio | −90 | última chamada |

E o quadro `Renovação — Reino Muay Thai`, que também não existia, com as 9 colunas
pedidas mais `Renovou` (tipo `ganho`) — esta eu acrescentei, porque funil sem
coluna de vitória não fecha.

**Só três colunas têm régua automática**, que são os gatilhos que existem:
`vencimento_proximo` → Vencimento próximo, `em_carencia` → Último dia de entrada,
`vencido_bloqueado` → 2 dias sem acesso. "Vence hoje" não tem gatilho próprio (d0
cai dentro de vencimento_proximo), e das etapas de retorno em diante **quem move o
cartão é a recepção**. Isso é coerente com o desenho original: a automação larga o
cartão assim que alguém o move. **As mensagens de 7, 30, 60 e 90 saem sozinhas
pelos avisos** — a coluna é onde a equipe trabalha, não o que dispara.

Provado em transação com ROLLBACK: a sincronização criaria **62 cartões** em "2
dias sem acesso" — exatamente os 62 bloqueados — e zero nas outras duas, porque
hoje ninguém está a vencer nem em carência. O quadro segue vazio de propósito;
quem popula é o botão de sincronizar no painel.

**Ainda desligado:** `avisos_automaticos` e `avisos_envio_automatico` do Reino
seguem `false`, e é o certo até o chip do WhatsApp estar configurado. Ligar antes
enfileiraria disparo sem por onde sair. É o último interruptor, depois do número.

### 02/09 — o funil anda sozinho, e quem paga sai dele

Dois defeitos do mesmo desenho, e o segundo só aparece depois de corrigir o
primeiro.

**Todo mundo bloqueado caía numa coluna só.** A sincronização casava
`gatilho = motivo`, e os motivos são cinco: quem venceu há 2 dias e quem venceu há
200 eram indistinguíveis. Agora `academia_crm_regras` tem `dias_min`/`dias_max`,
contados do **último dia de entrada** (vencimento + carência), e a mesma regra
`vencido_bloqueado` se divide em quantas faixas a academia quiser. **As faixas são
dado, não código** — mudar a cadência é `UPDATE`, não migration.

**Quem pagava só voltava se ninguém tivesse mexido no cartão.** O passo que
arquiva exigia a coluna *exata* da regra. Cartão movido para "60 dias" e pessoa
pagando: ficava preso para sempre. Medido antes de corrigir — das duas pessoas que
pagaram no teste, só voltou a que ninguém tinha movido. E isso seria fatal agora:
com o funil andando, **todo** cartão sai da coluna de origem, então nenhum
pagamento resolveria nada. Agora o arquivamento vale para qualquer coluna
governada pela automação; coluna fora dela continua sendo da equipe.

Faixas do Reino (`vencido_bloqueado`): 2–7, 7–30, 30–60, 60–90, 90–120 e 120+.
**O 120 é inferência minha** — o Erick pediu "90 dias, depois lista fria", e eu
mantive a cadência de 30 dias da faixa anterior. É uma linha de `UPDATE` mudar.

Medido nos 62 bloqueados do Reino: 6 em "Chamando de volta", 6 em "Remarketing",
2 em "60 dias", 1 em "90 dias" e **47 na lista fria** — o que faz sentido para uma
academia que importou lista antiga de clientes. Antes: 62 numa coluna só.

Provado em transação com ROLLBACK: pessoa com cartão em coluna da automação paga →
sai do funil; pessoa cujo cartão a equipe levou para "Renovou" paga → fica, porque
o cartão é da equipe. `md5(prosrc)` das duas funções bate com o corpo da migration.

A Estação **não muda**: as quatro regras dela seguem sem faixa, e regra sem faixa
se comporta exatamente como antes.

### 02/09 — feliz aniversário automático, e o cron já estava agendado

**A memória estava desatualizada num ponto que muda decisão:** o `pg_cron` **já
está agendado** para a academia, e há tempo. São três jobs ativos —
`academia-crm-sincronizar` às 10h e 22h, `academia-avisos-preparar` às 12h e
`academia-avisos-automaticos` de hora em hora. A anotação de 12/08 dizia "o
`pg_cron` não foi agendado ainda, de propósito"; não vale mais. O funil e os
avisos já andam sozinhos — o que faltava era o funil **ter para onde andar**.

O aniversário entrou como um **eixo novo**. Os avisos existentes contam dias a
partir do vencimento ou do bloqueio; aniversário não tem relação com mensalidade.
Virou uma terceira `referencia` em `academia_avisos_modelos` e uma segunda fonte
dentro de `academia_avisos_pendentes` — todo o resto do encanamento (montar
campanha, deduplicar telefone, marcar enviado) é genérico e não mudou.

Duas decisões que valem manter:

- **Quem recebe é toda credencial ativa, pagando ou não.** Cobrança tem a regra de
  `dias_sumido` para não mandar "seu plano venceu" a quem já foi embora, mas
  parabéns não é cobrança — é justamente para quem sumiu que ele tem mais chance
  de trazer de volta.
- **`posicao = 0`, então parabéns ganha de cobrança no mesmo dia.** `pendentes` já
  garante um aviso por pessoa por dia e desempata pela menor posição. Mandar "sua
  mensalidade vence" no aniversário é pior do que atrasar a cobrança em um dia.

`valido_ate` do aniversário é a data do aniversário **deste ano**, o que faz a
deduplicação existente valer por ano sem código novo. E 29/02 tem tratamento
próprio em `academia_aniversario_no_ano`: em ano comum cai em 28/02, senão a
pessoa simplesmente nunca receberia.

**Armadilha que custou uma tentativa:** `academia_avisos_modelos` tinha **duas**
constraints de `referencia`, com nomes diferentes — a original
`academia_aviso_referencia_check` e uma no padrão do Postgres. Derrubar só uma
deixa a outra barrando o valor novo. A migration derruba as duas pelo nome.

**O dado é o gargalo, não o código.** Data de nascimento existe em 8 das 417
credenciais ativas da Estação e em **0 das 83** do Reino — quase todo mundo veio
de importação, e a importação não trouxe nascimento. `profiles.birthdate` está
vazio para essa gente. Telefone, ao contrário, tem em 416 e 83. Ou seja: o canal
funciona e a mensagem sai sozinha, mas hoje ela alcança **8 pessoas**. A cobertura
cresce conforme a recepção editar os cadastros.

### 03/09 — a ficha de cadastro, e de onde cada pessoa veio

A aba de alunos só abria modal para quem tem conta na FitMind, e **essa é a
minoria**: a maioria destas academias veio de importação e só existe na
credencial do leitor. Para elas o nome era texto morto, e o dado que a recepção
precisa consertar — telefone errado, nascimento que a importação não trouxe — não
aparecia em tela nenhuma.

Agora o nome abre para todos, e o que abre é a **ficha de cadastro**: nome,
telefone, nascimento, CPF, identificador no leitor, data do cadastro e origem.
Editar é um botão; salvar pede confirmação, porque telefone é por onde o aviso
sai e trocar sem querer manda a cobrança de uma pessoa para o número de outra. A
ficha completa do coach continua alcançável de dentro dela, para quem tem conta.

**A origem não existia como dado.** `academia_credenciais.importado_em` **não
serve** — ela quer dizer "já foi vista no equipamento", e academia sem catraca
tem isso nulo para sempre. A única marca morava em
`academia_mensalidades.importado_de`, que é da mensalidade e não da pessoa: quem
foi importado sem contrato não tem mensalidade nenhuma (29 das 113 no Reino).

Entrou `importado_de` na credencial, no mesmo vocabulário da mensalidade. O
backfill de quem não tem mensalidade **é inferência, e vale saber disso**:
importação acontece em lote, e o lote aparece no `created_at` com clareza
incomum — a Estação inteira nasceu em 15/08 00:35 (404 no mesmo minuto) e o Reino
em três lotes de 01/09 (59 + 6 + 48 = 113). Cadastro de balcão é um por vez, em
minutos espalhados. Resultado: **Reino 113 de 113 `sistema-antigo`; Estação 408
`nextfit` e 9 de balcão** — números que batem com o que a memória já registrava
das duas migrações.

Duas coisas que os dados mostraram no caminho:

- **As 9 pessoas nativas da Estação têm nascimento; as importadas não.** O
  formulário de balcão sempre pediu a data. Ou seja, o buraco do aniversário é
  100% da importação, e fecha conforme a recepção editar as fichas.
- **3 telefones são divididos por 6 pessoas na Estação.** Isso já existia, e a
  trava de duplicidade da edição só impede *novos* conflitos. Custou um defeito:
  o `maybeSingle()` da checagem estoura quando acha mais de uma linha, então
  entrou `limit(1)` antes dele — senão a recepção levaria erro técnico em vez de
  "este telefone já é de fulano".

Editar a ficha **não toca no perfil da FitMind** de quem tem conta:
`nome_no_equipamento` é como a academia chama a pessoa, e o perfil é dela.

Nota de manutenção: `src/integrations/supabase/types.ts` é gerado, e foi editado à
mão para conhecer a coluna nova (Row, Insert e Update). Quando a Lovable
regenerar, a coluna volta sozinha — se sumir antes disso, é regeneração feita
antes desta migration rodar.

### 03/09 — os interruptores do Reino ligados antes do chip

`avisos_automaticos` e `avisos_envio_automatico` do Reino foram para `true`, com o
WhatsApp dele ainda **desconectado e sem número**. Foi de propósito: o Erick pediu
que nada dependa de alguém lembrar, então no minuto em que o chip conectar tudo
começa sozinho, sem mais nenhum passo no painel.

O custo disso é conhecido e pequeno: até o chip conectar, `academia_avisos_preparar`
monta campanha em rascunho que não sai — e a própria função limpa o rascunho de
outro dia na rodada seguinte, então nada acumula. Ninguém é marcado como tendo
recebido, porque `academia_avisos.enviado_em` só é preenchido no envio: a fila de
quem deve receber fica intacta esperando o número.

Estado das conexões em 03/09: Estação `conectado`, número `65993251805`, limite 50
por dia. Reino com conexão criada ("WhatsApp 1"), `desconectado` e sem número — é
o que o Erick vai configurar na academia.

### 08/09 — o Reino ganhou fluxo de atendimento

O Reino não tinha fluxo nenhum: mesmo com o chip conectado, quem escrevesse para a
academia não receberia resposta. Criado espelhando o da Estação, mesma estrutura de
8 passos e mesmo gatilho `primeira_mensagem`:

`saudacao` (2 opções) → `horarios` (7 opções) → `marcar` (ação `criar_cartao_crm`)
→ `marcado` → `fecho` → `aviso_horario` (ação `fora_do_horario`) → `fim`.
O caminho dos planos entra em `planos` e cai no mesmo `fecho`.

O que **não** foi copiado, porque é da unidade:

- **Horários:** os 7 do Reino (06, 07, 08, 17, 18, 19 e 20h, de uma hora cada),
  contra os 6 da Estação. Por isso 9 opções aqui e 8 lá.
- **Planos, tirados de `academia_planos` e não inventados:** Básico R$ 220,
  Trimestral R$ 610, Quadrimestral R$ 650, Anual R$ 1.600.
- **Janela de funcionamento** do `fora_do_horario`: 05:30 às 21:30, seg a sex, em
  `America/Cuiaba` — a Estação usa 04:30 às 22:00 porque a primeira aula dela é
  às 05h.
- **Texto do agendamento** diz que luva e bandagem a academia empresta na primeira
  aula, coisa que não existe em treino funcional.

Conferido: os dois fluxos com 8 passos, ativos, começando em `saudacao`, e **zero
becos sem saída** (passo que não é `encerrar`, sem próximo e sem opção).

**Corrigido em 08/09, e o conserto tinha três partes, não uma.** O plano chamava-se
`Plano Trimistral`, com erro de digitação. O nome do plano mora em **dois lugares**:
`academia_planos.nome` (o catálogo) e `academia_mensalidades.plano`, que é **texto
copiado na venda**, não chave estrangeira. Renomear só o catálogo deixaria 8
mensalidades ativas dizendo "Trimistral" — divergência em relatório e, pior,
`academia_importar_contratos` casa por **nome**, então uma importação futura não
acharia o plano.

Então foram: o catálogo, as 8 mensalidades (é correção de digitação, não
renomeação de plano vendido — a academia nunca vendeu um "Trimistral"), e o nome
antigo entrou em `apelidos`, para quem digitar a grafia velha continuar casando em
vez de criar plano duplicado. Conferido depois: zero ocorrências como nome em
qualquer academia, uma só em `apelidos`, de propósito.

**A regra que fica:** nome de plano não é chave. Antes de renomear qualquer plano,
procure o texto em `academia_mensalidades.plano` também.

## 09/09/2026 — produto da própria academia passa a liberar mensalidade

Sintoma relatado: em "produtos que liberam", a busca não acha os produtos que a
academia criou. A causa tinha **três camadas**, e consertar só a primeira seria
armadilha — o vínculo ficaria salvo e a compra nunca geraria mensalidade, em
silêncio.

1. **A busca** olhava `products`, o catálogo da plataforma. O que a academia cria
   vive em `partner_products`, outra tabela. O Reino tem 4 produtos lá, a Estação 6.
2. **A chave estrangeira** de `academia_produtos_mensalidade.product_id` aponta
   para `products`. Mesmo achando, salvar quebraria.
3. **O gerador** `academia_mensalidade_gerar` é dirigido por **transação** — lê
   `transactions.product_id`. Produto de parceiro é vendido por
   `partner_product_orders`, esteira separada que nem tem essa coluna.

Por isso `academia_produtos_mensalidade` estava **vazia nas duas academias**: nunca
funcionou para produto de parceiro, e não dava erro nenhum.

**O que entrou:** `partner_product_id` no vínculo, com `product_id` opcional e um
`CHECK` exigindo exatamente uma origem; `partner_order_id` na mensalidade, porque
`transaction_id` tem chave para `transactions` e pedido de parceiro não passa por
lá — sem chave própria não havia como impedir a mesma compra de gerar duas vezes;
e `academia_mensalidade_gerar_pedido`, espelhando a régua da versão de transação
(política de renovação, busca da credencial, limite semanal do plano).

**Gatilho próprio, não emenda no `grant_partner_product_perks`.** Aquela função já
faz carteirinha, tickets e pontos; misturar academia ali faria uma falha de
academia derrubar tudo. O gatilho novo engole a exceção e anota em
`metadata.academia_erro` — **pagamento nunca cai por causa disto**.

**A busca do parceiro é opt-in** (`incluirDoParceiro`). Ela é compartilhada com a
tela de eventos, e `academia_produtos_evento.product_id` continua com chave para
`products`: oferecer produto de parceiro lá deixaria escolher algo que não salva.

Provado em transação com ROLLBACK: compra paga gera mensalidade de 30 dias, valor
199, forma `pix`, **ligada na credencial** (o que faz destravar na porta, e não só
na conta); pedido tocado duas vezes gera **uma** mensalidade; produto sem vínculo
gera **zero**. `md5(prosrc)` das duas funções batendo com a migration.

### O que ainda falta para funcionar de verdade no Reino

**Nenhuma das 83 credenciais do Reino tem `student_id`.** A compra gera a
mensalidade ligada ao aluno, mas quem avalia a porta é a credencial. Enquanto a
conciliação não acontecer, comprar não destrava ninguém — é a mesma dependência de
sempre, e o motivo de a conciliação ser rotina e não mutirão.

**Preços da loja e planos da academia não batem:** Mensalidade R$ 199 contra Básico
R$ 220, Trimestral R$ 547 contra R$ 610, Anual R$ 1.650 contra R$ 1.600. E dois
produtos estão com status `pending`, não aprovados.

**`types.ts` foi editado à mão** para conhecer as colunas novas. Ele é gerado do
banco; a próxima geração pela Lovable substitui, e tudo bem — mas se aparecer erro
de "coluna não existe no tipo" depois de mexer no banco, é isto.

## 12/09/2026 — cortesia aparece no relatório

**Cortesia é mensalidade lançada por aqui com valor zero** — o plano "gratuito" ou a
renovação marcada como cortesia (`RenovarAluno`). Não tem bandeira no banco:
`academia_renovar` não recebe `cortesia`, grava `forma_pagamento = 'outro'` e não
cria linha em `academia_mensalidade_pagamentos`. O critério é `valor = 0` com
`importado_de IS NULL` — importação do Next Fit também tem valor zero e **não** é
cortesia.

Antes, o relatório contava a cortesia como **venda** ("82 vendas no balcão"),
ela sumia da tabela por forma de pagamento (que lê a tabela de pagamentos) e as
listas mostravam "R$ 0,00 · outro". Agora (`20260912160000`): `financeiro.cortesias`
separa "N vendas · M cortesias"; `por_forma` ganha a linha `cortesia` com `qtd`;
`academia_relatorio_pessoas_extra` com `forma` + filtro `cortesia` lista quem
ganhou, e recebido/renovações/plano escrevem "cortesia".

**`cortesia` não entra em `FORMAS_PAGAMENTO`.** Aquela lista alimenta o seletor de
pagamento da venda e a configuração de taxas; o rótulo mora só no relatório. E
cuidado com o nome: `cortesia` também é um dos `TIPOS_DAYUSE` (`academia_dayuse.tipo`),
que é outra coisa — acesso avulso, não mensalidade.

Na data havia 4 cortesias, todas da Estação e de agosto (2 no "gratuito" e 2
lançamentos avulsos de valor zero, um deles marcado "testando"); nenhuma em setembro,
então o mês corrente não mostra a linha.

**Como foi conferido, e vale repetir:** antes de aplicar, as funções novas foram
criadas em `pg_temp` na mesma chamada do MCP e comparadas linha a linha com as de
`public` (`regexp_split_to_table` + `EXCEPT ALL` nos dois sentidos) — o diff mostrou
só o planejado. Depois de aplicar, cada categoria das listas foi comparada por md5
com uma fotografia tirada antes: as que não tratam de cortesia saíram idênticas.

## 14/09/2026 — alunas da Estação passam para a Jessica, e o grupo vale para o agente inteiro

A Jessica (`afcad56d-…`, dono Fernando) é a segunda operação no mesmo endereço da
Estação: mesmo grupo, mesmo leitor. Em 14/09 **10 alunas** foram transferidas com
histórico por `academia_transferir_credenciais` (migration `20260915170000`, com
a lista e os ids no fim).

**A migration de 27/08 afirmava uma coisa que não era verdade.** Disse que
`academia_agente_enviar` achava a credencial no grupo — e registrou um md5 para
isso. Em 14/09 a função em produção tinha **aquele mesmo md5** e procurava só na
academia do equipamento: o md5 anotado era da versão antiga, e a versão com grupo
nunca foi aplicada nem versionada. Só o retrato olhava o grupo. Transferir sem
consertar teria gravado cada entrada da aluna como **barrada** na Estação,
recriado a aluna na Estação na leitura seguinte do leitor (duplicata) e deixado
aluna nova da Jessica fora do leitor. **Desconfie de md5 anotado em comentário:
confira o corpo.**

Regra que ficou, igual à do retrato: **o equipamento é do grupo; a pessoa é de
uma academia só**, e tudo que ela gera (frequência, barrada) vai para a academia
dela. Rosto desconhecido fica com a dona do equipamento. Carência e fuso saem da
dona do equipamento (Estação) — nas duas eram iguais.

O cadastro de pessoa (`academia-teste.functions.ts`) passou a gerar a referência
**olhando o grupo**: antes a primeira aluna nova de cada academia receberia 700001,
e duas pessoas com o mesmo id no leitor é uma entrando com a liberação da outra.

**Como foi conferido:** backup das 9 definições antigas em
`public._backup_agente_20260915` antes de aplicar; diff linha a linha contra o
backup (só o planejado); md5 das 11 funções contra a migration; retrato replicado
em SQL antes e depois — 416 pessoas e md5 idênticos. Totais das duas academias
fecharam aluna por aluna.

**Em aberto ao fim de 14/09** — as duas alunas pendentes, o plano vencido de 9
delas e os avisos desligados foram resolvidos em 15/09, na seção abaixo.

## 15/09/2026 — as 12 na Jessica, com plano e aviso

O Erick confirmou as duas que faltavam e passou valor e dia de vencimento de cada
uma. Ana Karoliny (ref 40) e Karoline camargo costa (ref 81) foram pela mesma
`academia_transferir_credenciais`: 2 credenciais, 2 mensalidades, 7 frequências,
3 barradas, 1 aviso e 2 cartões arquivados. São **12 alunas** na Jessica.

**Não existe campo de "dia de vencimento".** A régua de acesso só conhece
`valido_ate`, por mensalidade — o dia fixo do mês só existe enquanto alguém lançar
a próxima mensalidade naquele dia. Para o dia não se perder, ele ficou escrito na
`observacao` de cada lançamento.

Lançadas com origem `externa`, forma `outro` e plano "Treino Personalizado -
Mensal", R$ 795,00 no total:

| Ref | Aluna | Valor | Vence dia | Válido até |
|---|---|---|---|---|
| 257 | Aline Costa Monteiro | 60 | 11 | 11/10/2026 |
| 13 | Leidiane C C Da Silva | 80 | 12 | 12/10/2026 |
| 269 | Keila Maciel Silva | 60 | 6 | 06/10/2026 |
| 134 | Claudenice da Silva | 145 | 12 | 12/10/2026 |
| 30 | Camila de Jesus Baez | 145 | 12 | 12/10/2026 |
| 113 | Carolyne Ewelly da Silva | 80 | 10 | 10/10/2026 |
| 138 | Andreia Borges Ofrasio | 145 | 12 | 12/10/2026 |
| 40 | Ana Karoliny dos Santos Oliveira | 80 | 20 | 20/10/2026 |

**Quatro não pagaram, e por isso não têm lançamento:**

| Ref | Aluna | Valor | Vence dia | Como ficou |
|---|---|---|---|---|
| 126 | Gislaine Carvalho | 145 | 16 | vale até 16/09, entra até 18/09 |
| 6 | Jessica aparecida Cerqueira de Campos | 60 | 20 | venceu em 22/08, bloqueada |
| 271 | Jozilene Lima Marinho | 145 | 14 | venceu em 29/08, bloqueada |
| 81 | Karoline camargo costa | 60 | 14 | venceu em 23/12/2025, bloqueada |

**Lançar mensalidade é afirmar que o dinheiro entrou.** Na primeira passada eu
lancei dez de uma vez, incluindo Gislaine e Jessica Aparecida, que estavam na
lista de quem ainda devia o mês — e isso ao mesmo tempo soltou a catraca por um
mês que ninguém pagou e pôs R$ 205 no relatório da Jessica como recebido. Os dois
lançamentos foram **cancelados** (`status` `cancelada`, com motivo) em vez de
apagados, e as duas voltaram para a data real. **Não existe estado de "deve":** a
régua só guarda "pago até tal dia", então quem não pagou fica sem lançamento e o
dia de vencimento dela só vive nesta tabela até alguém receber.

**O limite semanal veio da mensalidade anterior, não do perfil da academia.**
`limite_dias_semana` é coluna de `academia_mensalidades`; copiar o que a aluna já
tinha evita soltar 7x para quem pagava 3x. Só a Jessica Aparecida tem limite (3).

**Avisos da Jessica: dois modelos, e só.** O texto é o do Erick, sem `{nome}` e
sem `{data}` — ele mandou pronto.

- `d2` (referência `vencimento`, `quando` 2) dispara em D−2: "Vence em 2 dias".
- `ultimo_dia` (referência `bloqueio`, `quando` 0) dispara em `quando − carência`.
  A carência das duas academias é 2, então D+2, o último dia de entrada. É o
  "Plano vencido". **Não existe marco que caia em D+1**: para mudar o dia, mexe-se
  na carência (que também move o bloqueio) ou no `quando` do modelo.

`avisos_automaticos` e `avisos_envio_automatico` ligados, e **`avisos_dias` foi
para os sete dias**. Isso não é gosto: o marco casa com o dia exato
(`dias_restantes = quando`), e dia fora de `avisos_dias` não envia — a campanha
nasce às 8h, é cancelada na faxina da manhã seguinte e **aquele aviso some**,
porque no dia seguinte a conta já não bate. Com a régua de segunda a sexta que
vem por padrão, 5 dos 8 "vence em 2 dias" destas alunas caíam em sábado ou
domingo e nunca sairiam. Vale para qualquer academia: **`avisos_dias` menor que
sete não adia aviso, descarta.**

**Enquanto ela não teve número**, a campanha dela saiu pelo chip da Estação:
`bot_escolher_conexao` aceita o número de qualquer academia do mesmo grupo. Em
24/09 ela ganhou o próprio número (65 98466-6420) — veja a seção abaixo, porque
a escolha do chip precisou de conserto antes.

**Como foi conferido:** `acesso_avaliar_academia` da Jessica — 10 `liberado`
`contrato_ativo` e 2 `negado` `vencido_bloqueado`; retrato replicado em SQL — 416
pessoas no leitor, as mesmas de antes, 12 delas da Jessica e nenhuma referência
repetida.

**Em aberto:**

- **A Jessica não tem acesso ao painel da academia dela** — o único membro é o
  Fernando. A credencial dela mesma (ref 900008, gratuito até 2028) ficou na
  Estação, por decisão do Erick.
- **Ela não tem funil nem regra de CRM**, então nada além dos dois avisos toca
  essas alunas.
- Ainda **não olham o grupo**: as funções de rosto de evento
  (`faces_pendentes`, `face_enviada`, `face_removida`) e as telas do painel da
  Estação (liberar na mão, ficha) — aluna da Jessica se gerencia pelo painel da
  Jessica.
- **Apagar `public._backup_agente_20260915`** depois que a catraca registrar
  passagens normais com as funções novas.


## 24/09/2026 — cada academia manda pelo próprio número

A Jessica ganhou WhatsApp próprio (65 98466-6420), no mesmo PC da Estação. Duas
coisas precisavam existir antes.

**A escolha do chip entregava a campanha de uma academia ao número da outra.**
`bot_escolher_conexao` aceita o número de qualquer academia do grupo — é o que
fazia a Jessica conseguir disparar sem número próprio. Mas a ordem era
`prioridade`, e no empate **quem enviou menos hoje**. As duas conexões nascem com
prioridade 10, então, simulado com o número da Jessica ligado, a campanha da
**Estação** sairia pelo WhatsApp da **Jessica** (0 envios contra 6). A cobrança
de mensalidade da academia chegaria pelo número pessoal dela, e o personal dela
pelo número da academia — as duas unidades existem para não misturar esse
dinheiro. Hoje a ordenação começa por `(c.owner_id IS DISTINCT FROM _owner_id)`:
número próprio primeiro, número do grupo só como reserva, quando o próprio está
desconectado, bloqueado ou no limite do dia. **Duas academias no mesmo grupo com
chips diferentes: confira a ordenação antes de ligar o segundo.**

**O conector é de um número por pasta.** `config.json`, a pasta `sessao` e o
spool são todos relativos à pasta do programa, e o painel (onde o QR aparece —
ele não sai no terminal) escuta `process.env.PORT || 3100`. Segundo número no
mesmo PC = **cópia da pasta, sem `config.json`, sem `sessao` e sem
`pendentes.json`**, com `PORT` diferente. Copiar a pasta inteira, com a sessão
junto, faz a cópia subir como o número da Estação e as duas instâncias brigarem
pela mesma sessão — é assim que se derruba o número que já estava de pé.

O código do conector que roda na academia mora em `conector_versoes.arquivos`
(hoje 1.05.02), e não no repositório: ele se atualiza sozinho pelo
`/api/bot/atualizacao`. `conector-whatsapp/` no repo é outro programa, o da
plataforma.


## 29/09/2026 — "Aguardando mensagem": o conector não atendia o pedido de reenvio

Aviso de vencimento da Estação chegava no celular do aluno como **"Aguardando
mensagem. Essa ação pode levar alguns instantes"**, e ficava assim. O registro
dizia `enviada`, com `wa_id`. Visto no celular do Erick (66 98128-3314), que
também é aluno da Estação.

**A causa é o `getMessage` padrão do Baileys.** Quando o celular de quem recebe
não decifra uma mensagem, ele mostra o "Aguardando" e pede ao remetente que mande
de novo, com chaves novas. O Baileys atende esse pedido perguntando a
`getMessage(key)` qual era o conteúdo — e a padrão (6.7.24,
`Defaults/index.js`) é `async () => undefined`. Sem conteúdo, `sendMessagesAgain`
só registra "message not available" e o reenvio nunca sai. O conector não passava
`getMessage` nenhum desde a primeira versão.

**Como a causa foi separada**, na conversa do Erick com o número da Estação:

| Quando | Para onde saiu | No celular |
|---|---|---|
| 26/08 20:06, teste | telefone (`@s.whatsapp.net`) | chegou |
| 22/09 09:04, aviso de vencimento | telefone | Aguardando |
| 22/09 11:24, resposta do menu | LID da conversa (`@lid`) | chegou |
| 24/09 20:36, teste | telefone | Aguardando |
| 25/09 09:02, aviso de vencimento | telefone | Aguardando |

O que saía pelo telefone travava; a resposta pelo LID, na mesma conversa, chegava.
Tudo que é campanha sai pelo telefone (`jidDeVerdade`), então **todo aviso de
vencimento e toda campanha estavam expostos**, não só os do Erick.

**1.04.00, publicada em 29/09:**

- `getMessage` devolve o texto do que foi enviado, guardado por id em
  `enviadas.json` (até 300). Em disco porque o pedido de reenvio chega quando o
  celular do aluno volta a ficar online, e o conector pode ter reiniciado.
- Mensagem **recebida** que o conector não decifrou (`m.message` vazio, stub
  `CIPHERTEXT`) não vai mais para o robô. Ia como texto em branco, e o robô
  respondia o menu para ela; a versão legível chega depois, com o mesmo id.
  É parte dos ~15% de entradas vazias em `bot_mensagens` desde agosto (104 de
  629 em 30 dias) — o resto são figurinha, reação e afins, que o conector
  classifica como `texto` sem corpo e que continuam disparando o menu.

Conferido antes de publicar: `node --check`; o trecho das enviadas rodado isolado
(teto de 300, sobrevive a reinício, arquivo corrompido não derruba, e o objeto que
`getMessage` devolve passa pelo `encodeWAMessage` do próprio Baileys); e o conector
inteiro de pé contra um servidor falso, com o Baileys 6.7.24 do `package-lock`,
chegando ao QR. **O reenvio de verdade não dá para provar fora do PC** — só com um
celular que peça.

**Montada no banco, não colada.** A 1.04.00 foi gravada aplicando sete `replace`
no texto da 1.03.00 já publicada, com o INSERT condicionado ao md5 do arquivo
testado (`f266a4d7…`). Colar 24 KB à mão arrisca um erro de cópia — e uma versão
que não sobe prende o conector, que nunca mais busca correção.

**O que ficou de fora, de propósito:**

- **Mandar campanha pelo LID em vez do telefone.** No 6.7.24 o `onWhatsApp` já
  devolve `lid`, e a tabela acima mostra que o LID chega. Evitaria até o
  "Aguardando" momentâneo, antes do reenvio. Não entrou porque muda o endereço de
  **toda** campanha de uma vez, com base em um contato só; o reenvio resolve o
  sintoma sem mudar o caminho que já funcionava. Se o "Aguardando" continuar
  aparecendo (ainda que por segundos), é o próximo passo.
- **Subir o Baileys para a 7.x**, que trata LID de fábrica. A auto-atualização
  só escreve `conector.mjs` e `painel.html`: dependência nova exige alguém no PC.
- **A cópia em `C:\dev\robo-crm-pacote\conector`** continua na 1.03.00.

**Para saber se chegou:** `bot_conexoes.versao` da conexão da Estação
(`66fbac50…`) passa a `1.04.00` na segunda consulta depois da troca — a primeira
baixa e reinicia, a seguinte registra. E no `log.txt` do PC aparece
`WhatsApp pediu reenvio de <id>; reenviando` quando um celular pedir.


## 30/09/2026 — o conector da Estação reabre o da Jessica (1.05.00)

O conector da Jessica (`C:\conector-jessica`, conexão `1958452f…`, 65 98466-6420)
fechou em 25/09 às 05:05 e nunca mais abriu. O painel seguiu com o selo
"conectado" por 4 dias: o status só muda quando o conector manda um evento, e um
processo encerrado de uma vez não manda nada.

**Como se provou que estava fechado, e não caído.** A linha dela em
`bot_conexoes` não foi tocada desde 25/09 05:05 (`updated_at` = `visto_em`; o
gatilho `trg_bot_conexoes_touch` marca qualquer UPDATE, inclusive o de `versao`
que a consulta de atualização faz a cada 10 min). No mesmo período o conector da
Estação, no mesmo PC, recebeu e enviou normalmente. Queda de WhatsApp deixaria
rastro: o conector manda `erro`/`desconectado` ao perder a conexão.

**Auto-atualização não reabre programa fechado.** É o próprio programa que
pergunta se há versão nova; a nuvem não alcança o PC. E o início automático é
por pasta — a da Estação tinha; a dela não, ou falhou (o `log.txt` dela diria).

**1.05.00:** o conector da Estação vigia a pasta dela — 1 min depois de subir e
a cada 5 min — e a reabre quando está fechada. O mapeamento é fixo, em `IRMAOS`,
pelo `conexaoId` da Estação; nos outros conectores o trecho não faz nada. Só abre
com certeza de três coisas (na dúvida, não abre: duas cópias da mesma sessão
derrubam o número):

- o `config.json` da pasta é da conexão esperada (`1958452f…`) — pasta copiada
  da Estação não passa;
- `sessao/creds.json` não é do número da Estação;
- nenhuma cópia dela está rodando: nem processo com a pasta na linha de comando
  (`Get-CimInstance Win32_Process`; se o PowerShell falhar, conta como rodando),
  nem painel em 3100–3105 respondendo com o `conexaoId` dela.

Abre por `oculto.vbs` (preferido), `iniciar-conector.bat` ou `conector.mjs`, com
`PORT` diferente da do conector que abre (3101, ou 3102 se ele mesmo estiver em
3101) e o diretório do Node dele no PATH. Depois de abrir, espera 15 min antes de
tentar de novo, e conta no painel **pela conexão dela** (lê o segredo do
`config.json` dela): `desconectado`, com "reaberto pelo conector do 5565…".
Recusas também aparecem ali, como `erro`. Sem `config.json` válido não há como
avisar — só o `log.txt` da Estação sabe.

**`detached` é obrigatório, e foi medido.** Aberto sem `detached`, o `cmd.exe`
do `.bat` entra no job object do Node que o abriu e **morre junto** quando esse
Node sai — e o conector da Estação sai a cada atualização (código 42). O Node
neto sobrevive (breakaway silencioso), mas o laço de reabertura do `.bat` não.
Com `detached`, pelo `.bat` ou pelo `.vbs`, tudo sobreviveu ao pai, e o
`where node` do `.bat` continua achando o Node.

**Armadilha de teste que custou tempo:** `echo x=%errorlevel%>> arq` vira
`echo x= 0>> arq` — o `0>>` é redirecionamento do handle 0, e o arquivo sai
vazio. Ponha o redirecionamento na frente: `>> arq echo ...`.

**Conferido antes de publicar:** 11 casos da vigia rodados isolados, contra
pasta e nuvem falsas — abre pelo `.bat` e pelo `.vbs` na porta certa; não abre
segunda cópia com processo rodando; não se engana com painel de outra conexão;
recusa sessão da Estação, config de outra conexão e pasta vazia; espera 15 min
entre aberturas. E o conector inteiro de pé por 75 s com o id da Estação.
Publicada montando no banco sobre a 1.04.00, com o INSERT condicionado ao md5
(`1aa72cbc…`).

**O que ela não resolve:** conector dela aberto mas sem painel (conflito de
porta, por exemplo) — a vigia vê o processo e não mexe; e sessão deslogada no
celular — ele sobe pedindo QR, e o QR só se lê no painel do PC.

**Como terminou — 1.05.01 e 1.05.02, no mesmo dia.** A 1.05.00 rodou três vezes
e não abriu nada, e não havia como saber por quê: os caminhos de "não abro" só
escreviam no `log.txt` local. A **1.05.01** passou a devolver cada decisão no
`status_detalhe` da **própria conexão da Estação**, que continua `conectado` (não
mexe no chip que envia; só manda quando o texto muda; do `log.txt` só vão linhas
de erro, nunca conversa). O primeiro relato resolveu o caso:

> `vigia C:\conector-jessica: sem config.json da conexao dela; pasta: FitMindWhatsApp`

O programa dela está **um nível abaixo**, em `C:\conector-jessica\FitMindWhatsApp`
— provavelmente é também o layout da pasta da Estação. A **1.05.02** acha o
conector nas subpastas, reconhecendo pelo `conexaoId` do `config.json` (nunca pelo
nome), e abre também pelo `FitMindConector.exe` quando é ele que está lá. Abriu às
17:06; a conexão dela voltou a `conectado` com batimento em dia, e
`bot_escolher_conexao` voltou a devolver o chip dela para as campanhas dela.

O relato da reabertura trouxe a última linha de erro do log dela:
`[08:38:29] conexao caiu: queda de conexao (codigo 500)` — 04:38 em Cuiabá (o log
usa UTC), a queda que explica o `conectado_em` de 04:41. Depois disso, nenhum
"saiu com codigo": às 05:05 o `.bat` dela morreu junto com o programa, o que
combina com o PC reiniciando e a pasta dela sem início automático.

**Lição da vigia muda:** código que decide "não faço" num PC que ninguém vê tem
que dizer o motivo para fora. Custou uma versão inteira.

## 09/11/2026 — "Não cadastrado" com a mensalidade em dia: a mesma pessoa em dois números

**Sintoma:** Cryslaine Kelly, Estação Funcional, em dia e barrada na catraca
com "Não cadastrado". A recepção leu isso como "o rosto não cadastra".

**O que era:** dois cadastros de balcão da mesma pessoa em 03/11, com três
minutos de diferença: **700037** (telefone 65999333745) e **700038**
(6599333745, com um 9 a menos). O rosto foi gravado no leitor como 700037; a
mensalidade foi lançada no 700038. O leitor reconhece o rosto e reporta 700037,
o agente não acha esse número entre os liberados, e "Não cadastrado" é o texto
de `nao_encontrado` no agente (`MOTIVO_NA_TELA`). Foram 15 recusas entre 03/11 e
09/11, todas em `academia_acessos_negados`. **É lá que se olha primeiro**
quando a catraca recusa alguém em dia: o número que aparece ali é o do rosto.

**Corrigido** (`20261109120000`): a mensalidade passou para o 700037 e o
700038 foi desligado. Na mesma hora o 700037 aparece em
`acesso_avaliar_academia` liberado até 03/12, e chega à catraca na próxima
sincronização do agente.

**Por que o balcão deixou passar:** `cadastrarPessoaAcademia` procurava a
pessoa pelo telefone **escrito exatamente igual**. Erro de digitação escapa, e
482 dos 548 cadastros ativos guardam o telefone formatado, como
"(65) 9 9289-9725". Na prática a busca nunca achava quem veio do leitor.
Agora ela passa por `academia_pessoa_ja_cadastrada`:

- mesmo nome (sem acento, sem caixa) **e** mesmo telefone ou mesmo
  nascimento → é a mesma pessoa, segue a renovação dela;
- mesmo telefone **com outro nome** → a tela pergunta "é a mesma pessoa?".
  Não dá para juntar sozinho: há telefone dividido por família (3 números em
  6 pessoas na Estação, ver `salvarCadastroPessoa`).

**Deixado de propósito:** Hellen Cristine Santos de Oliveira foi recadastrada
em 09/11 como **700040** (com mensalidade de R$ 120 até 09/12), mas já existia
como **59**, vinda do Next Fit, com o mesmo telefone. Não dá para saber daqui
em qual número está o rosto dela: o leitor da Estação não informa quem tem
rosto (`rosto_em` vazio nos 462 do grupo, porque `rostosDoLeitor` devolve nulo
neste modelo). Se ela for barrada com "Não cadastrado", a recusa em
`academia_acessos_negados` diz o número do rosto. Aí se move a mensalidade para
ele, como foi feito com a Cryslaine.

**O aviso "Falta cadastrar o rosto" da lista não fala de rosto.**
`sem_rosto_no_leitor` (em `listarAlunosAcademia`) é `importado_em` nulo, ou
seja, "a pessoa ainda não existe como usuário no leitor". Ele some quando o
agente cria o usuário, com ou sem rosto. Por isso não ajudou aqui: depois da
sincronização das 21:33 de 09/11, o 700037 e o 700038 apareciam do mesmo jeito,
e só um tinha rosto.

## 12/11/2026 — Glaucia e Jozilene voltam para a Estação

A pedido do Erick, **Glaucia Cristina Simi (29)** e **Jozilene Lima Marinho
(271)** saíram da Jessica e voltaram para a Estação Funcional (migration
`20261112120000`). Foi o caminho inverso de 14/09, pela mesma
`academia_transferir_credenciais` e com o histórico junto: 5 mensalidades, 37
entradas, 1 barrada e 3 avisos. Antes, um ensaio em transação desfeita deu os
mesmos números. O leitor é o mesmo, então rosto e catraca não mudam, e o grupo
continuou com 467 pessoas ativas.

**O dinheiro ficou na Jessica:** os R$ 425 que as duas pagaram por pix em
setembro e outubro saíram do relatório dela com a transferência e voltaram
no mesmo dia, por `recebido_por` — ver a subseção abaixo. Devolver o
`partner_id` das mensalidades **não** era a saída: tiraria a catraca delas.

A Jessica ficou com **11 pessoas ativas**. A Jozilene está em dia até 16/11; a
Glaucia está bloqueada desde 06/11 e a renovação dela agora é lançada na
Estação.

### 12/11 — o dinheiro fica com quem recebeu

Logo depois da transferência, o Erick pediu que setembro e outubro
**continuassem aparecendo para a Jessica**. Devolver as mensalidades não
servia: `academia_mensalidades.partner_id` decidia três coisas de uma vez — de
quem a pessoa é aluna, se a catraca libera (`academia_agente_retrato` só aceita
mensalidade da mesma academia da credencial) e em que relatório o dinheiro
aparece. Devolver barraria a Jozilene, que pagou até 16/11, e poria as duas
de volta na lista e nos avisos da Jessica.

**A separação (migration `20261112140000`):** coluna `recebido_por` na
mensalidade. Nula significa a própria academia — é o caso de quase todas.

- **Dinheiro** soma por `COALESCE(recebido_por, partner_id)`: cartão
  financeiro, por forma, por plano, renovações, as listas de recebido / forma
  / plano / renovações e o caixa.
- **Pessoa** continua em `partner_id`: situação, projeção, sem mensalidade,
  sem frequência, lista de alunos, avisos e catraca.
- **Transferir aluno não transfere o caixa:** `academia_transferir_credenciais`
  grava a academia de origem em `recebido_por` ao mover a mensalidade.

Resultado conferido nos relatórios: Jessica +R$ 425 (setembro R$ 1.060 →
1.340, outubro R$ 980 → 1.125), Estação −R$ 425, Reino igual.

**Ficou como estava:** a transferência de 14/09 (Estação → Jessica) foi feita
antes da coluna existir e levou o dinheiro junto. Para devolver esses meses à
Estação, basta preencher `recebido_por` = Estação nas mensalidades daquelas 12
alunas criadas antes de 14/09.

**Atenção a quem mexer em relatório de academia:** qualquer soma nova de
dinheiro de mensalidade precisa usar `COALESCE(recebido_por, partner_id)`, e
qualquer conta de pessoa, `partner_id`. Misturar as duas recria o problema.

## 12/11/2026 — funções da academia abertas para a chave anônima

**O furo:** as funções do relatório (`academia_relatorio`, `_extra`,
`_pessoas`, `_pessoas_extra`, `_turmas`, `_eventos`) eram SECURITY DEFINER,
tinham EXECUTE para `anon` e não conferiam acesso no corpo. Bastava a chave
anônima do app (que vai junto em todo navegador) e o `partner_id`, que não é
segredo, para listar nome e telefone dos alunos de qualquer academia. A
auditoria achou o mesmo em `academia_renovar`, que lança mensalidade e com
isso destrava catraca. Ao todo foram 30 funções fechadas para `service_role`
(migration `20261112150000`).

**Armadilha que continua de pé: `academia_pode_ver` devolve `true` para `anon`.**
O `WHEN auth.uid() IS NULL THEN true` foi pensado para o `service_role`, mas
`anon` também não tem uid. Então `IF NOT academia_pode_ver(...)` **não protege
nada** numa função com EXECUTE para `anon`. Foi provado com
`academia_recepcao_buscar`, que devolveu 20 pessoas como anon. As policies não
caem nisso porque são todas `TO authenticated`. A regra prática para funções
novas:

- **Só o servidor chama** (cliente admin, depois de `autorizar()`): `REVOKE ALL
  ... FROM PUBLIC, anon, authenticated` e `GRANT EXECUTE ... TO service_role`.
  É o caso de quase tudo em `academia-*.functions.ts`.
- **O navegador chama:** precisa de `academia_pode_ver` (ou de
  `meu_profile_id()`, para funções do aluno) **e** de não ter `anon` nem `PUBLIC`.

**O default do Supabase reabre.** Toda função *nova* nasce com EXECUTE para
`anon` e `authenticated`. `CREATE OR REPLACE` mantém os grants, mas DROP +
CREATE (troca de assinatura) volta ao default. Toda migration que cria ou
recria função `academia_*` precisa do REVOKE explícito, como
`academia_pessoa_ja_cadastrada` já fazia.

**O agente da catraca não foi afetado.** `academia_agente_*` e
`academia_importar_contratos` continuam com `anon`, porque se autenticam pelo
segredo ou token no corpo. Elas chamam `academia_parceiros_do_grupo` (agora
fechada) de dentro de SECURITY DEFINER, o que roda como `postgres`. Isso foi
provado com uma função de prova e por um contato real do agente depois da
aplicação.

**Como provar depois de mexer em permissão:** dentro de um `DO`, use
`set_config('request.jwt.claims', ...)` e `set_config('role', 'anon' |
'authenticated' | 'service_role', true)`, capture o `SQLSTATE` de cada chamada
e termine em `RAISE EXCEPTION` para desfazer. Conte linhas; nunca traga nome ou
telefone para o chat. Pela REST, a chamada com a chave do `.env` tem que voltar
`401` com `42501`.

**Fechado no mesmo dia (migration `20261112170000`):** `academia_pode_ver`
passou a devolver `false` para `anon`. Sem uid, só passa quem chega sem JWT de
usuário: o `service_role` e o banco (cron, gatilho, MCP). A conta olha
`auth.role()` e o papel da sessão, e `anon` perdeu o EXECUTE. A auditoria das
SECURITY DEFINER dos outros prefixos fechou 76 para `service_role` e pôs
checagem no corpo de 6 que o navegador chama. A lista e as provas estão em
`docs/REGISTRO-MIGRATIONS.md`.

**Três padrões que abriram buraco, para não repetir em função nova:**

- `IF auth.uid() IS NOT NULL AND NOT is_admin(auth.uid())` numa função com
  EXECUTE para `anon` deixa `anon` passar. "Sem uid" só pode significar
  "servidor" se `anon` não tiver EXECUTE.
- `is_admin(_admin_user_id)` com o id vindo do parâmetro não é checagem:
  qualquer um passa o id de um admin. Use `COALESCE(auth.uid(), _param)`.
- Checagem por uid em função chamada também por gatilho quebra o gatilho,
  porque o uid é de quem disparou, não do dono do dado. Use
  `pg_trigger_depth() = 0`, como em `ensure_user_subscription`.

**Como provar o caminho do agente antes de mexer em função compartilhada:**
monte o grafo no próprio banco, com função → função (nome seguido de `(` no
`prosrc`) e tabela escrita → gatilho (`INSERT INTO`/`UPDATE`/`DELETE FROM` +
`pg_trigger`). Depois faça um CTE recursivo saindo de `academia_agente_*`.
Foi assim que se provou que nenhuma cadeia do agente chega em
`academia_pode_ver`.

**Ficou de fora, risco baixo:** `run_stats(uuid)` e `carteirinha_situacao`
continuam legíveis para qualquer logado. `generate_monthly_invoices` e
`mark_overdue_invoices` continuam chamáveis por qualquer logado, mas são o
mesmo tique diário e idempotente do cron.

## 12/12/2026 — Marcela passa para a Jessica

**Marcela Nascimento Melhado (315)** saiu da Estação e foi para a Jessica
(migration `20261212120000`), com histórico. Foi a primeira transferência real
depois do `recebido_por`: os R$ 290 que ela pagou à Estação ficaram no relatório
da Estação sem nenhum acerto à mão. Ela estava bloqueada (venceu em 29/11) e
continua; a renovação agora é lançada na Jessica, que ficou com 12 pessoas
ativas. O cartão aberto dela no funil "Renovação" da Estação foi arquivado.

## 12/12/2026 — os avisos pararam: três causas diferentes no mesmo mês

O Erick viu "as automações não saem, nem pela Estação nem pela Jessica". As
rotinas do banco estavam certas. Eram três coisas:

1. **20 a 26/11, PC da recepção parado.** O PC antigo falou pela última vez em
   20/11 e o novo foi pareado em 26/11. Campanha sem conector no ar é cancelada
   na faxina do dia seguinte.
2. **04/12 9h40 a 07/12 11h27 (Cuiabá), o banco inteiro fora do ar.** O histórico do
   `pg_cron` tem um buraco exato nesse intervalo e o Postgres subiu em 07/12 às
   11h26. O consumo na Lovable zera de 02 a 06/12: crédito esgotado. Não houve
   pedido, pagamento nem mensalidade gravados. **Dia sem campanha nenhuma, em
   nenhuma academia: olhe primeiro `cron.job_run_details`.**
3. **Desde 08/12, `bad-request` em todo primeiro contato.** 28 de 28 falhas eram
   pessoas que nunca tinham recebido nada do PC novo; os 2 envios que passaram
   eram de quem já tinha.

**Por que `bad-request`:** para o primeiro contato o WhatsApp precisa entregar a
chave de criptografia da pessoa. O Baileys 6.7.24 pede pelo telefone; a versão 7
pede pelo LID. Por volta de 05/12 o WhatsApp passou a recusar a versão antiga do
WhatsApp Web (erro 405), e em 06/12 o repositório do Baileys voltou a servir a
versão nova no arquivo que o conector lê ao abrir (`fetchLatestBaileysVersion`).
Com a versão nova anunciada, o pedido por telefone é recusado. Voltar a versão
não é saída: a antiga não conecta. O PC novo agravou, porque começou sem chave
de ninguém.

**Correção: conector 1.05.03 (publicada em 12/12, migration `20261212150000`; só chegou ao PC em 15/12, ver abaixo).** Manda pelo LID, e só troca de endereço no
`bad-request`, que acontece antes de a mensagem sair. Provado fora do ar com o
`messages-send` real da 6.7.24 contra um WhatsApp simulado que recusa chave por
telefone: a 1.05.02 falha, a 1.05.03 entrega uma mensagem só, inclusive nas
trocas de endereço. **O envio de verdade só se prova no PC.** Para saber se
funcionou: `bot_conexoes.versao` em `1.05.03` e nenhum `bad-request` novo em
`bot_mensagens.erro`.

**Continua valendo:** a saída definitiva é o Baileys 7, que exige alguém no PC. E o
PC novo é desligado à noite e no fim de semana — aviso da Jessica que cai em
sábado ou domingo (`avisos_dias` dela são os sete) não sai e é cancelado.

## 15/12/2026 — o PC novo nunca teve atualização automática

**Sintoma:** depois de publicada a 1.05.03 (12/12), os avisos continuaram falhando
com `bad-request`. Os dois conectores seguiam reportando `1.05.02`.

**A causa:** o PC trocado em 26/11 foi instalado **só com o pacote base**
(`fitmind-conector.zip`, o `conector/base.zip` do bucket `instalacao`), e o pacote
base traz um `conector.mjs` de **25/08/2026** (13.736 bytes) — de antes de existir
a atualização automática. Ninguém baixou o código por cima, como manda a aba
Instalação. O `versao` = `1.05.02` em `bot_conexoes` era do **PC antigo**: o campo
só muda quando a consulta de atualização acontece, e o código de 25/08 nunca a fazia.
**`versao` parado não prova que o conector está nessa versão.**

**Como se provou, de longe:** gatilho temporário `AFTER UPDATE OF versao` em
`bot_conexoes` (gravando em `backup.diag_conector_20261215`, removido no mesmo dia). Dispara a cada consulta
de atualização, mesmo quando o valor não muda. Em 12 minutos, com os dois conectores
dando batimento a cada minuto, nenhuma consulta. A rota e a consulta da fila estavam
bem (fila em 0,15 ms).

**O PC da recepção (visto pelo AnyDesk em 15/12):**

| Pasta | Conexão | O quê |
|---|---|---|
| `C:\fitmind-conector` | Estação `66fbac50…` | `FitMindConector.exe` + `node.exe` v26.7.0 + Baileys 6.7.24; log em `conector.log` |
| `C:\fitmind-conector2` | Jessica `1958452f…` | idem |
| `C:\fitmind-agente` | catraca | `FitMindCatraca.exe` + `agente.mjs` |

O `FitMindConector.exe` reabre o Node quando ele cai (watchdog). Não há `.bat`, `.vbs`
nem `log.txt`.

**O conserto:** baixar o código publicado pela própria rota de atualização, com o
`config.json` de cada pasta (o segredo não sai do PC), em PowerShell no próprio PC;
depois encerrar o `node.exe` de cada pasta para o lançador reabrir com o código novo.
A 1.05.03 entrou às 19h38.

**O efeito colateral, corrigido na 1.05.04:** reiniciados juntos, os dois brigaram
pela porta 3100 do painel. A Estação ganhou; o da Jessica caía ao abrir (erro de
porta sem tratamento derruba o processo) e o lançador o reabria para cair de novo.
A 1.05.04 (migration `20261215190000`) põe o painel na próxima porta livre, faz a
vigia da Estação achar a Jessica em `C:\fitmind-conector2` e deixar lá o código novo
quando o dela é mais velho, e busca atualização 1 minuto depois de abrir.

**Como terminou, sem ninguém no PC:** 19h48min35s a Estação (1.05.03) baixou a
1.05.04 e reiniciou; 19h49min43s a vigia dela relatou "levei a 1.05.04 para
C:\fitmind-conector2 (tinha 1.05.03); aberto sem painel"; 19h49min45s a Jessica
reconectou — o lançador dela, que reabria o Node a cada queda, pegou o arquivo novo.
19h50min43s a Jessica já pediu atualização como 1.05.04. A vigia é o caminho para
consertar um conector que não consegue mais se atualizar sozinho.

**Armadilhas do AnyDesk desta conta:** licença gratuita — a sessão cai em uns 5
minutos e reconectar exige alguém no PC aceitando. A área de transferência sincroniza,
mas colar com o botão direito no PowerShell **inverteu a ordem das linhas**; com
`Ctrl+V` (PSReadLine) entra certo. Mande o resultado de volta com `| Set-Clipboard`.

**Pacote base refeito no mesmo dia.** O `conector/base.zip` antigo (08/09,
52.751.280 bytes) tinha um `conector.mjs` **sem versão e sem `verificarAtualizacao`**
— conferido abrindo o zip. O novo (52.759.718 bytes, SHA-256 `f8f9a0c5…`) é o mesmo
pacote com só o `conector.mjs` trocado pela 1.05.04: lançador, Node v26.7.0 e
Baileys 6.7.24 iguais; não havia sessão, `config.json` nem log dentro. Publicado pelo
"Substituir" de `/admin/academias` em 15/12 20h45, e conferido baixando de volta: o
SHA-256 bate. **A frase da página de admin — "um pacote antigo continua servindo,
porque o programa se atualiza sozinho" — só vale se o código do pacote já tiver a
atualização automática.** Ao mudar algo que o atualizador não leva (dependências,
Node, lançador), refaça o pacote base também.

**Pendente:** a biblioteca 7 do
Baileys (testada aqui: sobe e o WhatsApp aceita a conexão; exige Node ≥ 20, que o PC
tem) só entra com alguém copiando `node_modules` no PC.
