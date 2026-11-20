---
name: custo-de-modelos
description: "O Erick quer agentes em modelos baratos (Sonnet/Haiku); Opus no máximo só quando a qualidade exige, porque o crédito acaba"
metadata:
  node_type: memory
  type: feedback
  originSessionId: f291e37e-60e9-4f1b-857f-59a40541a48d
  modified: 2026-11-19T17:41:09.582Z
---

Em 19/11/2026, no meio de uma sessão com ultracode ligado, o Erick pediu: "coloque modelos mais baratos custo
benefício para não ter que fazer tudo com o Opus 5.5 no max". Três críticos Opus em paralelo tinham rodado ~20
minutos; foram parados.

**Why:** o crédito da conta acaba antes do trabalho. A lição de [[atacarejo-saas-bebidas]] é a mesma: 6+ agentes
Opus estouraram o limite da sessão em segundos.

**How to apply:**
- Em todo `agent()` de workflow, passe `model: 'sonnet'` (ou `'haiku'` no mecânico) e `effort: 'low'`/`'medium'`
  explicitamente. Nunca deixe herdar o Opus da sessão.
- Poucos agentes por vez (≤ 3–4). Script determinístico roda no fluxo principal, não num agente "executor".
- Revisão adversarial com vários Opus só se ele pedir. Prefira testes locais (scripts, servidores de teste,
  workflows com agentes simulados) para provar que algo funciona.
- Quando o limite for acabar, ele pode pedir para agendar a retomada (CronCreate one-shot na hora que ele disser).
