// Abre o Chrome COM JANELA num perfil próprio para o USUÁRIO fazer login. O assistente nunca digita senha.
// Grava a sessão (só do domínio do alvo) a cada 3 s e termina quando a janela é fechada.
import fs from 'node:fs';
import path from 'node:path';
import { lerArgs, exigir, numero, sair, SAIDA, abrirPerfilPersistente, pastaPrivada, filtrarEstado, escreverJson, garantirDir, esperar } from './lib/comum.mjs';

const USO = 'node login.mjs --url <url de login do alvo> [--auth <arquivo>] [--minutos 15]   (rode em background e espere fechar)';
const args = lerArgs();
exigir(args, ['url'], USO);
let alvo;
try { alvo = new URL(args.url); } catch { sair(`URL inválida: ${args.url}`, SAIDA.POLITICA); }
const pasta = garantirDir(pastaPrivada(alvo.hostname));
const perfil = path.join(pasta, 'perfil');
const auth = typeof args.auth === 'string' ? path.resolve(args.auth) : path.join(pasta, 'auth.json');
const prazo = Date.now() + numero(args.minutos, 15) * 60000;

// Gerenciador de senhas desligado no perfil: a senha não fica salva em disco.
const prefs = path.join(perfil, 'Default', 'Preferences');
if (!fs.existsSync(prefs)) {
  garantirDir(path.dirname(prefs));
  fs.writeFileSync(prefs, JSON.stringify({ credentials_enable_service: false, credentials_enable_autosignin: false, profile: { password_manager_enabled: false } }));
}

console.log(`Janela do navegador aberta em ${alvo.origin}.
1. Faça login normalmente (não salve a senha; não abra outros sites nesta janela).
2. Espere a tela do app carregar depois do login.
3. FECHE A JANELA. A sessão fica em ${auth} (só cookies e armazenamento de ${alvo.hostname}).`);

const contexto = await abrirPerfilPersistente(perfil, { headless: false });
const pagina = contexto.pages()[0] || await contexto.newPage();
await pagina.goto(alvo.toString(), { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});

let fechado = false;
contexto.on('close', () => { fechado = true; });
let salvos = 0, ultimo = null;
while (!fechado && Date.now() < prazo) {
  try {
    if (!contexto.pages().length) break;
    ultimo = filtrarEstado(await contexto.storageState({ indexedDB: true }), alvo.hostname);
    escreverJson(auth, ultimo);
    salvos++;
  } catch { if (fechado) break; }
  await esperar(3000);
}
if (!fechado) await contexto.close().catch(() => {});
const resumo = ultimo ? { cookies: ultimo.cookies.length, origens: ultimo.origins.length } : { cookies: 0, origens: 0 };
console.log(JSON.stringify({
  ok: salvos > 0 && (resumo.cookies + resumo.origens) > 0, auth, ...resumo,
  aviso: [
    Date.now() >= prazo ? 'Tempo esgotado: janela fechada automaticamente.' : null,
    resumo.cookies + resumo.origens === 0 ? 'Nada foi salvo: o login não aconteceu, ou o site não guarda sessão no navegador.' : null,
  ].filter(Boolean).join(' ') || null,
  lembrete: `A sessão vale como senha. Apague no fim com: node limpar.mjs --host ${alvo.hostname} --confirmar`,
}, null, 2));
