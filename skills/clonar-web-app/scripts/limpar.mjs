// Apaga a sessão salva (auth.json + perfil do Chrome) de um host e, se pedido, as capturas com dados do original.
// Sem --confirmar só lista o que seria apagado.
import fs from 'node:fs';
import path from 'node:path';
import { lerArgs, sair, SAIDA, pastaPrivada } from './lib/comum.mjs';

const USO = 'node limpar.mjs --host <host> [--capturas <pasta clone-spec>] [--confirmar]';
const args = lerArgs();
if (!args.host && !args.capturas) sair(`Uso: ${USO}`, SAIDA.POLITICA);

const alvos = [];
if (typeof args.host === 'string') {
  const p = pastaPrivada(args.host);
  if (fs.existsSync(p)) alvos.push({ caminho: p, o: 'sessão e perfil de login (vale como senha)' });
}
if (typeof args.capturas === 'string') {
  const spec = path.resolve(args.capturas);
  if (!fs.existsSync(path.join(spec, 'inventario.json'))) sair(`${spec} não parece uma pasta clone-spec (sem inventario.json). Nada apagado.`, SAIDA.POLITICA);
  for (const nome of fs.readdirSync(spec)) {
    if (/^(captura.*|diff.*|pacotes|assets-originais|fonte-recuperada)$/.test(nome)) alvos.push({ caminho: path.join(spec, nome), o: 'capturas/derivados com conteúdo do original' });
  }
}

if (!alvos.length) { console.log(JSON.stringify({ ok: true, apagados: [], aviso: 'Nada a apagar.' }, null, 2)); process.exit(0); }
if (!args.confirmar) {
  console.log(JSON.stringify({ ok: true, simulacao: true, apagaria: alvos, para_apagar: 'repita com --confirmar' }, null, 2));
  process.exit(0);
}
const apagados = [];
for (const a of alvos) {
  try { fs.rmSync(a.caminho, { recursive: true, force: true, maxRetries: 3 }); apagados.push(a.caminho); }
  catch (e) { console.error(`Falhou ao apagar ${a.caminho}: ${e.message} (feche janelas do Chrome que usem o perfil)`); }
}
console.log(JSON.stringify({ ok: apagados.length === alvos.length, apagados }, null, 2));
