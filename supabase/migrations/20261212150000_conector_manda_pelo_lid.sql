-- Conector de WhatsApp 1.05.03: campanha volta a chegar a quem nunca recebeu
-- nada do PC da academia.
--
-- Desde 08/12/2026 todo primeiro contato falhava com "bad-request" (28 de 28 na
-- Estacao). O WhatsApp passou a recusar o pedido de chave de criptografia por
-- telefone, que e como o Baileys 6.7.24 pede; a versao 7 pede por LID.
-- A 1.05.03 manda pelo LID e so troca de endereco nessa recusa, que acontece
-- antes de a mensagem sair. Detalhe em docs/contexto/fitmind-vertical-acesso.md.
--
-- Montada sobre a 1.05.02 publicada, e so entra se o resultado for exatamente o
-- arquivo testado. Publicar e inserir: os conectores baixam sozinhos em ate 10
-- minutos depois de abertos.

INSERT INTO public.conector_versoes (versao, arquivos, notas)
SELECT '1.05.03', q.arquivos || jsonb_build_object('conector.mjs', q.novo),
       'Manda campanha pelo LID do contato. Desde 08/12/2026 o WhatsApp recusa (bad-request) o pedido de chave por telefone do Baileys 6, e todo primeiro contato deste PC falhava. Se o LID for recusado, tenta o telefone; a recusa vem antes do envio, entao nao duplica.'
  FROM (SELECT v.arquivos, replace(replace(replace(replace(v.arquivos->>'conector.mjs',
$t0$const VERSAO = '1.05.02';$t0$,
$t0$const VERSAO = '1.05.03';$t0$),
$t1$      if (achado?.exists && achado.jid) return achado.jid;$t1$,
$t1$      if (achado?.exists && achado.jid) return { telefone: achado.jid, lid: lidUsavel(achado.lid) };$t1$),
$t2$  throw new Error(`o numero ${telefone} nao tem WhatsApp`);
}
$t2$,
$t2$  throw new Error(`o numero ${telefone} nao tem WhatsApp`);
}

/** O LID do contato, se der para mandar por ele: o Baileys 6 precisa do nosso tambem. */
function lidUsavel(lid) {
  return sock?.user?.lid && /@lid$/.test(String(lid || '')) ? lid : null;
}

/*
 * Os enderecos a tentar, do melhor para o pior.
 *
 * Para quem nunca recebeu nada deste PC, o WhatsApp precisa entregar antes a
 * chave de criptografia do contato, e o Baileys 6 a pede no endereco que recebe
 * aqui. Desde 08/12/2026 esse pedido por telefone volta "bad-request": 28 de 28
 * primeiros contatos falharam, e so recebeu quem ja tinha chave neste PC. Por
 * LID e como a versao 7 pede. O telefone fica por ultimo, para quem ja tem.
 */
async function* enderecosDe(msg) {
  if (msg.jid) yield msg.jid;
  const { telefone, lid } = await jidDeVerdade(msg.telefone);
  if (lid) yield lid;
  yield telefone;
}

/**
 * Manda no primeiro endereco que o WhatsApp aceitar.
 *
 * So troca de endereco no "bad-request", que e a recusa da chave e acontece
 * ANTES de a mensagem sair: tentar de novo nao duplica nada.
 */
async function enviarTexto(msg) {
  let recusa;
  for await (const jid of enderecosDe(msg)) {
    try {
      await mostrarDigitando(jid, msg.corpo);
      return await sock.sendMessage(jid, { text: msg.corpo });
    } catch (e) {
      if (e.message !== 'bad-request') throw e;
      recusa = e;
      log(`WhatsApp recusou a chave em ${jid.split('@')[1]}; tentando outro endereco`, 'aviso');
    }
  }
  throw recusa;
}
$t2$),
$t3$      const jid = msg.jid || await jidDeVerdade(msg.telefone);
      await mostrarDigitando(jid, msg.corpo);
      const r = await sock.sendMessage(jid, { text: msg.corpo });
$t3$,
$t3$      const r = await enviarTexto(msg);
$t3$) AS novo
          FROM public.conector_versoes v
         WHERE v.versao = '1.05.02'
           AND v.versao = (SELECT max(u.versao) FROM public.conector_versoes u)) q
 WHERE md5(q.novo) = '2dfdaff4ac79b96f0d005c487a90f204';
