// Recupera o código-fonte a partir de source maps públicos. SÓ nos modos dono/cliente: em referencia seria copiar código alheio.
import fs from 'node:fs';
import path from 'node:path';
import { lerArgs, exigir, sair, SAIDA, abrirNavegador, abrirContextoSeguro, exigirAutorizacao, garantirDir } from './lib/comum.mjs';

const USO = 'node sourcemaps.mjs --url <página do app> --saida <pasta> --modo dono|cliente [--auth <auth.json>] [--incluir-node-modules]';
const args = lerArgs();
exigir(args, ['url', 'saida', 'modo'], USO);
if (!['dono', 'cliente'].includes(args.modo)) sair('sourcemaps.mjs só roda nos modos dono/cliente.', SAIDA.POLITICA);
const saida = garantirDir(path.resolve(args.saida));
exigirAutorizacao(args.modo, path.dirname(saida));
const origem = new URL(args.url).origin;

const navegador = await abrirNavegador();
const { contexto } = await abrirContextoSeguro(navegador, { storageState: typeof args.auth === 'string' ? args.auth : undefined });
const pagina = await contexto.newPage();
const scripts = new Set();
pagina.on('response', r => { if (r.request().resourceType() === 'script' && r.url().startsWith(origem)) scripts.add(r.url()); });
await pagina.goto(args.url, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => {});
await pagina.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});

const limparCaminho = s => s.replace(/^webpack:\/\/[^/]*\//, '').replace(/^(\.\.\/)+/, '').replace(/^\/+/, '').replace(/[<>:"|?*]/g, '_').split('/').filter(p => p && p !== '..' && p !== '.').join(path.sep);
let mapas = 0, arquivos = 0;
for (const src of scripts) {
  try {
    const js = await (await contexto.request.get(src)).text();
    const m = /\/\/[#@] ?sourceMappingURL=([^\s'"]+)\s*$/m.exec(js.slice(-600));
    if (!m) continue;
    const mapa = m[1].startsWith('data:')
      ? JSON.parse(Buffer.from(m[1].split(',')[1], 'base64').toString('utf8'))
      : await (await contexto.request.get(new URL(m[1], src).toString())).json();
    mapas++;
    (mapa.sources || []).forEach((s, i) => {
      const conteudo = mapa.sourcesContent?.[i];
      if (!conteudo || (!args['incluir-node-modules'] && s.includes('node_modules'))) return;
      const destino = path.join(saida, limparCaminho(s));
      if (!destino.startsWith(saida)) return;
      garantirDir(path.dirname(destino));
      fs.writeFileSync(destino, conteudo);
      arquivos++;
    });
  } catch { /* mapa inacessível ou inválido */ }
}
await navegador.close();
console.log(JSON.stringify({ ok: mapas > 0, scripts: scripts.size, mapas, arquivos, pasta: saida,
  aviso: mapas ? null : 'Nenhum source map público: o build não publica mapas (o padrão do Vite em produção).' }, null, 2));
