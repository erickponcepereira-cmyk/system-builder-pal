// Captura somente-leitura de cada rota × viewport: screenshots, árvore de acessibilidade com caixas,
// texto, DOM simplificado, censo de estilos, forma das chamadas de rede, assets e estados interativos.
import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import {
  lerArgs, exigir, numero, lista, sair, SAIDA, abrirNavegador, abrirContextoSeguro, detectarAntibot, exigirAutorizacao,
  filtrarEstado, ehRastreador, ROTULO_PERIGOSO, PADRAO_INJECAO, PII_FONTE, templatizar, slugRota, juntarBase,
  escreverJson, lerJson, garantirDir, esperar, formaDe, redigirQuery, hashCurto,
} from './lib/comum.mjs';

const USO = `node capturar.mjs --rotas <escopo.json|inventario.json> --saida <pasta> [--base <url>] [--auth <auth.json>]
  [--modo dono|cliente|referencia] [--viewports 1440x900,390x844] [--tema claro|escuro|ambos] [--interacoes 6]
  [--wireframe] [--concorrencia 2] [--intervalo ms] [--so slug1,slug2] [--altura-max 12000] [--mascarar "<css>"]
  [--redacao padrao|forte|nenhuma] [--relogio <ISO>|off] [--baixar-assets <pasta>] [--permitir-post <regex>]
Saída: 0 ok · 2 política · 3 anti-bot/limite de taxa (pare) · 4 sessão perdida (rode login.mjs)`;

const args = lerArgs();
exigir(args, ['rotas', 'saida'], USO);
const modo = args.modo || 'referencia';
if (!['dono', 'cliente', 'referencia'].includes(modo)) sair(`--modo inválido: ${modo}`, SAIDA.POLITICA);
const saida = garantirDir(path.resolve(args.saida));
exigirAutorizacao(modo, path.dirname(saida));
const entrada = lerJson(args.rotas);
const base = args.base || entrada.base || entrada.origem;
if (!base) sair('Sem URL base: passe --base ou use um escopo/inventário com "base"/"origem".', SAIDA.POLITICA);
const auth = typeof args.auth === 'string' ? args.auth : null;
if (auth && !fs.existsSync(auth)) sair(`--auth não existe: ${auth}`, SAIDA.POLITICA);
const so = new Set(lista(args.so));
// Capturando o clone (--base diferente da origem do escopo): rotas com caminhoClone usam esse caminho (ex.: o
// original tem /pedidos.php e o clone serve /pedidos). O slug não muda, para o diff parear original e clone.
const capturandoClone = typeof args.base === 'string' && args.base !== (entrada.base || entrada.origem);
const rotas = (entrada.rotas || []).filter(r => !so.size || so.has(r.slug))
  .map(r => ({ slug: r.slug || slugRota(r.caminho), caminho: capturandoClone && r.caminhoClone ? r.caminhoClone : r.caminho }));
if (!rotas.length) sair('Nenhuma rota para capturar (confira --rotas e --so).', SAIDA.POLITICA);

const viewports = lista(args.viewports).length ? lista(args.viewports) : ['1440x900', '390x844'];
const temas = args.tema === 'ambos' ? ['claro', 'escuro'] : [args.tema === 'escuro' ? 'escuro' : 'claro'];
const maxInteracoes = numero(args.interacoes, 0);
const concorrencia = Math.max(1, numero(args.concorrencia, 2));
const intervalo = numero(args.intervalo, modo === 'referencia' ? 600 : 250);
const minutosRota = numero(args['max-minutos-rota'], 4);
const alturaMax = numero(args['altura-max'], 12000);
const mascarar = typeof args.mascarar === 'string' ? args.mascarar : null;
const redacao = ['forte', 'nenhuma'].includes(args.redacao) ? args.redacao : 'padrao';
if (redacao === 'nenhuma' && modo !== 'dono') sair('--redacao nenhuma só no modo dono.', SAIDA.POLITICA);
const relogio = args.relogio === 'off' ? null : new Date(typeof args.relogio === 'string' ? args.relogio : Math.floor(Date.now() / 60000) * 60000);
if (relogio && Number.isNaN(relogio.getTime())) sair(`--relogio inválido: ${args.relogio}`, SAIDA.POLITICA);
const dirAssets = typeof args['baixar-assets'] === 'string' ? path.resolve(args['baixar-assets']) : null;
if (dirAssets && modo === 'referencia') sair('--baixar-assets só nos modos dono/cliente: em referencia marca e imagens são do usuário.', SAIDA.POLITICA);
const permitirPost = lista(args['permitir-post']).map(p => new RegExp(p));
if (permitirPost.length && modo === 'referencia') sair('--permitir-post só nos modos dono/cliente.', SAIDA.POLITICA);

const RE_LOGIN = /(^|\/|#\/)(login|log-in|signin|sign-in|entrar|auth|acesso|acessar|session\/new|logon|sso)(\/|\?|$)/i;
const PII_TXT = new RegExp(PII_FONTE, 'gi');
const limpar = s => (redacao === 'nenhuma' ? s : s.replace(PII_TXT, '<dado-pessoal>'));

// :not(#id) dá especificidade de ID: classe utilitária com !important (Quasar .bg-primary, .text-dark…) venceria
// um seletor * e deixaria vazar cor e texto do original no wireframe.
const ALTO = ':not(#cw-a):not(#cw-b)';
const CSS_WIREFRAME = `*${ALTO},*${ALTO}::before,*${ALTO}::after{color:transparent!important;text-shadow:none!important;
background:transparent!important;background-image:none!important;box-shadow:none!important;border-color:rgba(0,0,0,.35)!important;
outline:1px solid rgba(0,0,0,.18)!important;outline-offset:-1px!important;caret-color:transparent!important;
-webkit-text-fill-color:transparent!important}
${['img', 'svg', 'video', 'canvas', 'picture', 'iframe'].map(t => t + ALTO).join(',')}{visibility:hidden!important}
html${ALTO},body${ALTO}{background:#fff!important}`;

// ---------- funções que rodam dentro da página ----------

function prepararPagina({ redacao, fonte }) {
  if (redacao === 'nenhuma') return 0;
  const PII = new RegExp(fonte, 'i');
  let n = 0;
  if (redacao === 'forte') {
    const pseudo = s => s.replace(/[A-Za-zÀ-ÿ]/g, c => (c === c.toUpperCase() ? 'X' : 'x')).replace(/\d/g, '0');
    for (const el of document.querySelectorAll('td, [role=cell], [role=gridcell], li, [role=listitem], dd')) {
      if (el.hasAttribute('data-clone-forte')) continue;
      el.setAttribute('data-clone-forte', '');
      const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let t = w.nextNode(); t; t = w.nextNode()) if (t.textContent.trim()) { t.textContent = pseudo(t.textContent); n++; }
    }
    for (const el of document.querySelectorAll('img[src*="avatar" i], img[alt*="avatar" i], [class*="avatar" i] img')) el.setAttribute('data-clone-pii', '');
  }
  for (const el of document.querySelectorAll('body *')) {
    for (const t of el.childNodes) if (t.nodeType === 3 && PII.test(t.textContent)) { el.setAttribute('data-clone-pii', ''); n++; break; }
  }
  for (const el of document.querySelectorAll('input, textarea')) {
    if (el.type === 'password' || PII.test(el.value || '')) el.setAttribute('data-clone-pii', '');
  }
  return n;
}

function acharRolagemInterna() {
  if (document.documentElement.scrollHeight > innerHeight + 50) return null;
  let melhor = null, melhorArea = 0;
  for (const el of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(el);
    if (!/(auto|scroll)/.test(cs.overflowY) || el.scrollHeight <= el.clientHeight + 50) continue;
    const r = el.getBoundingClientRect();
    const area = r.width * r.height;
    if (area > melhorArea && area > innerWidth * innerHeight * 0.3) { melhor = el; melhorArea = area; }
  }
  if (!melhor) return null;
  melhor.setAttribute('data-clone-rolagem', '');
  return { altura: melhor.scrollHeight, visivel: melhor.clientHeight };
}

async function rolarTudo() {
  const alvo = document.querySelector('[data-clone-rolagem]');
  const max = Math.min(alvo ? alvo.scrollHeight : document.documentElement.scrollHeight, 30000);
  const passo = (alvo ? alvo.clientHeight : innerHeight) * 0.8;
  for (let y = 0; y < max; y += passo) {
    if (alvo) alvo.scrollTop = y; else window.scrollTo(0, y);
    await new Promise(r => setTimeout(r, 110));
  }
  if (alvo) alvo.scrollTop = 0; else window.scrollTo(0, 0);
  await Promise.race([
    Promise.all([...document.images].filter(i => !i.complete).map(i => new Promise(r => { i.onload = i.onerror = r; }))),
    new Promise(r => setTimeout(r, 4000)),
  ]);
  await document.fonts.ready;
}

function censo() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const cache = new Map();
  const hex = c => {
    if (!c || c === 'transparent' || c === 'rgba(0, 0, 0, 0)') return null;
    if (cache.has(c)) return cache.get(c);
    cx.clearRect(0, 0, 1, 1);
    cx.fillStyle = '#010203';
    cx.fillStyle = c;
    let v;
    if (cx.fillStyle === '#010203' && !/^#010203/i.test(c)) v = c;
    else {
      cx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = cx.getImageData(0, 0, 1, 1).data;
      v = a === 0 ? null : '#' + [r, g, b].map(x => x.toString(16).padStart(2, '0')).join('') + (a < 255 ? a.toString(16).padStart(2, '0') : '');
    }
    cache.set(c, v);
    return v;
  };
  const add = (m, k, n = 1) => { if (k !== null && k !== undefined && k !== '') m[k] = (m[k] || 0) + n; };
  const o = { fundo: {}, texto: {}, borda: {}, tipos: {}, familias: {}, raios: {}, sombras: {}, espacos: {}, gaps: {},
    larguras: {}, interativos: {}, alturasControles: {}, transicoes: {}, fundosImagem: [], fixos: [] };
  let n = 0;
  for (const el of document.querySelectorAll('body, body *')) {
    if (++n > 15000) break;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || cs.opacity === '0') continue;
    add(o.fundo, hex(cs.backgroundColor), Math.round(r.width * r.height));
    if (cs.backgroundImage !== 'none' && o.fundosImagem.length < 40) o.fundosImagem.push(cs.backgroundImage.slice(0, 300));
    let proprio = 0;
    for (const t of el.childNodes) if (t.nodeType === 3) proprio += t.textContent.trim().length;
    if (proprio) {
      const fam = cs.fontFamily.split(',')[0].replace(/["']/g, '').trim();
      add(o.texto, hex(cs.color), proprio);
      add(o.familias, fam, proprio);
      add(o.tipos, [cs.fontSize, cs.fontWeight, cs.lineHeight, cs.letterSpacing, fam, cs.textTransform].join('|'), proprio);
    }
    for (const lado of ['Top', 'Bottom', 'Left', 'Right']) {
      if (parseFloat(cs[`border${lado}Width`]) > 0 && cs[`border${lado}Style`] !== 'none') {
        add(o.borda, `${hex(cs[`border${lado}Color`])} ${cs[`border${lado}Width`]} ${cs[`border${lado}Style`]}`);
        break;
      }
    }
    if (cs.borderTopLeftRadius !== '0px') add(o.raios, cs.borderTopLeftRadius);
    if (cs.boxShadow !== 'none') add(o.sombras, cs.boxShadow.slice(0, 200));
    for (const p of ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'marginTop', 'marginBottom']) {
      if (cs[p] !== '0px' && cs[p] !== 'auto') add(o.espacos, cs[p]);
    }
    if (/flex|grid/.test(cs.display)) for (const g of [cs.rowGap, cs.columnGap]) if (g && g !== 'normal' && g !== '0px') add(o.gaps, g);
    if (cs.maxWidth !== 'none' && r.width > innerWidth * 0.4) add(o.larguras, cs.maxWidth);
    if (el.matches('button, a[href], [role=button], input:not([type=hidden]), select, textarea, [role=tab], [role=menuitem], [role=switch], [role=checkbox]')) {
      add(o.interativos, `${hex(cs.backgroundColor) || 'transparente'}|${hex(cs.color)}|${cs.borderTopLeftRadius}|${el.tagName.toLowerCase()}`);
      if (el.matches('button, input, select, [role=button]')) add(o.alturasControles, Math.round(r.height) + 'px');
    }
    if ((cs.position === 'fixed' || cs.position === 'sticky') && o.fixos.length < 15) {
      o.fixos.push({ tag: el.tagName.toLowerCase(), posicao: cs.position, top: cs.top, bottom: cs.bottom, left: cs.left,
        altura: Math.round(r.height), largura: Math.round(r.width), z: cs.zIndex, classe: String(el.className || '').slice(0, 160) });
    }
    if (cs.transitionDuration && cs.transitionDuration !== '0s') add(o.transicoes, `${cs.transitionProperty} ${cs.transitionDuration} ${cs.transitionTimingFunction}`.slice(0, 160));
  }
  const raiz = getComputedStyle(document.documentElement), corpo = getComputedStyle(document.body);
  o.pagina = {
    fundoHtml: hex(raiz.backgroundColor), fundoBody: hex(corpo.backgroundColor), corBody: hex(corpo.color),
    fonteBody: corpo.fontFamily, tamanhoBody: corpo.fontSize, alturaLinhaBody: corpo.lineHeight,
    esquemaDeCor: raiz.colorScheme, overflowHorizontal: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  };
  const variaveis = {}, breakpoints = {}, fontFaces = [], inacessiveis = [];
  const SEL_TEMA = /^(:root|html|:host|body|\.dark|\.light|\[data-theme[^\]]*\]|\[data-mode[^\]]*\]|\[data-color-scheme[^\]]*\])(\s*,\s*(:root|html|:host|body|\.dark|\.light|\[data-theme[^\]]*\]))*$/;
  const varrer = (regras, midia) => {
    for (const rg of regras) {
      if (rg.type === CSSRule.STYLE_RULE) {
        if (!SEL_TEMA.test(rg.selectorText.trim())) continue;
        const chave = (midia ? `@media ${midia} ` : '') + rg.selectorText.trim().slice(0, 80);
        const alvo = (variaveis[chave] ||= {});
        for (const p of rg.style) if (p.startsWith('--') && Object.keys(alvo).length < 400) alvo[p] = rg.style.getPropertyValue(p).trim().slice(0, 200);
      } else if (rg.type === CSSRule.MEDIA_RULE) {
        const m = rg.conditionText || rg.media.mediaText;
        for (const x of m.matchAll(/(min|max)-width:\s*([\d.]+)(px|em|rem)/g)) add(breakpoints, `${x[1]}-width: ${x[2]}${x[3]}`);
        varrer(rg.cssRules, m);
      } else if (rg.type === CSSRule.FONT_FACE_RULE) {
        if (fontFaces.length < 40) fontFaces.push({ familia: rg.style.getPropertyValue('font-family').replace(/["']/g, ''),
          peso: rg.style.getPropertyValue('font-weight'), estilo: rg.style.getPropertyValue('font-style'), src: rg.style.getPropertyValue('src').slice(0, 300) });
      } else if (rg.cssRules) varrer(rg.cssRules, midia);
    }
  };
  for (const ss of document.styleSheets) { try { varrer(ss.cssRules, null); } catch { if (ss.href) inacessiveis.push(ss.href); } }
  const fontesCarregadas = [...new Set([...document.fonts].filter(f => f.status === 'loaded').map(f => `${f.family.replace(/["']/g, '')} ${f.weight} ${f.style}`))].slice(0, 40);
  return { ...o, variaveis, breakpoints, fontFaces, fontesCarregadas, folhasInacessiveis: inacessiveis };
}

function inventarioAssets() {
  const caixa = e => { const r = e.getBoundingClientRect(); return `${Math.round(r.width)}x${Math.round(r.height)}`; };
  const nomes = (sel, re) => [...new Set([...document.querySelectorAll(sel)].map(s => re.exec(s.getAttribute('class') || '')?.[1]).filter(Boolean))].slice(0, 100);
  return {
    imagens: [...document.images].filter(i => i.getBoundingClientRect().width > 4).slice(0, 150).map(i => ({
      src: (i.currentSrc || i.src).slice(0, 500), natural: `${i.naturalWidth}x${i.naturalHeight}`, exibida: caixa(i),
      alt: (i.alt || '').slice(0, 120), objectFit: getComputedStyle(i).objectFit, carregou: i.complete && i.naturalWidth > 0,
    })),
    icones: {
      totalSvg: document.querySelectorAll('svg').length,
      lucide: nomes('svg[class*="lucide-"]', /(?:^|\s)lucide-([a-z0-9-]+)/),
      tabler: nomes('svg[class*="tabler-icon-"]', /tabler-icon-([a-z0-9-]+)/),
      fontAwesome: nomes('svg[class*="fa-"], i[class*="fa-"]', /(?:^|\s)fa-(?!solid|regular|brands|light|thin|duotone|fw|lg|xs|sm|\dx)([a-z0-9-]+)/),
      material: [...new Set([...document.querySelectorAll('.material-icons, .material-symbols-outlined, .material-symbols-rounded')].map(e => e.textContent.trim()))].slice(0, 60),
    },
    videos: [...document.querySelectorAll('video')].slice(0, 10).map(v => ({ src: (v.currentSrc || v.src || '').slice(0, 300), poster: v.poster || null, autoplay: v.autoplay, loop: v.loop, muted: v.muted })),
    meta: {
      titulo: document.title, idioma: document.documentElement.lang || null,
      descricao: document.querySelector('meta[name=description]')?.content?.slice(0, 300) || null,
      themeColor: document.querySelector('meta[name=theme-color]')?.content || null,
      favicon: document.querySelector('link[rel~=icon]')?.href || null,
      manifest: document.querySelector('link[rel=manifest]')?.href || null,
      og: Object.fromEntries([...document.querySelectorAll('meta[property^="og:"]')].slice(0, 10).map(m => [m.getAttribute('property'), (m.content || '').slice(0, 200)])),
    },
  };
}

function domSimplificado({ limite, redacao, fonte }) {
  const MANTER = /^(class|id|role|href|src|alt|type|name|placeholder|for|title|colspan|rowspan|value|disabled|checked|selected|open|tabindex|data-state|data-slot|data-orientation|data-side|data-variant|data-size|data-active|aria-[a-z-]+)$/;
  const PULAR = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'LINK', 'META']);
  const PII = new RegExp(fonte, 'gi');
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const limpar = s => (redacao === 'nenhuma' ? s : s.replace(PII, '<dado-pessoal>'));
  let tamanho = 0, cortado = false;
  const ser = (n, prof) => {
    if (tamanho > limite) { cortado = true; return ''; }
    if (n.nodeType === 3) {
      const t = n.textContent.replace(/\s+/g, ' ');
      if (!t.trim()) return '';
      const s = esc(limpar(t.length > 160 ? t.slice(0, 157) + '…' : t));
      tamanho += s.length;
      return s;
    }
    if (n.nodeType !== 1 || PULAR.has(n.tagName) || n.hasAttribute('data-clone-alvo-ignorar')) return '';
    if (getComputedStyle(n).display === 'none') return '';
    const tag = n.tagName.toLowerCase();
    const recuo = '\n' + '  '.repeat(Math.min(prof, 40));
    if (tag === 'svg') {
      const cls = n.getAttribute('class') || '';
      const m = /(?:^|\s)lucide-([a-z0-9-]+)/.exec(cls) || /tabler-icon-([a-z0-9-]+)/.exec(cls);
      const icone = m ? (cls.includes('lucide') ? 'lucide:' : 'tabler:') + m[1] : null;
      const s = icone ? `${recuo}<i icon="${icone}" class="${esc(cls)}"/>` : `${recuo}<svg${cls ? ` class="${esc(cls)}"` : ''}${n.getAttribute('viewBox') ? ` viewBox="${n.getAttribute('viewBox')}"` : ''}/>`;
      tamanho += s.length;
      return s;
    }
    let attrs = '';
    for (const a of n.attributes) {
      if (!MANTER.test(a.name)) continue;
      let v = a.value;
      if ((a.name === 'src' || a.name === 'href') && v.length > 140) v = v.slice(0, 137) + '…';
      if (a.name === 'value' && !/^(submit|button|reset|checkbox|radio)$/i.test(n.type || '')) v = v ? '<valor>' : '';
      attrs += ` ${a.name}="${esc(limpar(v)).replace(/"/g, '&quot;')}"`;
    }
    tamanho += tag.length * 2 + attrs.length + 5 + recuo.length;
    // Irmãos com a mesma forma (tag + classes): os 2 primeiros entram, o resto vira contagem.
    let filhos = '', forma = null, seguidos = 0, omitidos = 0;
    for (const c of n.childNodes) {
      if (c.nodeType === 3 && !c.textContent.trim()) continue;
      const f = c.nodeType === 1 ? c.tagName + '|' + (c.getAttribute('class') || '') : null;
      if (f && f === forma) {
        seguidos++;
        if (seguidos >= 2) { omitidos++; continue; }
      } else {
        if (omitidos) filhos += `${recuo}  <!-- +${omitidos} iguais -->`;
        forma = f; seguidos = 0; omitidos = 0;
      }
      filhos += ser(c, prof + 1);
    }
    if (omitidos) filhos += `${recuo}  <!-- +${omitidos} iguais -->`;
    return `${recuo}<${tag}${attrs}>${filhos}</${tag}>`;
  };
  return { html: ser(document.body, 0), cortado };
}

function marcarAlvos({ max, perigo }) {
  const PERIGO = new RegExp(perigo, 'i');
  const SEL = '[role=tab][aria-selected=false], [aria-expanded=false], [aria-haspopup]:not([aria-haspopup=false]), details:not([open]) > summary, button[data-state=closed]';
  const alvos = [];
  for (const el of document.querySelectorAll(SEL)) {
    if (alvos.length >= max) break;
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) continue;
    if (el.matches('[type=submit], a[href]:not([href^="#"]):not([href=""])')) continue;
    // Botão sem type dentro de formulário é submit: clicar enviaria o formulário.
    if (el.tagName === 'BUTTON' && el.closest('form') && (el.getAttribute('type') || 'submit').toLowerCase() !== 'button') continue;
    const rotulo = (el.getAttribute('aria-label') || el.innerText || el.getAttribute('title') || '').trim().replace(/\s+/g, ' ').slice(0, 60);
    if (PERIGO.test(rotulo)) continue;
    el.setAttribute('data-clone-alvo', String(alvos.length));
    alvos.push({ i: alvos.length, rotulo, tipo: el.getAttribute('role') || el.tagName.toLowerCase(), popup: el.getAttribute('aria-haspopup') || null });
  }
  return alvos;
}

// ---------- utilitários ----------

function fatiar(arqPng, dirTelas, alturaTela) {
  const png = PNG.sync.read(fs.readFileSync(arqPng));
  const total = Math.min(Math.ceil(png.height / alturaTela), 15);
  garantirDir(dirTelas);
  for (let k = 0; k < total; k++) {
    const y0 = k * alturaTela, h = Math.min(alturaTela, png.height - y0);
    const fatia = new PNG({ width: png.width, height: h });
    png.data.copy(fatia.data, 0, y0 * png.width * 4, (y0 + h) * png.width * 4);
    fs.writeFileSync(path.join(dirTelas, `${String(k + 1).padStart(2, '0')}.png`), PNG.sync.write(fatia));
  }
  return total;
}

const nomeArquivo = s => (s || 'item').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40).toLowerCase() || 'item';

function alertasDeInjecao(...textos) {
  const achados = [];
  for (const t of textos) {
    const re = new RegExp(PADRAO_INJECAO.source, 'gi');
    for (const m of t.matchAll(re)) {
      if (achados.length >= 5) break;
      achados.push(t.slice(Math.max(0, m.index - 60), m.index + m[0].length + 60).replace(/\s+/g, ' '));
    }
  }
  return achados;
}

async function lerFolhasExternas(contexto, hrefs) {
  const out = { variaveisRoot: {}, breakpoints: {} };
  for (const href of (hrefs || []).slice(0, 8)) {
    try {
      const r = await contexto.request.get(href, { timeout: 15000 });
      if (!r.ok()) continue;
      const css = await r.text();
      for (const m of css.matchAll(/:root\s*{([^}]*)}/g)) for (const v of m[1].matchAll(/(--[\w-]+)\s*:\s*([^;]+);?/g)) out.variaveisRoot[v[1]] = v[2].trim().slice(0, 200);
      for (const m of css.matchAll(/@media[^{]*\((min|max)-width:\s*([\d.]+)(px|em|rem)\)/g)) {
        const k = `${m[1]}-width: ${m[2]}${m[3]}`;
        out.breakpoints[k] = (out.breakpoints[k] || 0) + 1;
      }
    } catch { /* folha inacessível */ }
  }
  return out;
}

async function baixarAssets(contexto, assets, estilos, destino) {
  garantirDir(destino);
  const arqMapa = path.join(destino, 'mapa.json');
  const mapa = fs.existsSync(arqMapa) ? lerJson(arqMapa) : {};
  const urls = new Set([
    ...assets.imagens.map(i => i.src),
    ...(estilos.fundosImagem || []).flatMap(b => [...b.matchAll(/url\(["']?([^"')]+)["']?\)/g)].map(m => m[1])),
    ...(estilos.fontFaces || []).flatMap(f => [...f.src.matchAll(/url\(["']?([^"')]+)["']?\)/g)].map(m => m[1])),
    assets.meta.favicon,
  ].filter(u => u && /^https?:/.test(u)));
  const EXT = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'image/avif': '.avif', 'image/gif': '.gif', 'image/svg+xml': '.svg',
    'image/x-icon': '.ico', 'image/vnd.microsoft.icon': '.ico', 'font/woff2': '.woff2', 'font/woff': '.woff', 'font/ttf': '.ttf', 'font/otf': '.otf' };
  let n = 0;
  for (const u of urls) {
    if (mapa[u] || n >= 200) continue;
    try {
      const r = await contexto.request.get(u, { timeout: 20000 });
      if (!r.ok()) continue;
      const corpo = await r.body();
      if (corpo.length > 15e6) continue;
      const ct = (r.headers()['content-type'] || '').split(';')[0];
      const { pathname } = new URL(u);
      const nome = `${hashCurto(u)}-${nomeArquivo(path.basename(pathname, path.extname(pathname)))}${EXT[ct] || path.extname(pathname) || '.bin'}`;
      fs.writeFileSync(path.join(destino, nome), corpo);
      mapa[u] = { arquivo: nome, tipo: ct, bytes: corpo.length };
      n++;
    } catch { /* asset inacessível */ }
  }
  escreverJson(arqMapa, mapa);
  return n;
}

// ---------- captura de uma rota dentro de um contexto (viewport × tema) ----------

let abortar = null;

async function capturar(contexto, estadoRede, rota, combo, ref = {}) {
  const { largura, altura, movel, nomeVp, tema } = combo;
  const dir = garantirDir(path.join(saida, rota.slug, nomeVp));
  const url = juntarBase(base, rota.caminho);
  const rede = new Map();
  const consoleErros = [];
  const falhas = [];
  const meta = { slug: rota.slug, caminho: rota.caminho, url, viewport: nomeVp, tema, inicio: new Date().toISOString() };
  const pagina = await contexto.newPage();
  ref.pagina = pagina;
  pagina.on('dialog', d => d.dismiss().catch(() => {}));
  pagina.on('console', m => { if (m.type() === 'error' && consoleErros.length < 30) consoleErros.push(limpar(m.text().slice(0, 300))); });
  pagina.on('requestfailed', req => { if (!ehRastreador(req.url()) && falhas.length < 40) falhas.push(`${req.method()} ${req.url().split('?')[0].slice(0, 200)} — ${req.failure()?.errorText}`); });
  pagina.on('response', async resp => {
    const req = resp.request();
    const tipo = req.resourceType();
    if ((tipo !== 'xhr' && tipo !== 'fetch') || ehRastreador(req.url())) return;
    let u;
    try { u = new URL(req.url()); } catch { return; }
    const chave = `${req.method()} ${u.host}${templatizar(u.pathname)} ${[...new Set(u.searchParams.keys())].sort().join(',')}`;
    const ct = (resp.headers()['content-type'] || '').split(';')[0];
    const e = rede.get(chave) || { metodo: req.method(), host: u.host, caminho: templatizar(u.pathname), query: redigirQuery(u.searchParams), status: [], tipo: ct, vezes: 0 };
    rede.set(chave, e);
    e.vezes++;
    if (!e.status.includes(resp.status())) e.status.push(resp.status());
    if (/\/rest\/v1\//.test(u.pathname)) e.supabase = { tabela: u.pathname.split('/rest/v1/')[1], select: u.searchParams.get('select') };
    const post = req.postData();
    if (post && !e.corpo) {
      try {
        const j = JSON.parse(post);
        e.corpo = typeof j.query === 'string'
          ? { graphql: { operacao: j.operationName || null, query: j.query.replace(/"(?:[^"\\]|\\.)*"/g, '"<texto>"').slice(0, 4000), variaveis: formaDe(j.variables || {}) } }
          : formaDe(j);
      } catch { e.corpo = `<${post.length} bytes, não JSON>`; }
    }
    if (/json/.test(ct) && !e.resposta) { try { e.resposta = formaDe(await resp.json()); } catch { /* corpo indisponível */ } }
  });
  if (relogio) await pagina.clock.setFixedTime(relogio).catch(() => {});

  const navegar = async () => {
    let resp = null;
    try { resp = await pagina.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 }); }
    catch (e) { meta.erro = String(e.message).split('\n')[0]; }
    await pagina.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
    return resp;
  };
  const prep = () => pagina.evaluate(prepararPagina, { redacao, fonte: PII_FONTE });

  try {
    const resp = await navegar();
    meta.status = resp?.status() ?? null;
    meta.urlFinal = pagina.url();
    meta.titulo = await pagina.title().catch(() => '');
    const bloqueio = detectarAntibot(resp, meta.titulo);
    if (bloqueio) {
      abortar = { codigo: SAIDA.ANTIBOT, msg: `${bloqueio} em ${rota.caminho}. Pare: nada de trocar user-agent, stealth, proxy ou reaproveitar cookie de verificação. Saídas: o dono libera o IP/homologação, ou o usuário fornece screenshots.` };
      meta.erro = bloqueio;
      return meta;
    }
    const final = new URL(meta.urlFinal);
    const temSenha = await pagina.locator('input[type=password]').count().catch(() => 0);
    if ((RE_LOGIN.test(final.pathname + final.hash) || temSenha) && !RE_LOGIN.test(rota.caminho)) {
      meta.exigeLogin = true;
      if (auth) abortar = { codigo: SAIDA.SESSAO, msg: `Sessão perdida: ${rota.caminho} caiu em ${final.pathname}. Rode login.mjs de novo e repita só as rotas que faltam (--so).` };
      return meta;
    }
    meta.rolagemInterna = await pagina.evaluate(acharRolagemInterna);
    await pagina.evaluate(rolarTudo).catch(() => {});
    await pagina.waitForLoadState('networkidle', { timeout: 4000 }).catch(() => {});
    meta.pii = await prep();

    const mascaras = [pagina.locator('[data-clone-pii]')];
    if (mascarar) mascaras.push(pagina.locator(mascarar));
    const foto = { animations: 'disabled', caret: 'hide', mask: mascaras, maskColor: '#FF00FF' };
    const arqPagina = path.join(dir, 'pagina.png');
    if (meta.rolagemInterna) {
      await pagina.screenshot({ ...foto, path: arqPagina });
      const telas = garantirDir(path.join(dir, 'telas'));
      const passos = Math.min(Math.ceil(meta.rolagemInterna.altura / meta.rolagemInterna.visivel), 15);
      for (let k = 0; k < passos; k++) {
        await pagina.evaluate(y => { document.querySelector('[data-clone-rolagem]').scrollTop = y; }, k * meta.rolagemInterna.visivel);
        await esperar(150);
        await pagina.screenshot({ ...foto, path: path.join(telas, `${String(k + 1).padStart(2, '0')}.png`) });
      }
      await pagina.evaluate(() => { document.querySelector('[data-clone-rolagem]').scrollTop = 0; });
      meta.telas = passos;
      meta.altura = meta.rolagemInterna.altura;
    } else {
      const alturaDoc = await pagina.evaluate(() => document.documentElement.scrollHeight);
      await pagina.screenshot({ ...foto, path: arqPagina, fullPage: true, clip: { x: 0, y: 0, width: largura, height: Math.min(alturaDoc, alturaMax) } });
      meta.telas = fatiar(arqPagina, path.join(dir, 'telas'), altura);
      meta.altura = alturaDoc;
      if (alturaDoc > alturaMax) meta.cortadaEm = alturaMax;
    }

    const aria = limpar(await pagina.locator('body').ariaSnapshot({ boxes: true, timeout: 20000 }).catch(e => `# falhou: ${String(e.message).split('\n')[0]}`));
    fs.writeFileSync(path.join(dir, 'aria.yml'), aria.slice(0, 400000));
    const texto = limpar(await pagina.evaluate(() => document.body.innerText).catch(() => ''));
    fs.writeFileSync(path.join(dir, 'texto.md'), texto.slice(0, 150000));
    meta.alertasInjecao = alertasDeInjecao(texto, aria);
    const dom = await pagina.evaluate(domSimplificado, { limite: 300000, redacao, fonte: PII_FONTE }).catch(e => ({ html: `<!-- falhou: ${e.message} -->`, cortado: false }));
    fs.writeFileSync(path.join(dir, 'dom.html'), (dom.cortado ? '<!-- DOM cortado por tamanho -->\n' : '') + dom.html);
    const estilos = await pagina.evaluate(censo);
    estilos.folhasExternas = await lerFolhasExternas(contexto, estilos.folhasInacessiveis);
    escreverJson(path.join(dir, 'estilos.json'), estilos);
    const assets = await pagina.evaluate(inventarioAssets);
    escreverJson(path.join(dir, 'assets.json'), assets);
    meta.overflowHorizontal = estilos.pagina.overflowHorizontal;

    if (args.wireframe) {
      const tag = await pagina.addStyleTag({ content: CSS_WIREFRAME });
      await esperar(100);
      const arq = path.join(dir, 'wireframe.png');
      if (meta.rolagemInterna) await pagina.screenshot({ animations: 'disabled', caret: 'hide', path: arq });
      else await pagina.screenshot({ animations: 'disabled', caret: 'hide', path: arq, fullPage: true, clip: { x: 0, y: 0, width: largura, height: Math.min(meta.altura, alturaMax) } });
      await tag.evaluate(t => t.remove());
    }
    if (dirAssets && !movel) meta.assetsBaixados = await baixarAssets(contexto, assets, estilos, dirAssets);

    const nInteracoes = movel ? Math.min(maxInteracoes, 3) : maxInteracoes;
    if (nInteracoes > 0) {
      const registros = [];
      const alvos = await pagina.evaluate(marcarAlvos, { max: nInteracoes, perigo: ROTULO_PERIGOSO.source });
      const dirInt = alvos.length ? garantirDir(path.join(dir, 'interacoes')) : null;
      for (const alvo of alvos) {
        if (abortar) break;
        await navegar();
        await prep();
        await pagina.evaluate(marcarAlvos, { max: nInteracoes, perigo: ROTULO_PERIGOSO.source });
        const antes = pagina.url();
        const reg = { ...alvo, arquivo: null };
        try {
          await pagina.locator(`[data-clone-alvo="${alvo.i}"]`).click({ timeout: 4000 });
          await esperar(700);
          await pagina.waitForLoadState('networkidle', { timeout: 2500 }).catch(() => {});
          await prep();
          reg.navegouPara = pagina.url() !== antes ? pagina.url() : null;
          const arq = `${String(alvo.i + 1).padStart(2, '0')}-${nomeArquivo(alvo.rotulo || alvo.tipo)}.png`;
          await pagina.screenshot({ ...foto, mask: [pagina.locator('[data-clone-pii]')], path: path.join(dirInt, arq) });
          reg.arquivo = `interacoes/${arq}`;
          const aberto = pagina.locator('[role=dialog], [role=menu], [role=listbox], [role=tabpanel]').last();
          if (await aberto.count()) reg.aria = limpar(await aberto.ariaSnapshot({ timeout: 5000 }).catch(() => '')).slice(0, 20000);
        } catch (e) { reg.erro = String(e.message).split('\n')[0]; }
        registros.push(reg);
        await esperar(intervalo);
      }
      escreverJson(path.join(dir, 'interacoes.json'), registros);
      meta.interacoes = registros.length;
    }
  } catch (e) {
    meta.erro = String(e.message).split('\n')[0];
  } finally {
    const bloqueadas = estadoRede.porPagina.get(pagina) || [];
    escreverJson(path.join(dir, 'rede.json'), [...rede.values()]);
    escreverJson(path.join(dir, 'console.json'), { erros: consoleErros, falhas, bloqueadas });
    meta.fim = new Date().toISOString();
    meta.bloqueadas = bloqueadas.length;
    escreverJson(path.join(dir, 'meta.json'), meta);
    await pagina.close().catch(() => {});
  }
  return meta;
}

// ---------- execução: um contexto por viewport × tema, rotas em paralelo dentro dele ----------
const navegador = await abrirNavegador();
const versaoChrome = navegador.version().split('.')[0] + '.0.0.0';
const resultados = [];
const host = new URL(base).hostname;

for (const vp of viewports) {
  for (const tema of temas) {
    if (abortar) break;
    const [largura, altura] = vp.split('x').map(Number);
    if (!largura || !altura) sair(`Viewport inválida: ${vp} (use LxA, ex.: 1440x900)`, SAIDA.POLITICA);
    const movel = largura < 768;
    const combo = { largura, altura, movel, tema, nomeVp: vp + (tema === 'escuro' ? '-escuro' : '') };
    const { contexto, estado } = await abrirContextoSeguro(navegador, {
      viewport: { width: largura, height: altura }, deviceScaleFactor: 1, isMobile: movel, hasTouch: movel,
      userAgent: movel ? `Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${versaoChrome} Mobile Safari/537.36` : undefined,
      colorScheme: tema === 'escuro' ? 'dark' : 'light', reducedMotion: 'reduce',
      storageState: auth || undefined, permitirPost,
    });
    const fila = [...rotas];
    const trabalhador = async () => {
      while (fila.length && !abortar) {
        const rota = fila.shift();
        // Vigia: page.evaluate não tem timeout; app com a thread principal presa (ex.: laço de reconexão de
        // WebSocket bloqueado) travaria a captura inteira. Estourou, registra falha e segue.
        const ref = {};
        let vigia;
        const m = await Promise.race([
          capturar(contexto, estado, rota, combo, ref),
          new Promise(r => { vigia = setTimeout(() => r({ slug: rota.slug, caminho: rota.caminho, viewport: combo.nomeVp, erro: `tempo esgotado (${minutosRota} min por rota)` }), minutosRota * 60000); }),
        ]);
        clearTimeout(vigia);
        if (m.erro?.startsWith('tempo esgotado')) await ref.pagina?.close().catch(() => {});
        resultados.push(m);
        console.error(`${m.erro ? '✗' : '✓'} ${rota.slug} ${m.viewport}${m.erro ? ' — ' + m.erro : ''}${m.exigeLogin ? ' — exige login' : ''}`);
        await esperar(intervalo);
      }
    };
    await Promise.all(Array.from({ length: Math.min(concorrencia, fila.length) }, trabalhador));
    // Tokens renovados durante a captura voltam para o arquivo: o próximo contexto não reusa um refresh token já gasto.
    if (auth && !abortar) {
      try { escreverJson(auth, filtrarEstado(await contexto.storageState({ indexedDB: true }), host)); } catch { /* contexto fechado */ }
    }
    await contexto.close().catch(() => {});
  }
}
await navegador.close();

const arqIndice = path.join(saida, 'indice.json');
const anterior = fs.existsSync(arqIndice) ? lerJson(arqIndice) : { rotas: {} };
for (const m of resultados) {
  const r = (anterior.rotas[m.slug] ||= { caminho: m.caminho, viewports: {} });
  r.viewports[m.viewport] = {
    ok: !m.erro && !m.exigeLogin, status: m.status, titulo: m.titulo, altura: m.altura, telas: m.telas,
    rolagemInterna: !!m.rolagemInterna, overflowHorizontal: m.overflowHorizontal, interacoes: m.interacoes || 0,
    bloqueadas: m.bloqueadas, pii: m.pii || 0, alertasInjecao: m.alertasInjecao?.length || 0,
    erro: m.erro || (m.exigeLogin ? 'exige login' : null),
  };
}
const alertas = resultados.flatMap(m => (m.alertasInjecao || []).map(a => `${m.slug} ${m.viewport}: ${a}`));
escreverJson(arqIndice, { ...anterior, geradoEm: new Date().toISOString(), base, modo, redacao, relogio: relogio?.toISOString() || null, viewports, temas, alertasInjecao: alertas.slice(0, 30) });

const falhas = resultados.filter(m => m.erro || m.exigeLogin);
console.log(JSON.stringify({
  ok: !abortar, capturas: resultados.length, falhas: falhas.map(m => `${m.slug} ${m.viewport}: ${m.erro || 'exige login'}`),
  alertasInjecao: alertas.length, relogio: relogio?.toISOString() || null, indice: arqIndice, aviso: abortar?.msg,
}, null, 2));
process.exit(abortar ? abortar.codigo : SAIDA.OK);
