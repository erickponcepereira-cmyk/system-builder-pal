-- Conector de WhatsApp 1.05.04: os dois conectores do mesmo PC param de se
-- derrubar, e a Jessica volta sem ninguem no PC.
--
-- Em 15/12/2026 os conectores da Estacao (C:\fitmind-conector) e da Jessica
-- (C:\fitmind-conector2) foram reiniciados juntos para carregar a 1.05.03. Os
-- dois abrem o painel local na 3100: a Estacao ganhou a porta e o da Jessica
-- caia ao abrir -- erro de porta sem tratamento derruba o processo -- e o
-- lancador o reabria para cair de novo.
--
-- 1. Porta ocupada: o painel vai para a seguinte, sem derrubar o conector.
-- 2. A vigia da Estacao acha a Jessica tambem em C:\fitmind-conector2 (a pasta
--    do PC trocado em 26/11) e deixa la o conector.mjs desta versao quando o
--    dela e mais velho: o proximo reinicio do lancador ja sobe corrigido.
-- 3. A primeira busca por atualizacao sai 1 minuto depois de abrir, nao 10.
-- 4. Falha ao gravar a atualizacao vira linha de erro, sem derrubar o processo.
--
-- Montada sobre a 1.05.03 publicada; so entra se o resultado for o arquivo
-- testado (md5 ffdc5e9d...). Testado antes: dois conectores na mesma maquina
-- sem PORT ficam de pe em 3100 e 3101; a vigia acha a pasta numa subpasta,
-- copia so quando o dela e mais velho e nao copia de novo.

INSERT INTO public.conector_versoes (versao, arquivos, notas)
SELECT '1.05.04', q.arquivos || jsonb_build_object('conector.mjs', q.novo),
       'Painel vai para a proxima porta quando a dele esta ocupada (dois conectores no mesmo PC derrubavam um ao outro); a vigia acha a Jessica tambem em C:\fitmind-conector2 e deixa la o codigo novo quando o dela e mais velho; primeira busca por atualizacao 1 minuto depois de abrir; falha ao gravar atualizacao nao derruba o conector.'
  FROM (SELECT v.arquivos, replace(replace(replace(replace(replace(replace(replace(replace(v.arquivos->>'conector.mjs',
$p0$const VERSAO = '1.05.03';$p0$,
$p0$const VERSAO = '1.05.04';$p0$),
$p1$const PORTA = Number(process.env.PORT || 3100);$p1$,
$p1$let PORTA = Number(process.env.PORT || 3100);$p1$),
$p2$  let mudou = 0;
  const ignorados = [];
  for (const [rel, conteudo] of Object.entries(r.arquivos)) {
    if (!ARQUIVOS_DA_ATUALIZACAO.has(rel) || typeof conteudo !== 'string') {
      ignorados.push(rel);
      continue;
    }
    const destino = join(AQUI, rel);
    // Nao reescreve o que ja esta igual: evita reinicio a toa.
    try {
      if (existsSync(destino) && await readFile(destino, 'utf8') === conteudo) continue;
    } catch { /* ilegivel: sobrescreve */ }

    // .tmp e rename: queda de energia no meio nao deixa arquivo pela metade.
    const tmp = `${destino}.tmp`;
    await writeFile(tmp, conteudo, 'utf8');
    await rename(tmp, destino);
    mudou += 1;
  }
$p2$,
$p2$  let mudou = 0;
  const ignorados = [];
  // Falha ao gravar (antivirus, pasta protegida) vira linha de erro no log em
  // vez de derrubar o conector -- sem isto a rejeicao nao tratada matava o
  // processo a cada 10 minutos, sem dizer por que.
  try {
    for (const [rel, conteudo] of Object.entries(r.arquivos)) {
      if (!ARQUIVOS_DA_ATUALIZACAO.has(rel) || typeof conteudo !== 'string') {
        ignorados.push(rel);
        continue;
      }
      const destino = join(AQUI, rel);
      // Nao reescreve o que ja esta igual: evita reinicio a toa.
      try {
        if (existsSync(destino) && await readFile(destino, 'utf8') === conteudo) continue;
      } catch { /* ilegivel: sobrescreve */ }

      // .tmp e rename: queda de energia no meio nao deixa arquivo pela metade.
      const tmp = `${destino}.tmp`;
      await writeFile(tmp, conteudo, 'utf8');
      await rename(tmp, destino);
      mudou += 1;
    }
  } catch (e) {
    log(`atualizacao ${r.versao}: nao consegui gravar (${e.message})`, 'erro');
    return false;
  }
$p2$),
$p3$setInterval(() => { void verificarAtualizacao(); }, INTERVALO_ATUALIZACAO);
$p3$,
$p3$setInterval(() => { void verificarAtualizacao(); }, INTERVALO_ATUALIZACAO);
// A primeira olhada sai 1 minuto depois de abrir, e nao 10: o PC da academia
// liga e desliga todo dia, e cada correcao chegava so no meio da manha.
setTimeout(() => { void verificarAtualizacao(); }, 60 * 1000);
$p3$),
$p4$    pasta: 'C:\\conector-jessica',
$p4$,
$p4$    pasta: 'C:\\conector-jessica',
    // No PC trocado em 26/11/2026 a instalacao da Jessica foi para outra pasta.
    pastas: ['C:\\conector-jessica', 'C:\\fitmind-conector2'],
$p4$),
$p5$async function acharIrmao(irmao) {
  for (const pasta of [irmao.pasta, ...(await subpastas(irmao.pasta))]) {
    const cfg = await lerJson(join(pasta, 'config.json'));
    if (cfg?.conexaoId === irmao.conexaoId && cfg.base && cfg.segredo) return { pasta, cfg };
  }
  return null;
}
$p5$,
$p5$async function acharIrmao(irmao) {
  for (const base of irmao.pastas) {
    for (const pasta of [base, ...(await subpastas(base))]) {
      const cfg = await lerJson(join(pasta, 'config.json'));
      if (cfg?.conexaoId === irmao.conexaoId && cfg.base && cfg.segredo) return { pasta, cfg };
    }
  }
  return null;
}

/*
 * Deixa no irmao o codigo desta versao quando o dele e mais velho.
 *
 * O irmao se atualiza sozinho, mas so enquanto esta de pe. Um irmao que cai ao
 * abrir -- como o da Jessica em 15/12/2026, brigando pela porta do painel --
 * nunca chega a perguntar pela versao nova. Com o arquivo novo na pasta, o
 * proximo reinicio do lancador ja sobe corrigido. Nao reinicia nada.
 */
async function levarMinhaVersao(pasta) {
  const destino = join(pasta, 'conector.mjs');
  let dele = '';
  try { dele = (await readFile(destino, 'utf8')).match(/const VERSAO = '([\d.]+)'/)?.[1] || ''; } catch { /* sem arquivo */ }
  if (dele >= VERSAO) return null;
  const meu = await readFile(fileURLToPath(import.meta.url), 'utf8');
  const tmp = `${destino}.tmp`;
  await writeFile(tmp, meu, 'utf8');
  await rename(tmp, destino);
  return dele || 'sem versao';
}
$p5$),
$p6$  try {
    await relatarVigia(irmao, await vigiarIrmao(irmao));
  } catch (e) {$p6$,
$p6$  try {
    const achado = await acharIrmao(irmao);
    const tinha = achado ? await levarMinhaVersao(achado.pasta) : null;
    const visto = await vigiarIrmao(irmao);
    const levado = tinha ? `levei a ${VERSAO} para ${achado.pasta} (tinha ${tinha})` : '';
    await relatarVigia(irmao, levado ? [levado, visto].filter(Boolean).join('; ') : visto);
  } catch (e) {$p6$),
$p7$painel.listen(PORTA, () => {
  console.log('');
  console.log('  Conector de WhatsApp — FitMind');
  console.log(`  Painel: http://localhost:${PORTA}`);
  console.log('');
  console.log('  Deixe esta janela aberta. Para encerrar, feche a janela.');
  console.log('');
});
$p7$,
$p7$/*
 * Porta do painel: a pedida (PORT) ou 3100; ocupada, a seguinte.
 *
 * Dois conectores no mesmo PC disputavam a 3100. Em 15/12/2026 os dois foram
 * reiniciados juntos, a Estacao ficou com ela e o da Jessica caia ao abrir o
 * painel: erro de porta sem tratamento derruba o processo, e o lancador o
 * reabria para cair de novo. O painel e comodidade; o WhatsApp nao depende dele.
 */
let tentativasDePorta = 10;
painel.on('error', (e) => {
  if (e.code === 'EADDRINUSE' && !painel.listening && --tentativasDePorta > 0) {
    log(`porta ${PORTA} ocupada; o painel vai para a ${PORTA + 1}`, 'aviso');
    PORTA += 1;
    painel.listen(PORTA);
    return;
  }
  log(`painel local fora do ar: ${e.message}`, 'erro');
});
painel.on('listening', () => {
  console.log('');
  console.log('  Conector de WhatsApp — FitMind');
  console.log(`  Painel: http://localhost:${PORTA}`);
  console.log('');
  console.log('  Deixe esta janela aberta. Para encerrar, feche a janela.');
  console.log('');
});
painel.listen(PORTA);
$p7$) AS novo
          FROM public.conector_versoes v
         WHERE v.versao = '1.05.03'
           AND v.versao = (SELECT max(u.versao) FROM public.conector_versoes u)) q
 WHERE md5(q.novo) = 'ffdc5e9db5a23fd920d342c695836e31';
