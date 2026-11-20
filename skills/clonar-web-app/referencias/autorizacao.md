# AUTORIZACAO.md (obrigatório no modo `cliente`)

Copie para `<destino>/clone-spec/AUTORIZACAO.md` e preencha **com o usuário, no chat**. Os scripts recusam
o modo `cliente` sem este arquivo. Guarde só a referência ao documento, nunca o conteúdo dele.

```markdown
# Autorização de clonagem

- Quem autorizou (nome, cargo, empresa):
- Meio e data (contrato / OS / e-mail — só a referência):
- Hosts autorizados (exatos):
- Ambiente (homologação preferível a produção):
- Conta usada para o login (de teste, de preferência):
- Janela de horário permitida:
- Titular do código e da marca: cliente | fornecedor do sistema | não sabe
- Pode enviar capturas para processamento por IA (Anthropic/Lovable): sim | não
- Redação de dados pessoais: padrao | forte
- Validade da autorização:
```

Se o titular do código/marca **não** for o cliente (sistema de um fornecedor) ou for "não sabe": textos,
marca, ícones e assets seguem as regras do modo `referencia`, mesmo com a autorização de acesso.
Se a resposta sobre IA for "não": pare — a skill depende de enviar capturas a um modelo.
