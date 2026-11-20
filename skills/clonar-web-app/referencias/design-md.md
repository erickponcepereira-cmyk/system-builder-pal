# Formato do DESIGN.md do clone

Adaptado do formato DESIGN.md (Google Labs, Apache-2.0), o mesmo da skill `design-spec`.
Duas camadas: tokens normativos em YAML no topo, racional em prosa abaixo.

```markdown
---
name: <nome do clone>
colors:
  primary: "#428bca"          # hex sRGB; referências com {colors.x}
  on-primary: "#ffffff"
  surface: "#ffffff"
  background: "#eeeeee"
  on-surface: "#333333"
  muted: "#777777"
  border: "#dddddd"
typography:
  headline-lg: { fontFamily: Inter, fontSize: 32px, fontWeight: 600, lineHeight: 1.2 }
  body-md: { fontFamily: Inter, fontSize: 14px, fontWeight: 400, lineHeight: 1.43 }
  label-sm: { fontFamily: Inter, fontSize: 12px, fontWeight: 500, lineHeight: 1.33 }
rounded: { sm: 4px, md: 8px, full: 9999px }
spacing: { xs: 4px, sm: 8px, md: 16px, lg: 24px, xl: 40px }
components:
  button-primary: { backgroundColor: "{colors.primary}", textColor: "{colors.on-primary}", rounded: "{rounded.sm}", height: 34px }
---

# <nome do clone>

## Overview
## Colors
## Typography
## Layout        (grade, larguras máximas, breakpoints medidos)
## Elevation & Depth
## Shapes
## Components
## Do's and Don'ts
```

Regras para o clone:
- Valores vêm de `design-tokens.json` (medidos). Se um valor não foi medido, escreva "não medido" — não invente.
- `tema.css` e DESIGN.md têm que concordar: as variáveis do shadcn (`--primary`, `--background`…) apontam
  para os mesmos hex do bloco `colors`.
- Em modo `referencia`, cores e fontes são do usuário (ou o neutro do shadcn); do original só as **escalas**
  (espaçamento, raios, tamanhos de texto, larguras, breakpoints).
- Seções na ordem acima; título de seção duplicado invalida o arquivo.
