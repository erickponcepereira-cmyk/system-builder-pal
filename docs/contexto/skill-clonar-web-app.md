---
name: skill-clonar-web-app
description: "A skill pessoal clonar-web-app: clona web app por captura somente-leitura em 3 modos; onde vive, por que não usamos a pronta da comunidade, e o que já foi testado"
metadata:
  node_type: memory
  type: project
  originSessionId: f291e37e-60e9-4f1b-857f-59a40541a48d
  modified: 2026-11-20T12:55:47.646Z
---

Criada em 19/11/2026 a pedido do Erick e **versionada em 20/11/2026** neste repo, em `skills/clonar-web-app/`.
`~/.claude/skills/clonar-web-app` é uma **junção** para essa pasta, como a memória é para `docs/contexto`: editar a
skill é editar o repo — commite junto. Fica fora do AG Kit (ver [[ag-kit-skills-globais]]) e fora de `src/`, então
não entra no build do app (tsconfig e eslint só olham `src`). `scripts/node_modules` não vai para o git.

**No 2º PC** ([[ag-kit-segundo-pc]]), depois do `git pull`:

```
mklink /J "%USERPROFILE%\.claude\skills\clonar-web-app" "C:\dev\fitmind-bugs\skills\clonar-web-app"
npm install --prefix C:\dev\fitmind-bugs\skills\clonar-web-app\scripts
```

Para desfazer a junção sem levar o alvo junto: `[System.IO.Directory]::Delete($caminho, $false)` — nunca `rm -rf`.

**Por que não a da comunidade:** a referência é a `clone-website` do JCodesMore (MIT, ~39 mil estrelas), mas ela
clona *landing page* em Next.js: só as URLs passadas, sem login, sem dados, comparação a olho e sem regra de
direitos. A nossa é para *app*: descobre rotas, login feito pelo usuário numa janela, captura que só lê,
forma dos dados pela rede, React+Vite+shadcn, diff de pixels e de estrutura, modos dono/cliente/referencia.

**Decisões que não estão no código:**
- Custo: agentes só em Sonnet, no máximo 3 por vez; o frontmatter força `model: sonnet` e `effort: medium` no turno
  em que a skill carrega. Ver [[custo-de-modelos]].
- Captura usa `playwright-core` com o Chrome/Edge do sistema (nada de baixar navegador). Um contexto por viewport,
  porque o Supabase rotaciona o refresh token: reusar o mesmo token em vários contextos derruba a sessão.
- POST é bloqueado por padrão (só passa consulta GraphQL e renovação de token). `supabase.auth.signOut()` numa
  rota /logout derrubaria a sessão do usuário em todos os aparelhos.
- Sessão de login fica em `%LOCALAPPDATA%\clonar-web-app\<host>\`, fora do projeto e do OneDrive.

**Testado em 19/11:** recon/captura/tokens/pacote/diff no books.toscrape.com (autoteste original×original = 0%),
`testes/guardas.mjs` 14/14 (servidor local registra tudo o que chega), workflows com agentes simulados
(`testes/workflows.mjs`, 5 cenários), `login.mjs` com janela (sem login real).
Ponta a ponta real em modo referencia, 1 rota, tudo em Sonnet: especificar (3 agentes, 226 mil tokens, 77 s) →
construir (3 agentes, 254 mil, 2 min 45 s; build e procedência ok) → corrigir rodada 1 (2 agentes, 148 mil, 73 s).
Paridade final: pixels no wireframe 5,8% (desktop) e 17,7% (celular); estrutura 79% nos dois — a 1 ponto do
limite. Faltaram 3 defeitos concretos (caixa da capa, padding da trilha, tabela vazando no celular) que uma 2ª
rodada resolveria; não rodou para poupar crédito.
**Não testado:** app com login real; modos dono/cliente ponta a ponta (só os scripts).

**Lições do teste que viraram código:** (1) o YAML da árvore de acessibilidade cita a linha inteira quando o nome
tem dois-pontos — o parser do diff perdia o elemento; (2) em referencia o texto tem outro tamanho de propósito, então
o diff `--sem-texto` ignora y e o tamanho de elementos de texto; (3) desvio igual em todo o conteúdo é o contêiner do
shell e vai para a fundação mesmo com uma rota só; (4) o corretor de tela não pode editar compartilhado — ele marca
`COMPARTILHADO:` e a fundação aplica na rodada seguinte.

**1º uso real (19–20/11/2026), modo referencia, tudo em Sonnet:** mfbike.com.br (site de estúdio de bike, feito na
plataforma Angulare) → `C:\dev\clone-mfbike`, 6 telas, estrutura média 31%→75% em 3 rodadas (~3,6 M tokens no total);
dash.angulare.app (painel Quasar, logado) → `C:\dev\clone-angulare`, só 2 telas liberadas na conta do Erick
(dashboard e benefícios), 16%→74%. As outras 11 telas mostram "módulo desabilitado/sem permissão" — o Erick vai
liberar aba por aba; a sessão de login ficou salva de propósito para isso. Relatórios em `clone-spec\RELATORIO.md`.
Bugs da skill achados e corrigidos nesse uso: `page.evaluate` sem timeout travava a captura (vigia por rota);
wireframe vazava cor/texto em app com utilitárias `!important` (CSS com especificidade de ID); diff em referencia
pareava errado com gaveta fora da tela, ícones e contagem diferente (filtro + pareamento por posição relativa +
alinhamento por centro/direita); clone "quebrado" depois de rodada era cache do HMR (reiniciar dev server).

Gotchas do scaffold (19/11/2026): `shadcn init` agora exige `-t vite -b radix -p nova` senão trava em prompt;
o TypeScript 7 rejeita `baseUrl`; `tsc --noEmit -p .` não checa nada no template do Vite (use `-p tsconfig.app.json`).
