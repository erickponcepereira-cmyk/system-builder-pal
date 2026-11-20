// Portão antes de entregar: o clone não pode depender do backend nem do domínio do original
// (vira fachada do sistema alheio ou página-isca). Procura hosts do original no código do clone.
import fs from 'node:fs';
import path from 'node:path';
import { lerArgs, exigir, sair, SAIDA, lerJson, dominioRegistravel } from './lib/comum.mjs';

const USO = 'node proveniencia.mjs --app <pasta do clone> --spec <pasta clone-spec> [--permitir-backend-original]  (este último só no modo dono, a pedido explícito)';
const args = lerArgs();
exigir(args, ['app', 'spec'], USO);
const app = path.resolve(args.app), spec = path.resolve(args.spec);
const inv = path.join(spec, 'inventario.json');
if (!fs.existsSync(inv)) sair(`Sem ${inv}`, SAIDA.POLITICA);
const inventario = lerJson(inv);
if (args['permitir-backend-original'] && inventario.modo !== 'dono') sair('--permitir-backend-original só no modo dono.', SAIDA.POLITICA);

const PUBLICOS = /(^|\.)(fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com|images\.unsplash\.com|placehold\.co|picsum\.photos|github\.com|githubusercontent\.com)$/;
const proibidos = new Set([dominioRegistravel(new URL(inventario.origem).hostname)]);
const dirCaptura = path.join(spec, 'captura');
if (fs.existsSync(dirCaptura)) {
  for (const rota of fs.readdirSync(dirCaptura, { withFileTypes: true }).filter(d => d.isDirectory())) {
    for (const vp of fs.readdirSync(path.join(dirCaptura, rota.name), { withFileTypes: true }).filter(d => d.isDirectory())) {
      const arq = path.join(dirCaptura, rota.name, vp.name, 'rede.json');
      if (!fs.existsSync(arq)) continue;
      for (const e of lerJson(arq)) {
        const host = e.host.split(':')[0];
        if (!PUBLICOS.test(host)) proibidos.add(/\.supabase\.(co|in)$|firebaseio\.com$|\.firebaseapp\.com$/.test(host) ? host : dominioRegistravel(host));
      }
    }
  }
}

const IGNORAR = new Set(['node_modules', 'dist', 'build', '.git', '.next', '.vite', '.turbo', 'coverage']);
const achados = [];
const varrer = dir => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORAR.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { varrer(p); continue; }
    if (!/\.(m?[jt]sx?|json|html|css|env.*|toml|ya?ml)$/i.test(e.name) && !e.name.startsWith('.env')) continue;
    const txt = fs.readFileSync(p, 'utf8');
    txt.split('\n').forEach((linha, i) => {
      for (const h of proibidos) {
        const re = new RegExp(`(^|[^\\w.-])([\\w-]+\\.)*${h.replace(/\./g, '\\.')}(?![\\w-])`, 'i');
        if (re.test(linha)) achados.push({ arquivo: path.relative(app, p), linha: i + 1, host: h, trecho: linha.trim().slice(0, 160) });
      }
      if (/<form[^>]+action=["']https?:\/\//i.test(linha)) achados.push({ arquivo: path.relative(app, p), linha: i + 1, host: 'action externo', trecho: linha.trim().slice(0, 160) });
    });
  }
};
if (!fs.existsSync(app)) sair(`Pasta do clone não existe: ${app}`, SAIDA.POLITICA);
varrer(app);

const bloqueia = achados.length > 0 && !args['permitir-backend-original'];
console.log(JSON.stringify({ ok: !bloqueia, hostsDoOriginal: [...proibidos], achados: achados.slice(0, 40), totalAchados: achados.length,
  orientacao: bloqueia ? 'O clone referencia o original. Troque por backend próprio (Supabase novo) ou fixtures/MSW com dados sintéticos.' : null }, null, 2));
process.exit(bloqueia ? SAIDA.POLITICA : SAIDA.OK);
