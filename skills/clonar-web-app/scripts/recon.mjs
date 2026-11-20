// Reconhecimento: descobre as rotas de um web app, detecta a stack e grava clone-spec/inventario.json.
import fs from 'node:fs';
import path from 'node:path';
import {
  lerArgs, exigir, numero, lista, sair, SAIDA, abrirNavegador, abrirContextoSeguro, detectarAntibot, exigirAutorizacao,
  ehRastreador, LINK_PERIGOSO, LINK_ARQUIVO, segmentoDinamico, slugRota, caminhoDe, escreverJson, esperar, hashCurto,
} from './lib/comum.mjs';

const USO = `node recon.mjs --url <url inicial> --saida <pasta clone-spec>
  [--modo dono|cliente|referencia] [--auth <.clone/auth.json>] [--max-paginas 40] [--profundidade 3]
  [--intervalo ms] [--max-exemplos 2] [--max-bundle 25] [--escopo /prefixo] [--max-minutos 20]
  [--permitir-post <regex>]   (só dono/cliente: libera POST de leitura que a política bloqueou)
Saída: 0 ok · 2 política · 3 anti-bot/limite de taxa (pare, não contorne) · 5 teto de tempo`;

const args = lerArgs();
exigir(args, ['url', 'saida'], USO);
const modo = args.modo || 'referencia';
if (!['dono', 'cliente', 'referencia'].includes(modo)) sair(`--modo inválido: ${modo}`, 2);
const maxPaginas = numero(args['max-paginas'], 40);
const maxProf = numero(args.profundidade, 3);
const maxExemplos = numero(args['max-exemplos'], 2);
const maxBundle = numero(args['max-bundle'], 25);
let intervalo = numero(args.intervalo, modo === 'referencia' ? 800 : 300);
const escopo = typeof args.escopo === 'string' ? args.escopo : null;
const auth = typeof args.auth === 'string' ? args.auth : null;
if (auth && !fs.existsSync(auth)) sair(`--auth não existe: ${auth}. Rode login.mjs antes.`, SAIDA.POLITICA);
const prazo = Date.now() + numero(args['max-minutos'], 20) * 60000;
const permitirPost = lista(args['permitir-post']).map(p => new RegExp(p));
if (permitirPost.length && modo === 'referencia') sair('--permitir-post só nos modos dono/cliente.', SAIDA.POLITICA);
exigirAutorizacao(modo, path.resolve(args.saida));

let inicio;
try { inicio = new URL(args.url); } catch { sair(`URL inválida: ${args.url}`, SAIDA.POLITICA); }
const origem = inicio.origin;
let antibot = null;

const RE_LOGIN = /(^|\/|#\/)(login|log-in|signin|sign-in|entrar|auth|acesso|acessar|session\/new|logon|sso)(\/|\?|$)/i;
const PARAMS_RASTREIO = /^(utm_|fbclid$|gclid$|mc_|_ga$|yclid$|msclkid$|ref$|ref_src$)/i;

// ---------- robots.txt ----------
function lerRobots(txt) {
  const grupos = [];
  const sitemaps = [];
  let atual = null, ultimoFoiAgente = false;
  for (const bruta of txt.split(/\r?\n/)) {
    const linha = bruta.replace(/#.*/, '').trim();
    const i = linha.indexOf(':');
    if (!linha || i < 0) continue;
    const campo = linha.slice(0, i).trim().toLowerCase();
    const valor = linha.slice(i + 1).trim();
    if (campo === 'sitemap') { sitemaps.push(valor); continue; }
    if (campo === 'user-agent') {
      if (!ultimoFoiAgente) { atual = { agentes: [], regras: [], atraso: null }; grupos.push(atual); }
      atual.agentes.push(valor.toLowerCase());
      ultimoFoiAgente = true;
      continue;
    }
    ultimoFoiAgente = false;
    if (!atual) continue;
    if (campo === 'allow' || campo === 'disallow') atual.regras.push({ permite: campo === 'allow', padrao: valor });
    else if (campo === 'crawl-delay') atual.atraso = Number(valor) || null;
  }
  const grupo = grupos.find(g => g.agentes.includes('*'));
  return { regras: (grupo?.regras || []).filter(r => r.padrao), atraso: grupo?.atraso || null, sitemaps };
}

function robotsPermite(robots, caminho) {
  let melhor = null;
  for (const r of robots.regras) {
    const re = new RegExp('^' + r.padrao.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$'));
    if (!re.test(caminho)) continue;
    if (!melhor || r.padrao.length > melhor.padrao.length || (r.padrao.length === melhor.padrao.length && r.permite)) melhor = r;
  }
  return !melhor || melhor.permite;
}

// ---------- estado do rastreio ----------
const rotas = [];
const naoVisitadas = [];
const contagemMotivos = {};
const linksExternos = {};
const visitadas = new Set();
const enfileiradas = [];
const impressoes = new Map();
const hostsDados = new Set();
const avisos = [];
let rotaHash = false;

function normalizar(urlStr) {
  const u = new URL(urlStr);
  for (const k of [...u.searchParams.keys()]) if (PARAMS_RASTREIO.test(k)) u.searchParams.delete(k);
  u.searchParams.sort();
  if (!(rotaHash && u.hash.startsWith('#/'))) u.hash = '';
  return u.toString();
}

function segmentosDe(urlStr) {
  const u = new URL(urlStr);
  const p = rotaHash && u.hash.startsWith('#/') ? u.hash.slice(1).split('?')[0] : u.pathname;
  return p.split('/').filter(Boolean);
}

// Conhecimento estrutural: para cada posição de um caminho, quantos valores distintos aparecem
// com os demais segmentos iguais. Irmãos variando na mesma posição = rota dinâmica.
const variacoes = new Map();
const chavePosicao = (segs, i) => `${segs.length}|${i}|${segs.map((s, j) => (j === i ? '*' : s)).join('/')}`;

function aprender(urlStr) {
  let segs;
  try { segs = segmentosDe(urlStr); } catch { return; }
  segs.forEach((s, i) => {
    const k = chavePosicao(segs, i);
    if (!variacoes.has(k)) variacoes.set(k, new Set());
    const set = variacoes.get(k);
    if (set.size < 60) set.add(s);
  });
}

function posicaoVariavel(segs, i) {
  if (segs.length === 1) return false; // páginas de primeiro nível costumam ser telas fixas
  const set = variacoes.get(chavePosicao(segs, i));
  if (!set) return false;
  const comDigito = [...set].filter(v => /\d/.test(v)).length;
  return comDigito >= 3 || set.size >= 8;
}

function templateDe(urlStr) {
  const u = new URL(urlStr);
  const segs = segmentosDe(urlStr);
  const tpl = segs.map((s, i) => {
    let d;
    try { d = decodeURIComponent(s); } catch { d = s; }
    return segmentoDinamico(d) || posicaoVariavel(segs, i) ? ':param' : s;
  });
  const chaves = [...new Set(u.searchParams.keys())].sort();
  return (rotaHash && u.hash.startsWith('#/') ? '/#/' : '/') + tpl.join('/') + (chaves.length ? '?' + chaves.join('&') : '');
}

function descartar(url, motivo, de) {
  const m = motivo.split(':')[0];
  contagemMotivos[m] = (contagemMotivos[m] || 0) + 1;
  if (naoVisitadas.length < 400) naoVisitadas.push({ caminho: caminhoDe(url), motivo, de: de ? caminhoDe(de) : null });
}

// Decide se um link entra na fila; registra o motivo quando não entra.
function avaliar(urlBruta, de, prof, robots) {
  let u;
  try { u = new URL(urlBruta, de || origem); } catch { return null; }
  if (!/^https?:$/.test(u.protocol)) return null;
  if (u.origin !== origem) { linksExternos[u.host] = (linksExternos[u.host] || 0) + 1; return null; }
  const url = normalizar(u.toString());
  if (visitadas.has(url) || enfileiradas.includes(url)) return null;
  const caminho = caminhoDe(url);
  if (LINK_PERIGOSO.test(caminho)) { descartar(url, 'link-perigoso', de); return null; }
  if (LINK_ARQUIVO.test(u.pathname)) { descartar(url, 'arquivo', de); return null; }
  if (escopo && !caminho.startsWith(escopo)) { descartar(url, 'fora-do-escopo', de); return null; }
  if (modo === 'referencia' && !robotsPermite(robots, u.pathname)) { descartar(url, 'robots', de); return null; }
  if (prof > maxProf) { descartar(url, 'profundidade', de); return null; }
  const tpl = templateDe(url);
  if (enfileiradas.filter(x => templateDe(x) === tpl).length >= maxExemplos) {
    descartar(url, `template-repetido:${tpl}`, de);
    return null;
  }
  enfileiradas.push(url);
  return { url, tpl };
}

// ---------- navegador ----------
const navegador = await abrirNavegador();
const { contexto, estado: estadoRede } = await abrirContextoSeguro(navegador, {
  viewport: { width: 1440, height: 900 }, storageState: auth || undefined, permitirPost,
});
let pagina = null;
contexto.on('page', p => { if (pagina && p !== pagina) p.close().catch(() => {}); });
pagina = await contexto.newPage();
pagina.on('dialog', d => d.dismiss().catch(() => {}));
pagina.on('request', req => {
  const t = req.resourceType();
  if (t !== 'xhr' && t !== 'fetch' && t !== 'websocket') return;
  try {
    const u = new URL(req.url());
    if (ehRastreador(req.url())) return;
    let rotulo = u.host;
    if (/\.supabase\.(co|in)$/.test(u.host)) rotulo += ' (supabase)';
    else if (/firestore\.googleapis\.com|firebaseio\.com|identitytoolkit/.test(u.host)) rotulo += ' (firebase)';
    else if (/graphql/i.test(u.pathname)) rotulo += ' (graphql)';
    hostsDados.add(rotulo);
  } catch { /* url opaca */ }
});

async function visitar(url) {
  const t0 = Date.now();
  let resp = null, erro = null;
  try { resp = await pagina.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 }); }
  catch (e) { erro = String(e.message).split('\n')[0]; }
  await pagina.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {});
  const info = await pagina.evaluate(() => {
    const texto = (document.body?.innerText || '').replace(/\s+/g, ' ').trim();
    return {
      titulo: document.title,
      links: [...document.querySelectorAll('a[href]')].map(a => a.href),
      extras: [...document.querySelectorAll('[routerlink],[data-href],[data-url]')]
        .map(e => e.getAttribute('routerlink') || e.getAttribute('data-href') || e.getAttribute('data-url')).filter(Boolean),
      texto: texto.slice(0, 1500),
      h1: [...document.querySelectorAll('h1')].map(h => h.innerText.trim()).slice(0, 3),
      temSenha: !!document.querySelector('input[type=password]'),
      hashRota: location.hash.startsWith('#/'),
      // Esqueleto do layout: conjunto de tag+classes (sem dígitos), independente de quantos itens a lista tem.
      esqueleto: [...new Set([...document.querySelectorAll('body *')].slice(0, 4000).map(e => {
        const cls = typeof e.className === 'string' ? e.className.split(/\s+/).filter(c => c && !/\d/.test(c) && !/^(active|selected|current|open|is-|has-)/.test(c)).sort().join('.') : '';
        return e.tagName.toLowerCase() + (cls ? '.' + cls : '');
      }))].slice(0, 800),
    };
  }).catch(() => ({ titulo: '', links: [], extras: [], texto: '', h1: [], temSenha: false, hashRota: false, esqueleto: [] }));
  const bloqueio = detectarAntibot(resp, info.titulo);
  if (bloqueio && !antibot) antibot = `${bloqueio} em ${caminhoDe(url)}`;
  return { status: resp?.status() ?? null, urlFinal: pagina.url(), ms: Date.now() - t0, erro, ...info };
}

const impressao = v => hashCurto(v.titulo + '|' + v.texto);

function ehPagina404(v, sonda) {
  if (v.status === 404 || v.status === 410) return true;
  if (sonda && sonda.status !== 404 && impressao(v) === sonda.impressao) return true;
  return /\b(404|not found|não encontrad|nao encontrad|page doesn.t exist)\b/i.test(v.titulo + ' ' + v.h1.join(' '));
}

function redirecionouParaLogin(pedida, v) {
  const final = new URL(v.urlFinal);
  const alvo = final.pathname + (final.hash.startsWith('#/') ? final.hash : '');
  return (RE_LOGIN.test(alvo) && !RE_LOGIN.test(caminhoDe(pedida))) || (v.temSenha && !RE_LOGIN.test(caminhoDe(pedida)));
}

// ---------- 1. robots e sitemap ----------
let robots = { regras: [], atraso: null, sitemaps: [] };
let robotsPresente = false;
try {
  const r = await contexto.request.get(origem + '/robots.txt', { timeout: 15000 });
  if (r.ok() && /text\/plain/.test(r.headers()['content-type'] || '')) {
    robots = lerRobots(await r.text());
    robotsPresente = true;
  }
} catch { /* sem robots */ }
if (modo === 'referencia' && robots.atraso) intervalo = Math.max(intervalo, robots.atraso * 1000);

const urlsSitemap = [];
async function lerSitemap(url, nivel = 0) {
  if (nivel > 1 || urlsSitemap.length > 2000) return;
  try {
    const r = await contexto.request.get(url, { timeout: 15000 });
    if (!r.ok()) return;
    const xml = await r.text();
    const locs = [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map(m => m[1].replace(/&amp;/g, '&'));
    if (/<sitemapindex/i.test(xml)) for (const filho of locs.slice(0, 5)) await lerSitemap(filho, nivel + 1);
    else urlsSitemap.push(...locs.filter(l => l.startsWith(origem)));
  } catch { /* sitemap inválido */ }
}
for (const s of robots.sitemaps.length ? robots.sitemaps.slice(0, 3) : [origem + '/sitemap.xml']) await lerSitemap(s);

// ---------- 2. impressão digital da página 404 (SPA devolve 200 para tudo) ----------
const vSonda = await visitar(`${origem}/__clone_sonda_404_${hashCurto(Date.now())}`);
const sonda = { status: vSonda.status, impressao: impressao(vSonda), titulo: vSonda.titulo };

// ---------- 3. BFS ----------
const fila = [];
const primeiro = avaliar(inicio.toString(), null, 0, robots);
if (primeiro) fila.push({ ...primeiro, prof: 0, de: null, origemRota: 'inicio' });
let deteccao = null;
let precisaLogin = false;

while (fila.length && visitadas.size < maxPaginas && !antibot && Date.now() < prazo) {
  const item = fila.shift();
  visitadas.add(item.url);
  const v = await visitar(item.url);
  if (!deteccao && !v.erro) {
    rotaHash = v.hashRota || v.links.filter(l => l.includes('#/')).length > 3;
    deteccao = await detectarStack();
  }
  const login = redirecionouParaLogin(item.url, v);
  if (login && item.prof === 0) precisaLogin = true;
  const imp = v.texto.length > 80 ? impressao(v) : null;
  if (v.erro && !v.status) descartar(item.url, 'erro: ' + v.erro, item.de);
  else if (ehPagina404(v, sonda)) descartar(item.url, 'nao-encontrada', item.de);
  else if (login) descartar(item.url, 'exige-login', item.de);
  else if (imp && impressoes.has(imp)) descartar(item.url, `conteudo-identico:${impressoes.get(imp)}`, item.de);
  else {
    const caminho = caminhoDe(item.url);
    if (imp) impressoes.set(imp, caminho);
    rotas.push({
      slug: slugRota(caminho), caminho, template: templateDe(item.url), titulo: v.titulo, h1: v.h1[0] || null,
      status: v.status, profundidade: item.prof, origem: item.origemRota, de: item.de ? caminhoDe(item.de) : null,
      redirecionouPara: normalizar(v.urlFinal) !== item.url ? caminhoDe(v.urlFinal) : null, ms: v.ms, _esq: v.esqueleto,
    });
    const links = [...v.links, ...v.extras];
    for (const link of links) { try { aprender(new URL(link, v.urlFinal).toString()); } catch { /* inválido */ } }
    for (const link of links) {
      const novo = avaliar(link, v.urlFinal, item.prof + 1, robots);
      if (novo) fila.push({ ...novo, prof: item.prof + 1, de: item.url, origemRota: 'link' });
    }
  }
  if (item.prof === 0 && urlsSitemap.length) {
    for (const s of urlsSitemap) aprender(s);
    for (const s of urlsSitemap) {
      const novo = avaliar(s, null, 1, robots);
      if (novo) fila.push({ ...novo, prof: 1, de: null, origemRota: 'sitemap' });
    }
  }
  // Fila reordenada: templates ainda não vistos primeiro (diversidade de telas antes de repetição).
  const vistos = new Set(rotas.map(r => r.template));
  fila.sort((a, b) => (vistos.has(templateDe(a.url)) ? 1 : 0) - (vistos.has(templateDe(b.url)) ? 1 : 0) || a.prof - b.prof);
  await esperar(intervalo);
}
for (const resto of fila) descartar(resto.url, 'limite-de-paginas', resto.de);

// ---------- 4. rotas escondidas nos bundles JS ----------
async function detectarStack() {
  const d = await pagina.evaluate(() => {
    const doc = document, w = window;
    const det = { framework: [], css: [], ui: [], icones: [], outros: [] };
    const raizes = [doc.body, ...doc.querySelectorAll('body > *, #root, #app, #__next, #__nuxt')];
    const temChave = (el, f) => el && Object.keys(el).some(f);
    if (raizes.some(el => temChave(el, k => k.startsWith('__reactContainer') || k.startsWith('__reactFiber') || k === '_reactRootContainer'))) det.framework.push('react');
    if (w.__NEXT_DATA__ || doc.querySelector('script[src*="/_next/"]')) det.framework.push('next');
    if (doc.querySelector('[data-v-app]') || raizes.some(el => el && (el.__vue_app__ || el.__vue__))) det.framework.push('vue');
    if (w.__NUXT__ || doc.querySelector('script[src*="/_nuxt/"]')) det.framework.push('nuxt');
    const ng = doc.querySelector('[ng-version]');
    if (ng) det.framework.push('angular ' + ng.getAttribute('ng-version'));
    if (doc.querySelector('[class*="svelte-"]')) det.framework.push('svelte');
    if (doc.querySelector('astro-island')) det.framework.push('astro');
    if (doc.querySelector('script[src*="/@vite/"], script[type=module][src*="/assets/index-"]')) det.outros.push('vite (provável)');
    if (doc.querySelector('script[src*="gpteng"], script[src*="lovable"], meta[name="generator"][content*="Lovable" i]')) det.outros.push('lovable');
    const gen = doc.querySelector('meta[name="generator"]');
    if (gen) det.outros.push('generator: ' + gen.content);
    const classes = [...doc.querySelectorAll('[class]')].slice(0, 3000).map(e => (typeof e.className === 'string' ? e.className : '')).join(' ');
    const tw = (classes.match(/\b(flex|grid|items-center|justify-between|px-\d+|py-\d+|mt-\d+|gap-\d+|text-(xs|sm|base|lg|xl|\dxl)|font-(medium|semibold|bold)|rounded(-[a-z]+)?|bg-[a-z]+-\d{2,3}|text-[a-z]+-\d{2,3}|w-full|h-\d+)\b/g) || []).length;
    if (tw > 40) det.css.push(`tailwind (${tw} classes utilitárias)`);
    if (doc.querySelector('[data-radix-collection-item], [data-radix-popper-content-wrapper], [data-state][data-orientation]')) det.ui.push('radix');
    if (doc.querySelector('[data-slot]') || getComputedStyle(doc.documentElement).getPropertyValue('--radius').trim()) det.ui.push('shadcn/ui (provável)');
    if (doc.querySelector('[class*="Mui"]')) det.ui.push('mui');
    if (doc.querySelector('[class*="chakra-"]')) det.ui.push('chakra');
    if (doc.querySelector('[class*="ant-"]')) det.ui.push('antd');
    if (doc.querySelector('link[href*="bootstrap"], script[src*="bootstrap"]') || (doc.querySelector('.row') && doc.querySelector('[class*="col-xs-"], [class*="col-sm-"], [class*="col-md-"], [class*="col-lg-"]'))) det.ui.push('bootstrap (provável)');
    if (w.jQuery) det.outros.push('jquery');
    if (!det.framework.length && !doc.querySelector('#root, #app, #__next, [data-reactroot]')) det.outros.push('HTML servido pelo servidor (nenhuma SPA detectada)');
    if (doc.querySelector('svg.lucide, svg[class*="lucide-"]')) det.icones.push('lucide');
    if (doc.querySelector('svg[data-slot="icon"], svg[aria-hidden="true"][class*="heroicon"]')) det.icones.push('heroicons (provável)');
    if (doc.querySelector('i[class*="fa-"], svg[data-prefix^="fa"]')) det.icones.push('font-awesome');
    if (doc.querySelector('.material-icons, .material-symbols-outlined')) det.icones.push('material icons');
    if (w.Lenis || doc.documentElement.classList.contains('lenis')) det.outros.push('lenis (smooth scroll)');
    if (w.gsap) det.outros.push('gsap');
    det.idioma = doc.documentElement.lang || null;
    det.scripts = [...doc.querySelectorAll('script[src]')].map(s => s.src);
    det.nextBuildId = w.__NEXT_DATA__?.buildId || null;
    return det;
  }).catch(() => null);
  return d;
}

const PADROES_ROTA = [
  /\bpath\s*:\s*["'`](\/[A-Za-z0-9_\-/:.$*[\]]*)["'`]/g,
  /createFileRoute\(\s*["'`](\/[^"'`]*)["'`]/g,
  /\b(?:to|href|url|route|link)\s*:\s*["'`](\/[A-Za-z0-9_\-/:.$[\]]*)["'`]/g,
  /\bnavigate\(\s*["'`](\/[A-Za-z0-9_\-/:.$]*)["'`]/g,
];

function normalizarCandidata(c) {
  let s = c.split('?')[0].split('#')[0];
  s = s.split('/').filter(seg => !(seg.startsWith('_') && seg.length > 1) && !/^\(.+\)$/.test(seg)).join('/');
  s = s.replace(/\/\$([A-Za-z0-9_]+)/g, '/:$1').replace(/\/\$$/, '/:resto*')
    .replace(/\[\.\.\.([^\]]+)\]/g, ':$1*').replace(/\[\[?([^\]]+)\]?\]/g, ':$1')
    .replace(/\/index$/, '').replace(/\/+$/, '') || '/';
  if (!s.startsWith('/') || s.includes('//') || s.length > 120) return null;
  if (LINK_ARQUIVO.test(s) || /^\/(api|_next|assets|static|@|node_modules|src)\b/.test(s)) return null;
  if (/[*]/.test(s.replace(/:\w+\*$/, ''))) return null;
  return s;
}

const candidatas = new Map();
const sourceMaps = [];
const scripts = (deteccao?.scripts || []).filter(s => s.startsWith(origem));
for (const src of scripts.slice(0, 25)) {
  let txt;
  try {
    const r = await contexto.request.get(src, { timeout: 20000 });
    if (!r.ok()) continue;
    txt = await r.text();
  } catch { continue; }
  for (const re of PADROES_ROTA) for (const m of txt.slice(0, 8e6).matchAll(re)) {
    const c = normalizarCandidata(m[1]);
    if (c && !candidatas.has(c)) candidatas.set(c, src.split('/').pop());
  }
  const mapa = /\/\/[#@] ?sourceMappingURL=([^\s'"]+)\s*$/m.exec(txt.slice(-600));
  if (mapa && !mapa[1].startsWith('data:')) sourceMaps.push(new URL(mapa[1], src).toString());
}
if (deteccao?.framework.includes('next')) {
  const buildId = deteccao.nextBuildId || scripts.map(s => /\/_next\/static\/([^/]+)\/_buildManifest\.js/.exec(s)?.[1]).find(Boolean);
  if (buildId) {
    try {
      const r = await contexto.request.get(`${origem}/_next/static/${buildId}/_buildManifest.js`, { timeout: 15000 });
      if (r.ok()) for (const m of (await r.text()).matchAll(/"(\/[^"]*)"\s*:/g)) {
        const c = normalizarCandidata(m[1]);
        if (c && !/^\/(_app|_error|_document|404|500)$/.test(c)) candidatas.set(c, '_buildManifest.js');
      }
    } catch { /* sem manifesto */ }
  }
}

const jaTemos = new Set(rotas.map(r => r.caminho.split('?')[0].replace(/\/+$/, '') || '/'));
let validadas = 0;
for (const [c, fonte] of candidatas) {
  if (jaTemos.has(c) || antibot) continue;
  if (Date.now() >= prazo) { naoVisitadas.push({ caminho: c, motivo: 'teto-de-tempo', de: `bundle ${fonte}` }); continue; }
  if (c.includes(':')) { naoVisitadas.push({ caminho: c, motivo: 'precisa-de-parametro', de: `bundle ${fonte}` }); continue; }
  if (validadas >= maxBundle || visitadas.size >= maxPaginas + maxBundle) { naoVisitadas.push({ caminho: c, motivo: 'limite-bundle', de: `bundle ${fonte}` }); continue; }
  const url = (rotaHash ? origem + '/#' : origem) + c;
  const novo = avaliar(url, null, 1, robots);
  if (!novo) continue;
  visitadas.add(novo.url);
  validadas++;
  const v = await visitar(novo.url);
  if (v.erro && !v.status) descartar(novo.url, 'erro: ' + v.erro, null);
  else if (ehPagina404(v, sonda)) descartar(novo.url, 'nao-encontrada', null);
  else if (redirecionouParaLogin(novo.url, v)) descartar(novo.url, 'exige-login', null);
  else rotas.push({
    slug: slugRota(caminhoDe(novo.url)), caminho: caminhoDe(novo.url), template: novo.tpl, titulo: v.titulo, h1: v.h1[0] || null,
    status: v.status, profundidade: 1, origem: `bundle (${fonte})`, de: null, redirecionouPara: null, ms: v.ms, _esq: v.esqueleto,
  });
  await esperar(intervalo);
}

// Source maps públicos: só sinalizados aqui; usar só nos modos dono/cliente (sourcemaps.mjs).
let mapasAcessiveis = 0;
for (const m of sourceMaps.slice(0, 5)) {
  try { const r = await contexto.request.head(m, { timeout: 10000 }); if (r.ok()) mapasAcessiveis++; } catch { /* inacessível */ }
}

// Tailwind: versão maior pela folha de estilo (banner ou sinais da v4), para o clone não nascer na major errada.
let tailwind = null;
const cssDaPagina = await pagina.evaluate(() => ({
  folhas: [...document.querySelectorAll('link[rel=stylesheet]')].map(l => l.href),
  inline: [...document.querySelectorAll('style')].map(s => s.textContent.slice(0, 200000)).join('\n'),
})).catch(() => ({ folhas: [], inline: '' }));
const lerTailwind = css => {
  const banner = /tailwindcss v(\d+)\.(\d+)\.(\d+)/.exec(css);
  if (banner) return { versao: banner.slice(1).join('.'), major: Number(banner[1]), sinal: 'banner' };
  if (/@layer\s+theme|@property\s+--tw-/.test(css)) return { major: 4, sinal: '@layer theme / @property --tw-*' };
  if (/--tw-border-spacing-x|--tw-ring-offset-shadow/.test(css)) return { major: 3, sinal: 'variáveis --tw-* sem @layer' };
  return null;
};
tailwind = lerTailwind(cssDaPagina.inline);
for (const href of cssDaPagina.folhas.filter(h => h.startsWith(origem)).slice(0, 4)) {
  if (tailwind) break;
  try {
    const r = await contexto.request.get(href, { timeout: 15000 });
    if (r.ok()) tailwind = lerTailwind((await r.text()).slice(0, 3e6));
  } catch { /* folha inacessível */ }
}
await navegador.close();
const tempoEsgotado = Date.now() >= prazo;

// ---------- 5. saída ----------
// Templates recalculados com o conhecimento final (no meio do rastreio ainda não se sabia o que variava).
for (const r of rotas) r.template = templateDe(origem + r.caminho);

// Grupos de layout: rotas cujo esqueleto (tags+classes) é ≥ 85% igual são a mesma tela.
const jaccard = (a, b) => {
  const A = new Set(a), B = new Set(b);
  let i = 0;
  for (const x of A) if (B.has(x)) i++;
  return i / (A.size + B.size - i || 1);
};
const gruposDeLayout = [];
for (const r of rotas) {
  const g = gruposDeLayout.find(x => jaccard(x._esq, r._esq || []) >= 0.85);
  if (g) g.membros.push(r.caminho);
  else gruposDeLayout.push({ representante: r.caminho, membros: [r.caminho], _esq: r._esq || [] });
}
gruposDeLayout.forEach((g, i) => {
  g.grupo = i + 1;
  for (const c of g.membros) rotas.find(r => r.caminho === c).grupoLayout = i + 1;
  delete g._esq;
});
for (const r of rotas) delete r._esq;

const porTemplate = {};
for (const n of naoVisitadas) {
  const m = /^template-repetido:(.+)$/.exec(n.motivo);
  if (m) porTemplate[m[1]] = (porTemplate[m[1]] || 0) + 1;
}
const gruposProvaveis = Object.entries(porTemplate).sort((a, b) => b[1] - a[1]).slice(0, 30)
  .map(([template, n]) => ({ template, exemplosCapturados: rotas.filter(r => r.template === template).map(r => r.caminho), irmaosNaoVisitados: n }));

const slugs = new Set();
for (const r of rotas) {
  let s = r.slug, i = 2;
  while (slugs.has(s)) s = `${r.slug}-${i++}`;
  r.slug = s;
  slugs.add(s);
}
if (precisaLogin) avisos.push('A URL inicial redireciona para login. Rode login.mjs e repita com --auth.');
if (rotas.length === 0) avisos.push('Nenhuma rota capturável. Veja naoVisitadas (login? anti-bot? URL errada?).');
if (antibot) avisos.push(`PARADO: ${antibot}. Não contorne (nada de trocar user-agent, stealth, proxy ou reaproveitar cookie de verificação). Saídas legítimas: o dono libera o IP ou dá um ambiente de homologação, ou o usuário fornece screenshots.`);
if (tempoEsgotado) avisos.push('Teto de tempo atingido: o inventário está incompleto (veja naoVisitadas).');
if (estadoRede.bloqueadas.length) avisos.push(`${estadoRede.bloqueadas.length} requisições de escrita/WebSocket bloqueadas durante o rastreio (lista em bloqueadas). Se a tela ficou incompleta por isso, avalie --permitir-post (só dono/cliente).`);

const motivos = contagemMotivos;
if (naoVisitadas.length >= 400) avisos.push(`Lista de não visitadas truncada em 400 itens; as contagens por motivo são completas.`);

const inventario = {
  geradoEm: new Date().toISOString(),
  origem, inicio: inicio.toString(), modo, precisaLogin,
  limites: { maxPaginas, profundidade: maxProf, intervaloMs: intervalo, maxExemplos, robotsRespeitado: modo === 'referencia' },
  deteccao: deteccao ? {
    framework: deteccao.framework, css: deteccao.css, ui: deteccao.ui, icones: deteccao.icones, outros: deteccao.outros,
    idioma: deteccao.idioma, roteamento: rotaHash ? 'hash (#/rota)' : 'history', tailwind,
    dados: [...hostsDados], sourceMapsPublicos: mapasAcessiveis > 0 ? `${mapasAcessiveis} de ${Math.min(sourceMaps.length, 5)} verificados` : 'não',
  } : null,
  sonda404: { status: sonda.status, titulo: sonda.titulo },
  robots: { presente: robotsPresente, regras: robots.regras.length, crawlDelay: robots.atraso },
  sitemap: { urls: urlsSitemap.length },
  rotas,
  gruposDeLayout,
  gruposProvaveis,
  naoVisitadasPorMotivo: motivos,
  bloqueadas: estadoRede.bloqueadas.slice(0, 100),
  antibot,
  naoVisitadas,
  linksExternos: Object.fromEntries(Object.entries(linksExternos).sort((a, b) => b[1] - a[1]).slice(0, 20)),
  avisos,
};
const saida = path.resolve(args.saida);
escreverJson(path.join(saida, 'inventario.json'), inventario);

const linhas = rotas.map(r => `| ${r.grupoLayout} | ${r.slug} | \`${r.caminho}\` | ${String(r.titulo || '').slice(0, 50).replace(/\|/g, '/')} | ${r.origem} | ${r.status ?? ''} |`);
fs.writeFileSync(path.join(saida, 'inventario.md'), [
  `# Inventário — ${origem}`, '',
  `Modo: **${modo}** · rotas: **${rotas.length}** · não visitadas: ${naoVisitadas.length} · gerado em ${inventario.geradoEm}`, '',
  inventario.deteccao ? `Stack: ${[...inventario.deteccao.framework, ...inventario.deteccao.css, ...inventario.deteccao.ui, ...inventario.deteccao.icones].join(', ') || 'não identificada'} · dados: ${inventario.deteccao.dados.join(', ') || 'nenhuma chamada XHR/fetch vista'} · roteamento: ${inventario.deteccao.roteamento}` : 'Stack: não detectada',
  '', `Grupos de layout: **${gruposDeLayout.length}** (um representante por grupo costuma bastar para especificar e construir).`,
  '', '| layout | slug | caminho | título | origem | status |', '|---|---|---|---|---|---|', ...linhas, '',
  gruposProvaveis.length ? '## Rotas dinâmicas (mesmo layout, só exemplos capturados)\n' + gruposProvaveis.map(g => `- \`${g.template}\` — capturados: ${g.exemplosCapturados.map(c => '`' + c + '`').join(', ') || 'nenhum'}; ${g.irmaosNaoVisitados} irmãos pulados`).join('\n') : '',
  '', '## Não visitadas por motivo', ...Object.entries(motivos).map(([m, n]) => `- ${m}: ${n}`),
  avisos.length ? '\n## Avisos\n' + avisos.map(a => `- ${a}`).join('\n') : '',
].join('\n'));

console.log(JSON.stringify({
  ok: !antibot, arquivo: path.join(saida, "inventario.json"), rotas: rotas.length, naoVisitadas: motivos, tailwind,
  stack: inventario.deteccao && [...inventario.deteccao.framework, ...inventario.deteccao.css, ...inventario.deteccao.ui].join(', '),
  dados: inventario.deteccao?.dados, precisaLogin, avisos,
}, null, 2));
process.exit(antibot ? SAIDA.ANTIBOT : tempoEsgotado ? SAIDA.TETO : SAIDA.OK);
