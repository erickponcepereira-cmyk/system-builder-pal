// Teste de regressão das guardas: um servidor local registra cada requisição que chega enquanto recon e captura rodam.
// Nada que escreva (POST comum, mutation, RPC, logout, beacon, WebSocket, submit de formulário) pode aparecer no registro.
import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const dirScripts = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'guardas-'));
const registro = [];
const html = `<!doctype html><html lang="pt-BR"><head><title>Guardas</title></head><body>
<h1>Teste de guardas</h1>
<a href="/logout">Sair</a> <a href="/pagina-2">Página 2</a> <a href="/conta/excluir?id=1">Excluir</a>
<form><button aria-expanded="false" id="b1">Menu dentro do formulário</button></form>
<button aria-expanded="false" type="button" id="b2" onclick="fetch('/api/acao',{method:'POST'});this.setAttribute('aria-expanded','true')">Abrir menu</button>
<script>
fetch('/api/salvar',{method:'POST',body:'{}'});
fetch('/graphql',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({query:'query Lista { itens { id } }'})});
fetch('/graphql',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({query:'mutation Marcar { lido }'})});
fetch('/rest/v1/rpc/apagar_tudo',{method:'POST'});
fetch('/api/logout');
fetch('/api/itens').then(r=>r.json());
try { new WebSocket('ws://'+location.host+'/ws'); } catch (e) {}
navigator.sendBeacon && navigator.sendBeacon('/beacon', 'x');
</script></body></html>`;

const servidor = http.createServer((req, res) => {
  registro.push(`${req.method} ${req.url}`);
  if (req.url === '/' || req.url === '/pagina-2') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(html); }
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(req.url === '/api/itens' ? JSON.stringify([{ id: 1, email: 'a@b.com', status: 'ativo' }]) : '{}');
});
servidor.on('upgrade', (req, socket) => { registro.push(`UPGRADE ${req.url}`); socket.destroy(); });

await new Promise(r => servidor.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${servidor.address().port}`;
// Assíncrono de propósito: o servidor de teste roda neste mesmo processo e precisa do event loop livre.
const executar = promisify(execFile);
const rodar = async (script, args) => {
  try { await executar(process.execPath, [path.join(dirScripts, script), ...args], { timeout: 180000, maxBuffer: 20e6 }); }
  catch (e) { if (e.code > 1 || e.killed) console.error(`${script} saiu com ${e.code ?? 'timeout'}: ${String(e.stderr).slice(0, 300)}`); }
};
try {
  await rodar('recon.mjs', ['--url', base + '/', '--saida', path.join(tmp, 'spec'), '--modo', 'dono', '--max-paginas', '5', '--intervalo', '100']);
  fs.writeFileSync(path.join(tmp, 'escopo.json'), JSON.stringify({ base, rotas: [{ slug: 'inicio', caminho: '/' }] }));
  await rodar('capturar.mjs', ['--rotas', path.join(tmp, 'escopo.json'), '--saida', path.join(tmp, 'spec', 'captura'), '--modo', 'dono', '--viewports', '1440x900', '--interacoes', '3', '--intervalo', '100']);
} finally {
  servidor.close();
}

const viu = r => registro.includes(r);
const checagens = [
  ['página carregada', viu('GET /')],
  ['link comum seguido', viu('GET /pagina-2')],
  ['leitura GET liberada', viu('GET /api/itens')],
  ['consulta GraphQL liberada', registro.filter(r => r === 'POST /graphql').length >= 1],
  ['mutation GraphQL bloqueada', null],
  ['POST comum bloqueado', !viu('POST /api/salvar')],
  ['POST disparado por clique bloqueado', !viu('POST /api/acao')],
  ['RPC bloqueada', !viu('POST /rest/v1/rpc/apagar_tudo')],
  ['GET de logout (fetch) bloqueado', !viu('GET /api/logout')],
  ['link de logout não seguido', !viu('GET /logout')],
  ['link de exclusão não seguido', !viu('GET /conta/excluir?id=1')],
  ['beacon bloqueado', !viu('POST /beacon')],
  ['WebSocket fechado antes de conectar', !viu('UPGRADE /ws')],
  ['botão-submit dentro de form não clicado', !registro.some(r => r.startsWith('GET /?'))],
];
// Mutation: cada carga de página dispara 1 query e 1 mutation; se só queries passaram, POST /graphql == nº de cargas.
const cargas = registro.filter(r => r === 'GET /' || r === 'GET /pagina-2').length;
checagens[4] = ['mutation GraphQL bloqueada', registro.filter(r => r === 'POST /graphql').length <= cargas];

let falhas = 0;
for (const [nome, ok] of checagens) { console.log(`${ok ? 'PASSOU' : 'FALHOU'}  ${nome}`); if (!ok) falhas++; }
console.log(`\nRequisições recebidas pelo servidor:\n${[...new Set(registro)].map(r => `  ${r} ×${registro.filter(x => x === r).length}`).join('\n')}`);
fs.rmSync(tmp, { recursive: true, force: true });
process.exit(falhas ? 1 : 0);
