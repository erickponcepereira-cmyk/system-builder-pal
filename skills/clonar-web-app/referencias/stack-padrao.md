# Stack padrão do clone (receita validada no Windows em 19/11/2026)

Vite 8 + React 19 + TypeScript 7 + Tailwind CSS 4 + shadcn/ui (Radix) + React Router 7.
Todos os comandos rodam sem prompt interativo — o shell do assistente não tem stdin.

```bash
# 1. Projeto (cria a pasta <app>)
npm create vite@latest <app> -- --template react-ts --no-interactive
cd <app>
npm install --no-fund --no-audit
npm install tailwindcss @tailwindcss/vite react-router-dom --no-fund --no-audit
npm install -D @types/node --no-fund --no-audit
```

2. `vite.config.ts`:

```ts
import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': path.resolve(__dirname, './src') } },
})
```

3. `src/index.css` com uma linha só: `@import "tailwindcss";`
4. Em `tsconfig.json` e `tsconfig.app.json`, dentro de `compilerOptions`: `"paths": { "@/*": ["./src/*"] }`.
   **Sem `baseUrl`** — o TypeScript 7 não aceita mais.

```bash
# 5. shadcn: base, preset e template explícitos, senão ele para num prompt
npx --yes shadcn@latest init -t vite -b radix -p nova -y --no-monorepo --no-rtl
npx --yes shadcn@latest add card input badge separator -y   # só os primitivos que as specs pedem
```

6. Tema: o preset `nova` traz Geist e cores neutras. Troque pelas variáveis de `clone-spec/tema.css` no bloco
   `:root` (e `.dark`) do `src/index.css`. Se a fonte do original não for Geist, remova
   `@import "@fontsource-variable/geist";` e ajuste `--font-sans` (Google Fonts: `npm install @fontsource-variable/<fonte>`).
7. Rotas: `createBrowserRouter` em `src/main.tsx`, uma página por slug em `src/pages/`, mesmos caminhos do original.

## Comandos do dia a dia

| O quê | Comando (dentro de `<app>`) |
|---|---|
| Checar tipos | `npx tsc -p tsconfig.app.json --noEmit` |
| Build | `npm run build` |
| Dev server para a verificação | `npm run dev -- --port 5173 --strictPort` (em background) |
| Matar o dev server no Windows | PowerShell: `Stop-Process -Force -Id (Get-NetTCPConnection -LocalPort 5173 -State Listen).OwningProcess` |

`tsc --noEmit -p .` **não checa nada** neste template: o `tsconfig.json` raiz só tem referências.

## Outras stacks

- **TanStack Start / projeto Lovable existente:** construa dentro do projeto do usuário, nos padrões dele
  (`src/routes/`, `routeTree.gen.ts`). Leia o CLAUDE.md do projeto antes.
- **Next.js:** só se o usuário pedir. O clone de landing page em Next já tem skill pronta na comunidade
  (JCodesMore/ai-website-cloner-template).
- **Destino Lovable:** construa e convirja LOCALMENTE e só depois suba para o Lovable (git push no repo ligado).
  Corrigir por mensagem no Lovable gasta crédito a cada rodada e perde as medidas exatas.
