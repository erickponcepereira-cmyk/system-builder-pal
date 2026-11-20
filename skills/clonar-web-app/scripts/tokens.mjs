// Agrega os estilos.json da captura em design-tokens.json e, nos modos dono/cliente, gera tema.css (variáveis do shadcn).
// Em referencia só saem escalas (espaçamento, raios, tipografia em tamanhos): cor e fonte vêm da marca do usuário.
import fs from 'node:fs';
import path from 'node:path';
import { lerArgs, exigir, sair, SAIDA, escreverJson, lerJson, ehNeutra, contraste } from './lib/comum.mjs';

const USO = 'node tokens.mjs --captura <pasta captura> --saida <pasta clone-spec> [--modo dono|cliente|referencia]';
const args = lerArgs();
exigir(args, ['captura', 'saida'], USO);
const modo = args.modo || 'referencia';
const dirCaptura = path.resolve(args.captura);
const saida = path.resolve(args.saida);
if (!fs.existsSync(dirCaptura)) sair(`Captura não encontrada: ${dirCaptura}`, SAIDA.POLITICA);

const somar = (alvo, origem) => { for (const [k, v] of Object.entries(origem || {})) alvo[k] = (alvo[k] || 0) + v; };
const top = (m, n) => Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, n);
const px = v => parseFloat(v);

const acc = { claro: novo(), escuro: novo() };
function novo() {
  return { fundo: {}, texto: {}, borda: {}, tipos: {}, familias: {}, raios: {}, sombras: {}, espacos: {}, gaps: {}, larguras: {},
    interativos: {}, alturasControles: {}, transicoes: {}, breakpoints: {}, variaveis: {}, fontFaces: [], fontesCarregadas: new Set(),
    fixos: [], paginas: [] };
}

let arquivos = 0;
for (const rota of fs.readdirSync(dirCaptura, { withFileTypes: true }).filter(d => d.isDirectory())) {
  for (const vp of fs.readdirSync(path.join(dirCaptura, rota.name), { withFileTypes: true }).filter(d => d.isDirectory())) {
    const arq = path.join(dirCaptura, rota.name, vp.name, 'estilos.json');
    if (!fs.existsSync(arq)) continue;
    const e = lerJson(arq);
    const a = acc[vp.name.endsWith('-escuro') ? 'escuro' : 'claro'];
    arquivos++;
    for (const k of ['fundo', 'texto', 'borda', 'tipos', 'familias', 'raios', 'sombras', 'espacos', 'gaps', 'larguras', 'interativos', 'alturasControles', 'transicoes', 'breakpoints']) somar(a[k], e[k]);
    somar(a.breakpoints, e.folhasExternas?.breakpoints);
    for (const [sel, vars] of Object.entries(e.variaveis || {})) a.variaveis[sel] = { ...(a.variaveis[sel] || {}), ...vars };
    if (e.folhasExternas && Object.keys(e.folhasExternas.variaveisRoot || {}).length) a.variaveis[':root (folha externa)'] = { ...(a.variaveis[':root (folha externa)'] || {}), ...e.folhasExternas.variaveisRoot };
    for (const f of e.fontFaces || []) if (!a.fontFaces.some(x => x.familia === f.familia && x.peso === f.peso && x.estilo === f.estilo)) a.fontFaces.push(f);
    for (const f of e.fontesCarregadas || []) a.fontesCarregadas.add(f);
    for (const f of e.fixos || []) if (!a.fixos.some(x => x.tag === f.tag && x.posicao === f.posicao && Math.abs(x.altura - f.altura) < 4)) a.fixos.push({ ...f, rota: rota.name, vp: vp.name });
    a.paginas.push({ rota: rota.name, vp: vp.name, ...e.pagina });
  }
}
if (!arquivos) sair('Nenhum estilos.json na captura. Rode capturar.mjs antes.', SAIDA.POLITICA);

const origemFonte = src => {
  if (!src) return 'sistema';
  if (/fonts\.(gstatic|googleapis)\.com/.test(src)) return 'google-fonts';
  if (/@fontsource|fontsource/.test(src)) return 'npm (@fontsource)';
  if (/use\.typekit\.net|typekit/.test(src)) return 'adobe-fonts (licença do site)';
  if (/^url\(["']?data:/.test(src)) return 'embutida (data URI)';
  return 'arquivo próprio do site (licença desconhecida)';
};

function escalas(a) {
  const ordNum = m => top(m, 40).filter(([k]) => !Number.isNaN(px(k))).sort((x, y) => px(x[0]) - px(y[0]));
  return {
    espacamentos: ordNum(a.espacos).filter(([, n]) => n >= 2).slice(0, 16).map(([valor, uso]) => ({ valor, uso, grade4: px(valor) % 4 === 0 })),
    gaps: ordNum(a.gaps).slice(0, 10).map(([valor, uso]) => ({ valor, uso })),
    raios: top(a.raios, 8).map(([valor, uso]) => ({ valor, uso })),
    tamanhosDeTexto: [...new Map(top(a.tipos, 40).map(([k, uso]) => { const [tam, peso, linha] = k.split('|'); return [`${tam}|${peso}|${linha}`, { tamanho: tam, peso, alturaLinha: linha, uso }]; })).values()]
      .sort((x, y) => px(y.tamanho) - px(x.tamanho)).slice(0, 14),
    larguras: top(a.larguras, 6).map(([valor, uso]) => ({ valor, uso })),
    alturasControles: top(a.alturasControles, 6).map(([valor, uso]) => ({ valor, uso })),
    breakpoints: top(a.breakpoints, 12).map(([valor, uso]) => ({ valor, uso })),
    sombras: top(a.sombras, 6).map(([valor, uso]) => ({ valor, uso })),
    transicoes: top(a.transicoes, 6).map(([valor, uso]) => ({ valor, uso })),
    fixos: a.fixos.slice(0, 10),
  };
}

function identidade(a) {
  const interativos = top(a.interativos, 30).map(([k, uso]) => { const [fundo, texto, raio, tag] = k.split('|'); return { fundo, texto, raio, tag, uso }; });
  const pagina = a.paginas[0] || {};
  const fundoPagina = pagina.fundoBody || pagina.fundoHtml || '#ffffff';
  const fundos = top(a.fundo, 14).map(([cor, area]) => ({ cor, area, neutra: ehNeutra(cor) }));
  const textos = top(a.texto, 10).map(([cor, caracteres]) => ({ cor, caracteres, neutra: ehNeutra(cor) }));
  const bordas = top(a.borda, 8).map(([k, uso]) => ({ valor: k, uso }));
  const familias = top(a.familias, 6).map(([familia, caracteres]) => {
    const faces = a.fontFaces.filter(f => f.familia.trim() === familia);
    return { familia, caracteres, origem: origemFonte(faces[0]?.src), pesos: [...new Set(faces.map(f => f.peso))].filter(Boolean) };
  });
  const saturadaInterativa = interativos.find(i => i.fundo !== 'transparente' && !ehNeutra(i.fundo));
  const linkSaturado = interativos.find(i => i.tag === 'a' && i.texto && !ehNeutra(i.texto));
  const vars = Object.assign({}, ...Object.entries(a.variaveis).filter(([s]) => /:root|:host|^html/.test(s) && !s.startsWith('@media')).map(([, v]) => v));
  const shadcnOriginal = ['--background', '--foreground', '--primary', '--border', '--radius'].every(k => k in vars);
  const v3 = s => (/^[\d.]+\s+[\d.]+%\s+[\d.]+%$/.test(String(s).trim()) ? `hsl(${s})` : s);
  const neutrosFundo = fundos.filter(f => f.neutra && f.cor !== fundoPagina);
  const areaPagina = fundos.find(f => f.cor === fundoPagina)?.area || 1;
  const card = neutrosFundo[0] && neutrosFundo[0].area >= areaPagina * 0.1 ? neutrosFundo[0].cor : fundoPagina;
  const muted = neutrosFundo.find(f => f.cor !== card)?.cor || (contraste(fundoPagina, '#000000') > 10 ? '#f4f4f5' : '#27272a');
  const corTexto = pagina.corBody || textos[0]?.cor || '#0a0a0a';
  const textoSecundario = textos.find(t => t.neutra && t.cor !== corTexto && contraste(t.cor, fundoPagina) >= 3 && contraste(t.cor, card) >= 3)?.cor || (contraste(fundoPagina, '#000000') > 10 ? '#71717a' : '#a1a1aa');
  const raioControle = top(Object.fromEntries(interativos.filter(i => /button|input|select/.test(i.tag)).map(i => [i.raio, i.uso])), 1)[0]?.[0];
  const sugestao = shadcnOriginal ? {
    origem: 'variáveis CSS do próprio original (shadcn detectado)',
    ...Object.fromEntries(Object.entries(vars).filter(([k]) => /^--(background|foreground|card|popover|primary|secondary|muted|accent|destructive|border|input|ring|radius|chart-\d|sidebar[\w-]*)(-foreground)?$/.test(k)).map(([k, v]) => [k, v3(v)])),
  } : {
    origem: 'medido no censo de estilos (heurística: confira no DESIGN.md)',
    '--background': fundoPagina,
    '--foreground': corTexto,
    '--card': card,
    '--primary': saturadaInterativa?.fundo || linkSaturado?.texto || textos.find(t => !t.neutra)?.cor || '#171717',
    '--primary-foreground': saturadaInterativa?.texto || '#ffffff',
    '--muted': muted,
    '--muted-foreground': textoSecundario,
    '--border': bordas[0]?.valor.split(' ')[0] || '#e5e5e5',
    '--radius': raioControle && raioControle !== '0px' ? raioControle : top(a.raios, 1)[0]?.[0] || '0.5rem',
    '--font-sans': familias[0]?.familia || 'ui-sans-serif',
  };
  return { fundoPagina, fundos, textos, bordas, interativos: interativos.slice(0, 12), familias, fontesCarregadas: [...a.fontesCarregadas].slice(0, 20), fontFaces: a.fontFaces.slice(0, 20), variaveisCss: a.variaveis, sugestaoShadcn: sugestao };
}

const temEscuro = acc.escuro.paginas.length > 0;
const tokens = { geradoEm: new Date().toISOString(), modo, capturasLidas: arquivos, estrutura: escalas(acc.claro) };
if (modo === 'referencia') {
  tokens.aviso = 'Modo referencia: cores, fontes e variáveis da marca original foram omitidas de propósito. Use o DESIGN.md do usuário (skill design-spec) ou o tema neutro do shadcn.';
} else {
  tokens.identidade = identidade(acc.claro);
  if (temEscuro) tokens.identidadeEscura = identidade(acc.escuro);
}
escreverJson(path.join(saida, 'design-tokens.json'), tokens);

if (modo !== 'referencia') {
  const bloco = (sel, s) => {
    const fg = s['--foreground'], bg = s['--background'], muted = s['--muted'] || s['--secondary'];
    const linhas = {
      '--background': bg, '--foreground': fg, '--card': s['--card'] || bg, '--card-foreground': s['--card-foreground'] || fg,
      '--popover': s['--popover'] || bg, '--popover-foreground': s['--popover-foreground'] || fg,
      '--primary': s['--primary'], '--primary-foreground': s['--primary-foreground'],
      '--secondary': s['--secondary'] || muted, '--secondary-foreground': s['--secondary-foreground'] || fg,
      '--muted': muted, '--muted-foreground': s['--muted-foreground'], '--accent': s['--accent'] || muted, '--accent-foreground': s['--accent-foreground'] || fg,
      '--destructive': s['--destructive'] || '#dc2626', '--border': s['--border'], '--input': s['--input'] || s['--border'], '--ring': s['--ring'] || s['--primary'],
      ...(sel === ':root' ? { '--radius': s['--radius'] } : {}),
    };
    return `${sel} {\n${Object.entries(linhas).filter(([, v]) => v).map(([k, v]) => `  ${k}: ${v};`).join('\n')}\n}`;
  };
  const claro = tokens.identidade.sugestaoShadcn;
  const css = [
    `/* Gerado por tokens.mjs em ${tokens.geradoEm} (${claro.origem}). Ponto de partida: ajuste pelo DESIGN.md. */`,
    bloco(':root', claro),
    temEscuro ? bloco('.dark', tokens.identidadeEscura.sugestaoShadcn) : '/* Sem captura em tema escuro: .dark não gerado. */',
    claro['--font-sans'] ? `/* Fonte principal medida: ${claro['--font-sans']} (${tokens.identidade.familias[0]?.origem}). */` : '',
  ].join('\n\n');
  fs.writeFileSync(path.join(saida, 'tema.css'), css + '\n');
}

console.log(JSON.stringify({
  ok: true, capturasLidas: arquivos, arquivo: path.join(saida, 'design-tokens.json'), tema: modo !== 'referencia' ? path.join(saida, 'tema.css') : null,
  fontePrincipal: tokens.identidade?.familias[0] || null, primaria: tokens.identidade?.sugestaoShadcn['--primary'] || null, escuro: temEscuro,
}, null, 2));
