// Compara a captura do original com a do clone: pixels por faixa, estrutura (caixas da árvore de acessibilidade) e texto.
import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';
import { lerArgs, exigir, numero, lista, sair, SAIDA, escreverJson, lerJson, garantirDir } from './lib/comum.mjs';

const USO = `node diff.mjs --original <captura> --clone <captura-clone> --saida <pasta diff>
  [--so slug1,slug2] [--limiar-pixel 0.08] [--limiar-estrutura 0.9] [--wireframe] [--sem-texto]
  --wireframe compara wireframe.png (modo referencia); --sem-texto não compara textos, pareia por papel e ordem,
  e ignora y e o tamanho de elementos de texto (o conteúdo tem outro comprimento de propósito).
Saída: 0 todas aprovadas · 1 alguma reprovada · 2 entrada inválida`;
const args = lerArgs();
exigir(args, ['original', 'clone', 'saida'], USO);
const dirA = path.resolve(args.original), dirB = path.resolve(args.clone);
const saida = garantirDir(path.resolve(args.saida));
const so = new Set(lista(args.so));
const limiarPixel = numero(args['limiar-pixel'], args.wireframe ? 0.2 : 0.08);
const limiarEstrutura = numero(args['limiar-estrutura'], args['sem-texto'] ? 0.8 : 0.9);
const semTexto = !!args['sem-texto'];
const arqImagem = args.wireframe ? 'wireframe.png' : 'pagina.png';
for (const d of [dirA, dirB]) if (!fs.existsSync(path.join(d, 'indice.json'))) sair(`Sem indice.json em ${d}`, SAIDA.POLITICA);

const FAIXA = 300;

function compararPng(arqA, arqB, arqDiff) {
  const a = PNG.sync.read(fs.readFileSync(arqA));
  const b = PNG.sync.read(fs.readFileSync(arqB));
  const w = Math.max(a.width, b.width), h = Math.max(a.height, b.height);
  const pad = img => {
    if (img.width === w && img.height === h) return img.data;
    const out = Buffer.alloc(w * h * 4, 0);
    for (let y = 0; y < img.height; y++) img.data.copy(out, y * w * 4, y * img.width * 4, (y + 1) * img.width * 4);
    return out;
  };
  const da = pad(a), db = pad(b);
  const diff = new PNG({ width: w, height: h });
  const total = pixelmatch(da, db, diff.data, w, h, { threshold: 0.12, includeAA: false, alpha: 0.2 });
  fs.writeFileSync(arqDiff, PNG.sync.write(diff));
  // Faixas: onde está a diferença (cor de diff do pixelmatch = vermelho puro).
  const faixas = [];
  for (let y0 = 0; y0 < h; y0 += FAIXA) {
    const y1 = Math.min(h, y0 + FAIXA);
    let n = 0;
    for (let y = y0; y < y1; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (diff.data[i] === 255 && diff.data[i + 1] === 0 && diff.data[i + 2] === 0) n++;
    }
    faixas.push({ y0, y1, pct: +(n / (w * (y1 - y0))).toFixed(4) });
  }
  return { pct: +(total / (w * h)).toFixed(4), alturaOriginal: a.height, alturaClone: b.height, largura: w, piores: faixas.filter(f => f.pct > 0.02).sort((x, y) => y.pct - x.pct).slice(0, 6) };
}

const PAPEIS = new Set(['heading', 'link', 'button', 'textbox', 'searchbox', 'combobox', 'checkbox', 'radio', 'switch', 'img', 'navigation', 'banner', 'main', 'complementary', 'contentinfo', 'table', 'tab', 'tablist', 'dialog', 'form', 'region', 'article', 'list', 'separator', 'slider', 'progressbar']);

function elementosAria(arq, largura) {
  if (!fs.existsSync(arq)) return [];
  const els = [];
  for (const linha of fs.readFileSync(arq, 'utf8').split('\n')) {
    // Nome com dois-pontos faz o YAML citar a linha inteira: - 'img "Capa: X" [box=…]'
    const m = /^\s*- '?(\w+)(?: "((?:[^"\\]|\\.)*)")?.*?\[box=(-?\d+),(-?\d+),(\d+),(\d+)\]/.exec(linha);
    if (!m || !PAPEIS.has(m[1])) continue;
    const e = { papel: m[1], nome: (m[2] || '').replace(/\s+/g, ' ').trim().slice(0, 80), x: +m[3], y: +m[4], w: +m[5], h: +m[6] };
    // Gaveta fechada fica fora da tela mas continua na árvore; o Sheet do clone nem renderiza fechado.
    if (largura && (e.x + e.w <= 0 || e.x >= largura)) continue;
    // Ícone com papel img no original vira <svg aria-hidden> no clone: sem texto, só conta imagem de verdade.
    if (semTexto && e.papel === 'img' && e.w <= 32 && e.h <= 32) continue;
    els.push(e);
  }
  return els;
}

function compararEstrutura(arqA, arqB, largura) {
  const A = elementosAria(arqA, largura), B = elementosAria(arqB, largura);
  const chave = e => (semTexto ? e.papel : `${e.papel}|${e.nome.toLowerCase()}`);
  const filaB = new Map();
  for (const e of B) { const k = chave(e); if (!filaB.has(k)) filaB.set(k, []); filaB.get(k).push(e); }
  const pares = [], faltando = [];
  // Sem texto a ordem pura desanda quando o clone tem elementos a mais: pareia pelo mesmo papel na posição
  // vertical relativa mais próxima (a página inteira estica ou encolhe com o comprimento do conteúdo).
  const altura = L => Math.max(1, ...L.map(e => e.y + e.h));
  const hA = altura(A), hB = altura(B);
  for (const e of A) {
    const cand = filaB.get(chave(e));
    if (!cand?.length) { faltando.push(e); continue; }
    let i = 0;
    if (semTexto) {
      let melhor = Infinity;
      cand.forEach((b, j) => { const d = Math.abs(e.y / hA - b.y / hB) + Math.abs(e.x - b.x) / 4000; if (d < melhor) { melhor = d; i = j; } });
      if (melhor > 0.2) { faltando.push(e); continue; }
    }
    pares.push([e, cand.splice(i, 1)[0]]);
  }
  const sobrando = [...filaB.values()].flat();
  // Sem texto (modo referencia) o conteúdo tem outro tamanho de propósito: y e a largura/altura de elementos de
  // texto não contam; valem x, a caixa dos não-textuais e a ordem vertical (inversões entram no score).
  const TEXTUAIS = new Set(['link', 'heading', 'button', 'tab', 'paragraph', 'checkbox', 'radio', 'switch', 'article', 'main', 'region', 'list', 'table', 'form', 'contentinfo']);
  const desvios = pares.map(([a, b]) => ({ a, b, dx: b.x - a.x, dy: b.y - a.y, dw: b.w - a.w, dh: b.h - a.h }))
    .map(d => ({ ...d, mag: Math.abs(d.dx) + (semTexto ? 0 : Math.abs(d.dy)) + Math.abs(d.dw) + (semTexto && TEXTUAIS.has(d.a.papel) ? 0 : Math.abs(d.dh)) }));
  // Texto de outro comprimento: centralizado alinha pelo centro, à direita pela borda direita.
  const alinhado = d => Math.abs(d.dx) <= 8 || (TEXTUAIS.has(d.a.papel) &&
    (Math.abs((d.a.x + d.a.w / 2) - (d.b.x + d.b.w / 2)) <= 8 || Math.abs((d.a.x + d.a.w) - (d.b.x + d.b.w)) <= 8));
  const noLugar = d => semTexto
    ? alinhado(d) && (TEXTUAIS.has(d.a.papel) || (Math.abs(d.dw) <= 12 && Math.abs(d.dh) <= 12)) && (!TEXTUAIS.has(d.a.papel) || d.a.papel === 'link' || d.a.papel === 'heading' || Math.abs(d.dw) <= 12)
    : Math.abs(d.dx) <= 8 && Math.abs(d.dy) <= 12 && Math.abs(d.dw) <= 12 && Math.abs(d.dh) <= 8;
  let inversoes = 0;
  if (semTexto) {
    const porY = [...desvios].sort((p, q) => p.a.y - q.a.y);
    for (let i = 1; i < porY.length; i++) if (porY[i].b.y + 4 < porY[i - 1].b.y) inversoes++;
  }
  const ok = Math.max(0, desvios.filter(noLugar).length - inversoes);
  const fmt = e => `${e.papel}${e.nome ? ` "${e.nome}"` : ''}`;
  return {
    score: A.length ? +(ok / A.length).toFixed(3) : 1,
    elementosOriginal: A.length, elementosClone: B.length, pareados: pares.length, noLugar: ok, inversoesDeOrdem: inversoes,
    faltando: faltando.slice(0, 15).map(e => `${fmt(e)} em (${e.x},${e.y}) ${e.w}x${e.h}`),
    sobrando: sobrando.slice(0, 10).map(e => `${fmt(e)} em (${e.x},${e.y}) ${e.w}x${e.h}`),
    deslocados: desvios.filter(d => d.mag > 12).sort((x, y) => y.mag - x.mag).slice(0, 15)
      .map(d => `${fmt(d.a)}: x ${d.a.x}→${d.b.x}, y ${d.a.y}→${d.b.y}, larg ${d.a.w}→${d.b.w}, alt ${d.a.h}→${d.b.h}`),
  };
}

function compararTexto(arqA, arqB) {
  const linhas = f => new Set((fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '').split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(l => l.length >= 3));
  const A = linhas(arqA), B = linhas(arqB);
  return { faltando: [...A].filter(l => !B.has(l)).slice(0, 20), sobrando: [...B].filter(l => !A.has(l)).slice(0, 12) };
}

const indA = lerJson(path.join(dirA, 'indice.json')), indB = lerJson(path.join(dirB, 'indice.json'));
if (indA.relogio && indB.relogio && indA.relogio !== indB.relogio) console.error(`Aviso: relógios diferentes (original ${indA.relogio}, clone ${indB.relogio}). Recapture o clone com --relogio ${indA.relogio}.`);
if (indA.redacao !== indB.redacao) console.error(`Aviso: redação diferente (original ${indA.redacao}, clone ${indB.redacao}): as máscaras não vão coincidir.`);

const resultado = [];
for (const [slug, info] of Object.entries(indA.rotas)) {
  if (so.size && !so.has(slug)) continue;
  for (const vp of Object.keys(info.viewports)) {
    if (!info.viewports[vp].ok) continue;
    const pa = path.join(dirA, slug, vp), pb = path.join(dirB, slug, vp);
    const r = { slug, viewport: vp };
    if (!fs.existsSync(path.join(pb, arqImagem))) {
      resultado.push({ ...r, aprovado: false, erro: `clone sem ${arqImagem} (rota não capturada ou falhou)` });
      continue;
    }
    const dirSaida = garantirDir(path.join(saida, slug, vp));
    r.pixel = compararPng(path.join(pa, arqImagem), path.join(pb, arqImagem), path.join(dirSaida, 'diff.png'));
    r.estrutura = compararEstrutura(path.join(pa, 'aria.yml'), path.join(pb, 'aria.yml'), Number(vp.split('x')[0]) || 0);
    if (!semTexto) r.texto = compararTexto(path.join(pa, 'texto.md'), path.join(pb, 'texto.md'));
    r.aprovado = r.pixel.pct <= limiarPixel && r.estrutura.score >= limiarEstrutura && (semTexto || r.texto.faltando.length <= 2);
    r.diffPng = path.join(dirSaida, 'diff.png');
    resultado.push(r);
  }
}
if (!resultado.length) sair('Nada para comparar (confira --so e se as duas capturas têm as mesmas rotas).', SAIDA.POLITICA);

escreverJson(path.join(saida, 'resultado.json'), { geradoEm: new Date().toISOString(), limiarPixel, limiarEstrutura, imagem: arqImagem, resultado });
const linha = r => r.erro
  ? `| ${r.slug} | ${r.viewport} | — | — | — | ✗ ${r.erro} |`
  : `| ${r.slug} | ${r.viewport} | ${(r.pixel.pct * 100).toFixed(1)}% | ${(r.estrutura.score * 100).toFixed(0)}% (${r.estrutura.faltando.length} faltando) | ${semTexto ? '—' : r.texto.faltando.length} | ${r.aprovado ? '✓' : '✗'} |`;
fs.writeFileSync(path.join(saida, 'RESUMO.md'), [
  `# Paridade original × clone`, '', `Limiar: pixel ≤ ${(limiarPixel * 100).toFixed(0)}% · estrutura ≥ ${(limiarEstrutura * 100).toFixed(0)}%${semTexto ? '' : ' · até 2 linhas de texto faltando'} · imagem: ${arqImagem}`, '',
  '| rota | viewport | pixels diferentes | estrutura no lugar | texto faltando | ok |', '|---|---|---|---|---|---|', ...resultado.map(linha), '',
].join('\n'));

const aprovadas = resultado.filter(r => r.aprovado).length;
console.log(JSON.stringify({
  aprovadas, total: resultado.length, resumo: path.join(saida, 'RESUMO.md'),
  rotas: resultado.map(r => ({ slug: r.slug, vp: r.viewport, aprovado: r.aprovado, pixel: r.pixel?.pct, estrutura: r.estrutura?.score, faltando: r.estrutura?.faltando.length, erro: r.erro })),
}, null, 2));
process.exit(aprovadas === resultado.length ? 0 : 1);
