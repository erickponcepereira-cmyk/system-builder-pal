// Diagnóstico rápido injetado na SKILL.md ao carregar: dependências, navegador e sessões de login esquecidas.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const deps = fs.existsSync(path.join(dir, 'node_modules', 'playwright-core'));
const candidatos = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe'),
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/microsoft-edge',
].filter(Boolean);
const navegador = candidatos.find(c => fs.existsSync(c));
const raiz = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), '.cache'), 'clonar-web-app');
const sessoes = fs.existsSync(raiz) ? fs.readdirSync(raiz) : [];
console.log(`Node ${process.version} · dependências ${deps ? 'instaladas' : `FALTAM: rode npm install --prefix "${dir}"`} · navegador ${navegador ? path.basename(navegador) : 'NÃO ENCONTRADO (instale Chrome/Edge ou defina CHROME_PATH)'} · ${sessoes.length ? `sessões de login salvas (valem como senha, apague ao terminar): ${sessoes.join(', ')}` : 'nenhuma sessão de login salva'}`);
