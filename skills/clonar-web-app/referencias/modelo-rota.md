# Rota: `<caminho>` — <slug>

> Spec para reconstrução. Valores vêm do pacote (caixas `[box=x,y,w,h]`, estilos medidos). O que não foi medido
> leva a marca **(estimado)**. Em modo `referencia`: descreva função e layout, use rótulos genéricos
> (`[título da seção]`), nada de texto, marca, imagem, cor ou fonte do original.

## Propósito
Uma ou duas frases: para que serve a tela e quem a usa.

## Regiões (de cima para baixo, desktop 1440)
| id | papel | posição e tamanho | layout interno | fixo/sticky |
|---|---|---|---|---|
| R1 | cabeçalho | x0 y0 · 1440×64 | flex, logo à esquerda, menu à direita, gap 24 | sticky top 0, z 50 |
| R2 | … | … | … | — |

## Componentes
| componente | região | primitivo shadcn | variantes/estados vistos | compartilhado? |
|---|---|---|---|---|
| Botão primário | R2 | Button | default, hover (escurece) | sim → componentes.md |

## Conteúdo
- Dono/cliente: textos relevantes (títulos, rótulos, vazios) como aparecem.
- Referência: só a função de cada texto e o comprimento aproximado.

## Estados e interações
- Cada estado capturado (aba, menu, modal, acordeão): gatilho → resultado → arquivo da imagem.
- Estados vazio/carregando/erro: só se vistos; senão liste em Pendências.

## Dados
| entidade | campos usados na tela | origem (endpoint em template) |
|---|---|---|
| Pedido | id, status (enum: pago, pendente), total | GET /rest/v1/pedidos?select=… |

## Celular (390)
O que muda: colunas que empilham, menu que vira hambúrguer, elementos escondidos, tamanhos de fonte.

## Navegação
Links e botões que levam a outras rotas do escopo (caminho de destino).

## Critério de aceite
- Paridade de estrutura ≥ 90% e pixels ≤ 8% no diff.mjs (referência: wireframe ≤ 20%).
- Itens específicos desta tela que não podem faltar.

## Pendências
O que a captura não mostrou ou que exige decisão (lógica de servidor, permissões, estados não observados).
