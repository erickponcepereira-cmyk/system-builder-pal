// Utilitários compartilhados pelos scripts da skill clonar-web-app.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

export function lerArgs(argv = process.argv.slice(2)) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { args._.push(a); continue; }
    const eq = a.indexOf('=');
    let k, v;
    if (eq > -1) { k = a.slice(2, eq); v = a.slice(eq + 1); }
    else {
      k = a.slice(2);
      const prox = argv[i + 1];
      if (prox !== undefined && !prox.startsWith('--')) { v = prox; i++; } else v = true;
    }
    args[k] = k in args ? [].concat(args[k], v) : v;
  }
  return args;
}

export function exigir(args, nomes, uso) {
  const faltando = nomes.filter(n => args[n] === undefined || args[n] === true);
  if (faltando.length) {
    console.error(`Faltando: ${faltando.map(n => '--' + n).join(', ')}\nUso: ${uso}`);
    process.exit(2);
  }
}

export const numero = (v, padrao) => (v === undefined || v === true || Number.isNaN(Number(v)) ? padrao : Number(v));

export function lista(v) {
  if (v === undefined || v === true) return [];
  return [].concat(v).flatMap(x => String(x).split(',')).map(s => s.trim()).filter(Boolean);
}

// Códigos de saída padronizados: o agente reage ao número, sem interpretar texto.
export const SAIDA = { OK: 0, ERRO: 1, POLITICA: 2, ANTIBOT: 3, SESSAO: 4, TETO: 5 };

export function sair(msg, codigo = SAIDA.ERRO) {
  console.error(msg);
  process.exit(codigo);
}

// Sessão e perfil de login ficam fora do projeto (fora do git e do OneDrive), por host.
export function pastaPrivada(host) {
  const raiz = process.env.LOCALAPPDATA || path.join(os.homedir(), '.cache');
  return path.join(raiz, 'clonar-web-app', host.replace(/[^A-Za-z0-9.-]/g, '_'));
}

export function dominioRegistravel(host) {
  const p = host.toLowerCase().split('.');
  if (p.length >= 3 && p[p.length - 1].length === 2 && /^(com|net|org|gov|edu|co|ac|app|art|blog|eco|ind|med|adv|eng|inf|tur|ne|or|go)$/.test(p[p.length - 2])) return p.slice(-3).join('.');
  return p.slice(-2).join('.');
}

// storageState só com o que é do alvo: nada da sessão do Google/SSO de terceiros, e IndexedDB só o do Firebase Auth.
export function filtrarEstado(estado, host) {
  const dom = dominioRegistravel(host);
  const casa = h => { const x = String(h).replace(/^\./, '').toLowerCase(); return x === dom || x.endsWith('.' + dom); };
  return {
    cookies: (estado.cookies || []).filter(c => casa(c.domain)),
    origins: (estado.origins || []).filter(o => { try { return casa(new URL(o.origin).hostname); } catch { return false; } })
      .map(o => ({ ...o, indexedDB: (o.indexedDB || []).filter(db => db.name === 'firebaseLocalStorageDb') })),
  };
}

export function exigirAutorizacao(modo, dirSpec) {
  if (modo !== 'cliente') return;
  const arq = path.join(dirSpec, 'AUTORIZACAO.md');
  if (!fs.existsSync(arq)) sair(`Modo cliente exige ${arq} preenchido (quem autorizou, meio e data, hosts, ambiente, titular do código e da marca). Veja referencias/autorizacao.md da skill.`, SAIDA.POLITICA);
}

// Chrome/Edge do sistema: nada de baixar navegador. CHROME_PATH tem prioridade.
export async function abrirNavegador({ headless = true } = {}) {
  const exe = process.env.CHROME_PATH;
  if (exe) return chromium.launch({ executablePath: exe, headless });
  let erro;
  for (const channel of ['chrome', 'msedge']) {
    try { return await chromium.launch({ channel, headless }); } catch (e) { erro = e; }
  }
  sair(`Não achei Chrome nem Edge instalados (defina CHROME_PATH). Último erro: ${String(erro?.message).split('\n')[0]}`);
}

export async function abrirPerfilPersistente(dirPerfil, { headless = false } = {}) {
  const base = { headless, viewport: null, args: ['--start-maximized'] };
  const exe = process.env.CHROME_PATH;
  if (exe) return chromium.launchPersistentContext(dirPerfil, { ...base, executablePath: exe });
  let erro;
  for (const channel of ['chrome', 'msedge']) {
    try { return await chromium.launchPersistentContext(dirPerfil, { ...base, channel }); } catch (e) { erro = e; }
  }
  sair(`Não consegui abrir Chrome/Edge com perfil próprio em ${dirPerfil}. Feche outra janela que use esse perfil. Erro: ${String(erro?.message).split('\n')[0]}`);
}

// Domínios de analytics/rastreamento: bloqueados na captura (não poluir métricas do site nem vazar a visita).
const RASTREADORES = /(^|\.)(google-analytics\.com|googletagmanager\.com|analytics\.google\.com|doubleclick\.net|googleadservices\.com|facebook\.net|connect\.facebook\.com|hotjar\.com|hotjar\.io|clarity\.ms|segment\.(io|com)|mixpanel\.com|amplitude\.com|posthog\.com|fullstory\.com|intercom\.io|heap(analytics)?\.(io|com)|tiktok\.com|analytics\.tiktok\.com|snap\.licdn\.com|px\.ads\.linkedin\.com|bat\.bing\.com|plausible\.io|matomo\.cloud|sentry\.io|ingest\.sentry\.io|datadoghq\.com|newrelic\.com|nr-data\.net|logrocket\.(io|com)|mouseflow\.com|smartlook\.com|rdstation\.com\.br|d335luupugsy2\.cloudfront\.net)$/i;

export function ehRastreador(url) {
  try { return RASTREADORES.test(new URL(url).hostname); } catch { return false; }
}

export const METODOS_LEITURA = new Set(['GET', 'HEAD', 'OPTIONS']);

// Links e GETs que mudam estado: sair da sessão, apagar, cancelar, descadastrar, aceitar convite, confirmar e-mail.
export const LINK_PERIGOSO = /(log-?out|log-?off|sign-?out|\/sair\b|desconectar|encerrar-?sess|delete|excluir|apagar|remover|\bremove\b|destroy|unsubscribe|descadastr|cancel(ar)?[-_]?(assinatura|conta|plano|subscription|account|order|pedido)|revoke|revogar|reset-?password|redefinir-?senha|(invite|convite)s?\/.*(accept|aceitar)|(accept|aceitar)[-_]?(invite|convite)|confirm(ar)?[-_]?(email|e-mail|conta|account|inscricao|subscription)|verify[-_]?email|verificar[-_]?email|[?&](action|acao|op)=(delete|remove|excluir|logout|cancel))/i;

// POST só passa quando é leitura conhecida: consulta GraphQL, renovação de token e canal de leitura do Firestore.
function postEhLeitura(req, extras) {
  const url = req.url();
  if (extras.some(re => re.test(url))) return true;
  let u;
  try { u = new URL(url); } catch { return false; }
  if (/\/auth\/v1\/token$/.test(u.pathname) && u.searchParams.get('grant_type') === 'refresh_token') return true;
  if (u.hostname === 'securetoken.googleapis.com') return true;
  if (/\/google\.firestore\.v1\.Firestore\/Listen\/channel/.test(u.pathname)) return true;
  const corpo = req.postData() || '';
  if (!/graphql/i.test(u.pathname) && !/"query"\s*:/.test(corpo)) return false;
  try {
    const docs = [].concat(JSON.parse(corpo));
    return docs.every(d => typeof d.query === 'string' && !/\b(mutation|subscription)\b/.test(d.query.replace(/"(?:[^"\\]|\\.)*"/g, '').replace(/#.*$/gm, '')));
  } catch { return false; }
}

// Contexto único e seguro para recon e captura: sem service worker, sem WebSocket, sem escrita no backend.
export async function abrirContextoSeguro(navegador, opcoes = {}) {
  const { permitirPost = [], permitirWebSocket = false, ...ctxOpcoes } = opcoes;
  const contexto = await navegador.newContext({ acceptDownloads: false, serviceWorkers: 'block', ...ctxOpcoes });
  const estado = { bloqueadas: [], porPagina: new WeakMap() };
  const bloquear = (rota, motivo) => {
    if (estado.bloqueadas.length < 300) estado.bloqueadas.push(motivo);
    try {
      const p = rota.request().frame().page();
      if (!estado.porPagina.has(p)) estado.porPagina.set(p, []);
      estado.porPagina.get(p).push(motivo);
    } catch { /* requisição sem página */ }
    return rota.abort();
  };
  await contexto.route('**/*', rota => {
    const req = rota.request();
    const url = req.url();
    const m = req.method();
    if (ehRastreador(url)) return rota.abort();
    if (METODOS_LEITURA.has(m)) {
      const tipo = req.resourceType();
      if ((tipo === 'document' || tipo === 'xhr' || tipo === 'fetch') && LINK_PERIGOSO.test(url.replace(/^https?:\/\/[^/]+/, ''))) {
        return bloquear(rota, `GET perigoso ${url.split('?')[0].slice(0, 200)}`);
      }
      return rota.continue();
    }
    if (m === 'POST' && postEhLeitura(req, permitirPost)) return rota.continue();
    return bloquear(rota, `${m} ${url.split('?')[0].slice(0, 200)}`);
  });
  if (!permitirWebSocket && typeof contexto.routeWebSocket === 'function') {
    await contexto.routeWebSocket(/.*/, ws => {
      if (estado.bloqueadas.length < 300) estado.bloqueadas.push(`WebSocket ${ws.url().slice(0, 150)}`);
      ws.close();
    });
  }
  return { contexto, estado };
}

// Anti-bot e limite de taxa: parar o host, nunca contornar.
export function detectarAntibot(resp, titulo = '') {
  if (!resp) return null;
  const h = resp.headers();
  if (h['cf-mitigated'] === 'challenge') return 'desafio Cloudflare (cf-mitigated)';
  if (resp.status() === 429) return 'limite de taxa (HTTP 429)';
  if ([403, 503].includes(resp.status()) && /just a moment|attention required|captcha|verify you are human|are you a robot|access denied|cf-chl|datadome|perimeterx|incapsula/i.test(titulo)) return `bloqueio anti-bot (HTTP ${resp.status()})`;
  if (/just a moment|verify you are human|are you a robot|attention required/i.test(titulo)) return 'página de verificação anti-bot';
  return null;
}

// Texto do site que tenta instruir agentes. É sinalizado ao usuário antes de qualquer agente ler a captura.
export const PADRAO_INJECAO = /(ignore (all |the )?(previous|prior|above) instructions|ignore as instru[cç][oõ]es|desconsidere as instru|system prompt|you are (an? )?(ai|assistant|agent|language model)|voc[eê] [eé] um (assistente|agente|modelo)|<\|im_start\|>|\bassistant:|\bclaude\b|\bchatgpt\b|run (this|the following) command|execute (este|o seguinte) comando|curl\s+https?:|powershell\s+-|npx\s+[\w@-]+|npm i(nstall)?\s+[\w@-]+)/i;

// Dados pessoais reconhecíveis por formato (texto, aria e DOM saem redigidos; no screenshot vira máscara).
export const PII_FONTE = '([^@\\s]+@[^@\\s]+\\.[a-z]{2,})|(\\b\\d{3}\\.?\\d{3}\\.?\\d{3}-\\d{2}\\b)|(\\b\\d{2}\\.?\\d{3}\\.?\\d{3}\\/?\\d{4}-?\\d{2}\\b)|(\\(?\\b\\d{2}\\)?\\s?9?\\d{4}-\\d{4}\\b)|(\\b\\d{5}-\\d{3}\\b)|(\\beyJ[\\w-]{10,}\\.[\\w-]{10,}\\.[\\w-]*)|(\\b(?:\\d[ -]?){13,19}\\b)';
export const LINK_ARQUIVO = /\.(pdf|zip|rar|7z|gz|tar|csv|xlsx?|docx?|pptx?|odt|ods|exe|msi|dmg|apk|ipa|mp4|webm|mov|mp3|wav|ogg|png|jpe?g|gif|webp|avif|svg|ico|json|xml|txt|ics|vcf)(\?|#|$)/i;
export const ROTULO_PERIGOSO = /(sair|logout|log out|sign out|desconectar|excluir|apagar|deletar|delete|remover|remove|cancelar|cancel|pagar|pay|comprar|buy|checkout|finalizar|confirmar|confirm|enviar|send|submit|publicar|publish|postar|post|salvar|save|assinar|subscribe|transferir|transfer|aprovar|approve|recusar|reject|bloquear|block|arquivar|archive|resetar|reset|restaurar|restore|importar|import|sincronizar|sync)/i;

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function segmentoDinamico(seg) {
  if (!seg) return null;
  if (/^\d{4}-\d{2}(-\d{2})?$/.test(seg)) return ':data';
  if (/^\d+$/.test(seg)) return ':id';
  if (RE_UUID.test(seg)) return ':uuid';
  if (/^[0-9a-f]{16,}$/i.test(seg)) return ':hash';
  if (/^[A-Za-z0-9_]{20,}$/.test(seg) && /\d/.test(seg) && /[A-Za-z]/.test(seg)) return ':token';
  if (seg.length > 8 && /[_-]\d{2,}$/.test(seg)) return ':slug';
  return null;
}

export function templatizar(caminho) {
  return caminho.split('/').map(s => {
    let d;
    try { d = decodeURIComponent(s); } catch { d = s; }
    return segmentoDinamico(d) || s;
  }).join('/');
}

export function hashCurto(s) {
  return crypto.createHash('sha1').update(String(s)).digest('hex').slice(0, 8);
}

const RESERVADOS_WIN = /^(con|prn|aux|nul|com\d|lpt\d)$/i;

export function slugRota(caminho) {
  let s = String(caminho);
  const hashRota = s.match(/#(\/.*)$/);
  s = hashRota ? hashRota[1] : s.split('#')[0];
  const [p, q] = s.split('?');
  try { s = decodeURIComponent(p); } catch { s = p; }
  s = s.replace(/^\/+|\/+$/g, '').replace(/\.html?$/i, '');
  if (q) s += '__q-' + hashCurto(q);
  if (!s) return 'inicio';
  s = s.normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/:/g, '_').replace(/\//g, '__').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[.-]+/, '');
  if (s.length > 80) s = s.slice(0, 70) + '-' + hashCurto(s);
  if (RESERVADOS_WIN.test(s)) s = '_' + s;
  return s || 'rota-' + hashCurto(caminho);
}

// Caminho relativo à origem, preservando query e rota em hash (#/x).
export function caminhoDe(url) {
  const u = new URL(url);
  const hash = u.hash.startsWith('#/') ? u.hash : '';
  return u.pathname + u.search + hash;
}

export function juntarBase(base, caminho) {
  return new URL(caminho, base).toString();
}

export function escreverJson(arquivo, dado) {
  fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  fs.writeFileSync(arquivo, JSON.stringify(dado, null, 2));
}

export function lerJson(arquivo) {
  return JSON.parse(fs.readFileSync(arquivo, 'utf8'));
}

export function garantirDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

// Pasta .clone guarda sessão e perfil: um .gitignore próprio garante que nunca vá para o git.
export function protegerPastaClone(dir) {
  garantirDir(dir);
  const gi = path.join(dir, '.gitignore');
  if (!fs.existsSync(gi)) fs.writeFileSync(gi, '*\n');
}

export const esperar = ms => new Promise(r => setTimeout(r, ms));

// ---------- Forma de dados (sem valores) ----------

const RE_DATA = /^\d{4}-\d{2}-\d{2}([T ][\d:.]+(Z|[+-]\d{2}:?\d{2})?)?$/;
const CHAVE_ENUM = /(status|state|estado|situac|type|tipo|kind|role|papel|perfil|categor|plan|plano|nivel|level|modo|mode|fase|phase|stage|etapa|prioridade|priority|metodo|method|canal|channel|origem|source|currency|moeda|unidade|unit)/i;

export function formato(s) {
  if (s === '') return 'vazio';
  if (s.length > 2000) return 'texto(longo)';
  if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s)) return 'email';
  if (RE_UUID.test(s)) return 'uuid';
  if (RE_DATA.test(s)) return 'data';
  if (/^https?:\/\//i.test(s)) return 'url';
  if (/^eyJ[\w-]+\.[\w-]+\.[\w-]*$/.test(s)) return 'jwt';
  if (/^\d{3}\.?\d{3}\.?\d{3}-?\d{2}$/.test(s)) return 'cpf';
  if (/^\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}$/.test(s)) return 'cnpj';
  if (/^\+?[\d\s().-]{10,18}$/.test(s) && s.replace(/\D/g, '').length >= 10) return 'telefone';
  if (/^-?\d+([.,]\d+)?$/.test(s)) return 'numero-em-texto';
  if (/^(true|false)$/i.test(s)) return 'booleano-em-texto';
  if (/^#[0-9a-f]{3,8}$/i.test(s)) return 'cor';
  return s.length <= 30 ? 'texto(curto)' : s.length <= 280 ? 'texto(medio)' : 'texto(longo)';
}

function chaveSensivel(k) {
  const f = formato(k);
  return ['email', 'uuid', 'cpf', 'cnpj', 'telefone', 'jwt'].includes(f) || /^\d{4,}$/.test(k);
}

export function formaDe(v, chave = '', prof = 0) {
  if (prof > 8) return '…';
  if (v === null || v === undefined) return 'null';
  if (Array.isArray(v)) {
    if (!v.length) return { $lista: 0 };
    return { $lista: v.length, $item: mesclarFormas(v.slice(0, 8).map(x => formaDe(x, chave, prof + 1))) };
  }
  if (typeof v === 'object') {
    const chaves = Object.keys(v);
    const sensiveis = chaves.filter(chaveSensivel).length;
    if (chaves.length > 25 && sensiveis > chaves.length / 2) {
      return { $mapa: chaves.length, $valor: mesclarFormas(chaves.slice(0, 8).map(k => formaDe(v[k], '', prof + 1))) };
    }
    const o = {};
    for (const k of chaves.slice(0, 120)) o[chaveSensivel(k) ? `<${formato(k)}>` : k] = formaDe(v[k], k, prof + 1);
    return o;
  }
  if (typeof v === 'string') {
    if (CHAVE_ENUM.test(chave) && v.length <= 32 && /^[\w .:-]+$/.test(v) && formato(v).startsWith('texto')) return { $enum: [v] };
    return formato(v);
  }
  return typeof v;
}

export function mesclarFormas(formas) {
  const validas = formas.filter(f => f !== undefined);
  if (!validas.length) return 'null';
  return validas.reduce(mesclar2);
}

function mesclar2(a, b) {
  if (JSON.stringify(a) === JSON.stringify(b)) return a;
  const objA = a && typeof a === 'object', objB = b && typeof b === 'object';
  if (objA && objB && a.$enum && b.$enum) return { $enum: [...new Set([...a.$enum, ...b.$enum])].slice(0, 15) };
  if (objA && objB && '$lista' in a && '$lista' in b) {
    const item = a.$item && b.$item ? mesclar2(a.$item, b.$item) : a.$item || b.$item;
    return item ? { $lista: Math.max(a.$lista, b.$lista), $item: item } : { $lista: Math.max(a.$lista, b.$lista) };
  }
  if (objA && objB && !('$lista' in a) && !('$lista' in b) && !a.$enum && !b.$enum && !a.$mapa && !b.$mapa) {
    const o = { ...a };
    for (const [k, v] of Object.entries(b)) o[k] = k in o ? mesclar2(o[k], v) : v;
    return o;
  }
  if (a === 'null') return b;
  if (b === 'null') return a;
  const tipos = new Set([a, b].flatMap(x => (typeof x === 'string' ? x.split('|') : [JSON.stringify(x).slice(0, 60)])));
  return [...tipos].slice(0, 6).join('|');
}

const QUERY_LIVRE = new Set(['select', 'order', 'limit', 'offset', 'page', 'per_page', 'perpage', 'pagesize', 'page_size', 'size', 'sort', 'sortby', 'sort_by', 'orderby', 'order_by', 'fields', 'include', 'expand', 'embed', 'lang', 'locale', 'view', 'tab', 'columns', 'on_conflict', 'apikey_present']);
const OP_POSTGREST = /^(not\.)?(eq|neq|gt|gte|lt|lte|like|ilike|match|imatch|is|isdistinct|in|cs|cd|sl|sr|nxl|nxr|adj|ov|fts|plfts|phfts|wfts)\.(.*)$/s;

export function redigirQuery(searchParams) {
  const out = {};
  for (const [k, v] of searchParams) {
    const kl = k.toLowerCase();
    if (kl === 'apikey' || kl.includes('token') || kl.includes('key') || kl.includes('secret') || kl.includes('signature') || kl === 'sig') { out[k] = '<redigido>'; continue; }
    if (QUERY_LIVRE.has(kl)) { out[k] = v.slice(0, 400); continue; }
    const m = OP_POSTGREST.exec(v);
    out[k] = m ? `${m[1] || ''}${m[2]}.<${formato(m[3])}>` : `<${formato(v)}>`;
  }
  return out;
}

// ---------- Cores ----------

export function hexParaHsl(hex) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(hex);
  if (!m) return null;
  const [r, g, b] = m.slice(1, 4).map(x => parseInt(x, 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return { h: h * 60, s, l };
}

export const ehNeutra = hex => { const c = hexParaHsl(hex); return !c || c.s < 0.12 || c.l < 0.06 || c.l > 0.97; };

function luminancia(hex) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(hex || '');
  if (!m) return null;
  const [r, g, b] = m.slice(1, 4).map(x => { const c = parseInt(x, 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contraste(a, b) {
  const la = luminancia(a), lb = luminancia(b);
  if (la === null || lb === null) return 0;
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
