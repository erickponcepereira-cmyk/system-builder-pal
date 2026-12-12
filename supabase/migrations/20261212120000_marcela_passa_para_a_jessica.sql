-- Marcela Nascimento Melhado (ref 315) passa da Estacao Funcional para a
-- Jessica, a pedido do Erick em 12/12/2026. So existe na academia, sem conta
-- no app.
--
-- Mesma `academia_transferir_credenciais` das outras transferencias: historico
-- vai junto, e o dinheiro que a Estacao ja recebeu fica com ela em
-- `recebido_por` (20261112140000). O leitor e o mesmo, rosto e catraca nao
-- mudam.
--
-- Aplicada com travas nos numeros lidos antes: credenciais 1, mensalidades 3,
-- frequencias 33, barradas 6, avisos 3, cartoes de CRM arquivados 1; pessoas
-- ativas no grupo iguais antes e depois. Ela estava e continua bloqueada: a
-- ultima mensalidade venceu em 29/11/2026.

BEGIN;

SELECT public.academia_transferir_credenciais(
  '646c99dd-23cc-4da5-ba96-e52cfb1384b4'::uuid,  -- Estacao Funcional
  'afcad56d-247c-48b7-bed0-7ea0ee30ae08'::uuid,  -- Jessica
  ARRAY['065508e5-1f01-43b0-80eb-0cd3e1a023dc']::uuid[],  -- 315 Marcela
  'Transferida da Estacao Funcional para a Jessica em 12/12/2026, a pedido do Erick.'
);

COMMIT;
