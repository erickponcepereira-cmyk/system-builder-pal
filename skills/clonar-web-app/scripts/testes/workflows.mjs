// Executa os workflows com agentes simulados (sem gastar tokens): pega erro de sintaxe, de fluxo e de args
// antes de uma rodada real. Cada agente falso devolve um objeto com o formato do schema pedido.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dirWorkflows = path.join(path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url)))), 'workflows');
const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;

function falso(schema, prompt) {
  if (!schema) return 'ok';
  const gerar = s => {
    if (s.type === 'object') return Object.fromEntries(Object.entries(s.properties || {}).map(([k, v]) => [k, gerar(v)]));
    if (s.type === 'array') return [gerar(s.items || { type: 'string' })];
    if (s.type === 'boolean') return true;
    if (s.type === 'number') return 5173;
    if (s.enum) return s.enum[0];
    return 'x';
  };
  const o = gerar(schema);
  const slug = /slug (\S+)\)/.exec(prompt)?.[1] || /tela (\S+) do clone/.exec(prompt)?.[1];
  if (slug && 'slug' in o) o.slug = slug;
  if (slug && 'alvo' in o) o.alvo = slug;
  return o;
}

async function rodar(arquivo, args) {
  const fonte = fs.readFileSync(path.join(dirWorkflows, arquivo), 'utf8');
  const m = /^export const meta = (\{[\s\S]*?\n\})\n/m.exec(fonte);
  if (!m) throw new Error(`${arquivo}: meta ausente ou fora do formato`);
  const meta = Function(`return (${m[1]})`)();
  const corpo = fonte.slice(m.index + m[0].length);
  const chamadas = [];
  const agent = async (prompt, op = {}) => {
    chamadas.push({ label: op.label, phase: op.phase, model: op.model, effort: op.effort });
    if (!op.model || /opus/i.test(op.model)) throw new Error(`${arquivo}: agente "${op.label}" sem model barato explícito`);
    if (/\$\{|undefined|\[object Object\]/.test(prompt)) throw new Error(`${arquivo}: prompt de "${op.label}" com interpolação quebrada`);
    return falso(op.schema, prompt);
  };
  const parallel = async thunks => Promise.all(thunks.map(t => t().catch(() => null)));
  const fn = new AsyncFunction('args', 'agent', 'parallel', 'phase', 'log', corpo);
  const fases = new Set(meta.phases.map(f => f.title));
  const phase = t => { if (!fases.has(t)) throw new Error(`${arquivo}: phase("${t}") sem entrada em meta.phases`); };
  const resultado = await fn(args, agent, parallel, phase, () => {});
  return { meta: meta.name, agentes: chamadas.length, modelos: [...new Set(chamadas.map(c => c.model))], resultado };
}

const base = { spec: 'C:\\tmp\\clone-spec', app: 'C:\\tmp\\app', skill: 'C:\\tmp\\skill', modo: 'dono',
  rotas: [{ slug: 'inicio', caminho: '/' }, { slug: 'produto', caminho: '/produto/1' }, { slug: 'conta', caminho: '/conta' }, { slug: 'busca', caminho: '/busca' }] };
const falhas = [
  { slug: 'inicio', viewport: '1440x900', pixel: { pct: 0.2, piores: [] }, estrutura: { score: 0.5, faltando: ['banner em (0,0) 1440x64'], deslocados: [], sobrando: [] }, texto: { faltando: [] } },
  { slug: 'conta', viewport: '1440x900', pixel: { pct: 0.1, piores: [] }, estrutura: { score: 0.7, faltando: ['banner em (0,0) 1440x64'], deslocados: [], sobrando: [] }, texto: { faltando: [] } },
];
let erros = 0;
for (const [arq, args] of [
  ['especificar.js', { ...base, dados: true }],
  ['especificar.js', { ...base, modo: 'referencia' }],
  ['construir.js', base],
  ['corrigir.js', { ...base, falhas, rodada: 1 }],
  ['corrigir.js', { ...base, falhas: [{ ...falhas[0], estrutura: { score: 0.9, faltando: [], deslocados: [], sobrando: [] } }], rodada: 2, pendenciasCompartilhadas: ['inicio: COMPARTILHADO: Trilha.tsx — último item sem link'] }],
]) {
  try { const r = await rodar(arq, args); console.log(`PASSOU  ${arq} (${args.modo}) — ${r.agentes} agentes, modelos ${r.modelos.join(',')}`); }
  catch (e) { erros++; console.log(`FALHOU  ${arq} (${args.modo}) — ${e.message}`); }
}
process.exit(erros ? 1 : 0);
