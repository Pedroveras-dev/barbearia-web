# Autenticação e papéis — Barbearia Web (T05)

Documento **criado pela equipe/Claude** em 17/11/2026, não é documento de origem. Os parâmetros abaixo foram decididos por Jp em 17/11/2026 como **valores iniciais, ajustáveis após o piloto**. Estado: **implementada localmente**. Não foi validada em staging nem aceita por Produto. Evidências em [`STATUS.md`](STATUS.md).

## 1. Abordagem escolhida

As sessões são próprias, guardadas no PostgreSQL e construídas só com primitivas consolidadas:

- **Token de sessão:** 32 bytes de `crypto.randomBytes` (CSPRNG do Node), enviados em cookie `HttpOnly`. O banco guarda **apenas o SHA-256** do token: quem lê o banco não obtém cookies válidos.
- **Senha:** Argon2id via [`@node-rs/argon2`](https://github.com/napi-rs/node-rs) 2.2.2, fixado no lockfile. Tem binários pré-compilados, não roda script de instalação e já está na lista `serverExternalPackages` do Next.
- **Contratos de entrada:** Zod (formulários) e regras puras testadas (`src/server/auth/credentials.ts`, `session-rules.ts`, `permissions.ts`).

Nenhuma criptografia foi inventada: só hash de senha por biblioteca, CSPRNG e SHA-256 de um segredo aleatório de 256 bits.

### Por que não uma biblioteca de autenticação

| Opção | Situação em 11/2026 | Motivo de não usar agora |
|---|---|---|
| Better Auth (1.7.x) | Mantida; adaptador Drizzle; sessões no banco com revogação | O usuário é **global**: e-mail e `username` são únicos na instalação, e o multi-tenant vem do plugin de organizações, com usuário global e membro de várias organizações. Nosso requisito é o contrário: o mesmo usuário pode existir em barbearias diferentes como pessoas diferentes. Cumprir isso exigiria prefixar identificadores. A limitação de tentativas é por IP/rota, não por (barbearia, identificador). Precisaria também de `baseURL`/origens dinâmicas por host |
| Auth.js / NextAuth | Mantida | O provedor Credentials só funciona com sessão JWT, sem revogação no servidor (requisito de Jp) |
| iron-session | Mantida | Cookie selado sem estado; a revogação exigiria uma tabela de sessões do mesmo jeito |
| Lucia | **Descontinuada** (v3, 2025) | O próprio projeto passou a recomendar implementar sessões diretamente, que é o que foi feito aqui |

Reavaliar se surgir uma biblioteca com identidade por tenant, ou se a Fase 3 (2FA) justificar a troca.

## 2. Parâmetros adotados

Todos configuráveis por ambiente e validados na inicialização (`src/server/auth/config.ts`; nomes em `.env.example`).

| Parâmetro | Valor | Classe |
|---|---|---|
| Duração absoluta da sessão | 8 h desde o login, nunca prorrogada | Confirmada (Jp) |
| Expiração por inatividade | 60 min desde a última atividade do usuário | Confirmada (Jp) |
| "Lembrar de mim" | Não existe | Confirmada (Jp) |
| Limite de login | 5 falhas por (barbearia, identificador) em 15 min → suspensão de 15 min | Confirmada (Jp) |
| Validade do código de uso único | 15 min (recuperação e definição inicial de senha) | Confirmada (Jp) para recuperação; **Proposta (Claude)** usar o mesmo prazo na definição inicial |
| Hash de senha | Argon2id, m = 19 MiB, t = 2, p = 1 (mínimo do OWASP Password Storage Cheat Sheet) | Técnica |
| Política de senha | 15–128 caracteres; detalhes na seção 3 | Técnica, segundo NIST SP 800-63B-4 |
| Gravação de atividade | No máximo 1 vez por minuto, então a expiração por inatividade pode ocorrer até 1 min antes | Técnica |

Fronteiras, todas com `now` do servidor: a sessão vence **exatamente** aos 480 min ou aos 60 min de inatividade. O código de uso único vence exatamente aos 15 min. Uma atividade registrada no futuro (relógio adiantado) não prorroga nada.

## 3. Identificação e senha

**Usuário:**

- Normalizado com NFKC, sem espaços nas pontas e em minúsculas.
- Formato `a-z 0-9 . _ -`, com 3 a 32 caracteres, começando e terminando em letra ou número.
- Único **dentro da barbearia** (`unique(shop_id, username)`). O mesmo nome pode existir em outras barbearias.
- Não há cadastro público.

**Senha:** Fase 1, autenticação de fator único, sem MFA.

- Mínimo de **15** caracteres (NIST SP 800-63B-4 para senha como único fator) e máximo de 128. O comprimento é contado em pontos de código após NFKC.
- Aceita espaços, Unicode e emoji. **Sem regras de composição** e **sem troca periódica forçada**.
- Colar e usar gerenciador de senhas são permitidos: `autocomplete="current-password"`/`"new-password"`, sem bloqueio de colagem.
- Rejeita senhas muito comuns:
  - lista local pequena;
  - um mesmo trecho de até 6 caracteres repetido;
  - sequências como `123456789012345`, `abcdef…` e `qwerty…`;
  - senhas que contêm o próprio usuário ou o endereço (slug) da barbearia.
- **Pendente:** verificação contra uma lista ampla de senhas vazadas. Seria uma lista offline grande ou um serviço externo de k-anonimato; o serviço externo exige autorização.

**Mensagens:**

- Usuário inexistente, senha errada, usuário desativado e senha ainda não definida recebem a mesma resposta: "Usuário ou senha incorretos."
- Quando não há hash utilizável, o servidor ainda roda uma verificação Argon2 sobre um hash fictício, para o tempo de resposta não revelar se o usuário existe.

## 4. Sessões e cookies

- Tabela `sessions`: `id` = SHA-256 do token, `shop_id`, `user_id`, `created_at`, `last_seen_at`, `revoked_at`, `revoked_reason`. Uma chave estrangeira composta `(user_id, shop_id)` impede que a sessão aponte para um usuário de outra barbearia.
- A cada requisição protegida, **papel e status ativo são relidos** de `users`: rebaixamento ou desativação valem imediatamente.
- O login emite um token novo e revoga o que o navegador já tinha (evita fixação de sessão).
- **Revogação efetiva:**
  - logout (`POST /sair`);
  - desativação do usuário;
  - "Encerrar sessões" pelo dono;
  - definição ou recuperação de senha, que revoga todas as sessões anteriores.
- **Polling:** só conta como atividade a navegação do usuário no `/painel` (registrada no proxy) e as ações do painel. Prefetch automático (`Next-Router-Prefetch`/`Sec-Purpose: prefetch`) não conta. Polling futuro (fila, T07) deve chamar `checkSession(..., { touch: false })`. Mesmo assim o limite absoluto de 8 h vale sempre.
- **Cache:** a validação de sessão **não** pode usar `use cache: private`, porque guarda o resultado no navegador por minutos e anularia a revogação imediata.

| Ambiente | Cookie |
|---|---|
| HTTPS (staging/produção) | `__Host-bw_session`; `HttpOnly; Secure; SameSite=Lax; Path=/`, sem `Domain` (o prefixo `__Host-` faz o navegador exigir isso); `Max-Age` = 8 h |
| HTTP local | Mesmo cookie seguro por padrão: o Chrome o aceita em `http://*.localhost` (verificado em 17/11/2026). `AUTH_COOKIE_SECURE=false` gera `bw_session` sem `Secure` e só é aceito fora de `NODE_ENV=production` |

`SameSite=Lax`, não `Strict`: um link do WhatsApp para o painel continua levando a sessão. A proteção contra CSRF vem da checagem de origem (seção 6).

## 5. Limite de tentativas

- **Chave:** (barbearia, identificador normalizado). Os contadores ficam no PostgreSQL (`login_throttles`), são compartilhados entre processos e sobrevivem a reinícios.
- **Reserva antes da verificação:** cada tentativa é registrada como falha **antes** de verificar a senha, num único `INSERT … ON CONFLICT DO UPDATE` atômico. Com 20 tentativas simultâneas, só 5 senhas chegam a ser verificadas (teste de integração). O sucesso limpa o contador.
- **Suspensão:** a 5ª falha na janela inicia 15 min de suspensão. Durante a suspensão nada é gravado, então ela **não se prolonga**. A suspensão vale até para a senha correta, mas **não revoga sessões existentes** e não bloqueia a conta para sempre.
- **Identificadores inexistentes:** recebem o mesmo tratamento, o que evita enumeração.
- **Por IP:** não implementado. Hoje não há origem confiável para o IP do cliente: sem proxy confiável definido, `X-Forwarded-For` é ignorado (D-J08). Fica para quando a infraestrutura for conhecida (A07).
- **Pendente:** limpeza periódica de linhas antigas de `login_throttles`, `sessions` e `password_tokens`, que é uma tarefa do executor.

## 6. Permissões e onde são aplicadas

A matriz confirmada (DECISOES.md §3) está em `src/server/auth/permissions.ts`:

| Capacidade | Dono | Barbeiro |
|---|---|---|
| `shop.read_private` | ✓ | ✓ |
| `queue.operate` | ✓ | ✓ |
| `shop.manage_public`, `catalog.manage` | ✓ | — |
| `staff.manage` (criar barbeiro, gerar novo código e desativar **barbeiros**) | ✓ | — |
| `staff.revoke_sessions` | ✓ | — |

O visitante não tem sessão e, portanto, nenhuma capacidade.

As camadas, da borda para o dado:

1. **Proxy (`/painel*`):** responde 303 para `/entrar` (com `?motivo=sessao-expirada` quando a sessão acabou) ou **403** para sessão de outra barbearia. Isso dá o código HTTP correto, mas **não é** a autorização.
2. **Página:** `requirePageSession` valida de novo o host e a sessão.
3. **Ações:**
   - checam origem, barbearia do host e sessão;
   - na mutação, uma transação **trava a linha da barbearia** e **relê o ator** do banco (papel e status naquele instante);
   - o usuário-alvo é buscado só na barbearia do ator, e ID de outra barbearia ou adulterado é tratado como inexistente;
   - nenhuma ação aceita `shopId` ou papel vindos do navegador.
4. **Donos administram só barbeiros** (ajuste de Jp, 17/11/2026):
   - desativar, encerrar sessões e gerar código valem apenas para barbeiros; qualquer dessas ações sobre um dono, inclusive sobre si mesmo, é negada (`forbidden`);
   - o painel não cria nem promove donos e não troca papéis; múltiplos donos e transferência de propriedade continuam **pendentes de decisão** e, por ora, são operação técnica da equipe;
   - recuperação do próprio dono: só pelo procedimento técnico autorizado (seção 7);
   - teste: dois donos (criados por operação técnica) tentando desativar um ao outro ao mesmo tempo → **as duas ações negadas, os dois continuam ativos**.
5. **Último dono ativo, garantido no banco** (trigger `users_keep_active_owner`, migration `0002`):
   - desativar, rebaixar ou excluir o último dono ativo é recusado por qualquer caminho (painel, script ou SQL manual);
   - o trigger trava a linha da barbearia antes de contar, então duas desativações técnicas simultâneas de dois donos deixam exatamente um (teste com concorrência);
   - não há exclusão de usuário pelo sistema (só desativação de barbeiros).

**CSRF:**

- Toda mutação exige `Origin` igual ao `Host` (`src/server/auth/origin.ts`). Requisição sem `Origin` é recusada.
- Essa checagem é mais rígida que a do Next, que aceita requisição sem `Origin` e prefere `X-Forwarded-Host`.
- `POST /sair` responde 403 em JSON (`{ error: { code, message } }`) quando a origem é outra.

## 7. Onboarding e recuperação de acesso (manual, Fase 1)

Princípio: a equipe nunca conhece a senha definitiva. Ela entrega apenas um **código de uso único** e quem define a senha é o próprio usuário, em `https://<barbearia>/definir-senha`.

Propriedades do código:

- Aleatório (256 bits) e vinculado a usuário + barbearia.
- Válido por 15 min e de uso único.
- Guardado só como SHA-256.
- Um código novo revoga os anteriores do mesmo usuário.
- O consumo do código, a troca do hash, a revogação das sessões, a limpeza do bloqueio e a auditoria acontecem numa **única transação**. Um código expirado, já usado, revogado ou de outra barbearia recebe a mesma mensagem genérica.
- Uma senha fraca **não** gasta o código.

**Onboarding técnico do primeiro dono:**

1. O operador executa `npm run shop:create -- --slug <slug> --name "<nome>" --owner <usuário> --operator "<nome do operador>"`. O comando cria a barbearia, o dono **sem senha** e o código na mesma transação. A barbearia nunca existe sem dono.
2. No onboarding, registre fora do sistema o **canal verificado** do dono (por exemplo, o telefone do contrato). Ele será usado na recuperação.
3. Entregue o código só por esse canal. O dono define a senha em `/definir-senha`.

**Recuperação do dono:**

1. O dono pede ajuda à equipe.
2. O operador **confirma a titularidade pelo canal verificado no onboarding** (por exemplo, ligando para o telefone do contrato, não para o número de onde veio o pedido).
3. Um operador **autorizado** executa `npm run auth:recover-owner -- --shop <slug> --user <usuário> --operator "<nome>" --confirmed-via "<como confirmou>" --reason "<motivo>"`.
4. O código aparece **uma vez** no terminal do operador. Não pode ser copiado para ticket, log, relatório, commit nem conversa com terceiros.
5. O operador entrega o código pelo canal verificado. O dono define a nova senha. Todas as sessões anteriores dele são encerradas.
6. A auditoria registra operador, motivo, como a titularidade foi confirmada e o horário, **sem o código**.

**Barbeiros:** o dono cria o acesso ou gera um novo código no painel ("Gerar novo código"). O código aparece só naquela resposta.

**Pendentes:**

- Quem é "operador autorizado": lista de pessoas e controle de acesso ao terminal/servidor de produção.
- Onde fica registrado o canal verificado (hoje fora do sistema).
- Painel de operador e envio automático por e-mail/WhatsApp: fora desta fase.

## 8. Auditoria

A tabela `audit_events` é append-only: um trigger recusa `UPDATE` e `DELETE`. Registra:

- `shop.onboarded`
- `user.created`
- `user.deactivated`
- `user.role_changed`
- `sessions.revoked`
- `password_token.issued`
- `password.set`
- `password.recovered`

Cada evento leva ator (operador, usuário ou sistema), alvo, motivo e horário. Nunca guarda senha, hash, token ou código. **Pendente (Fase 2/LGPD):** política de retenção e procedimento auditado de exclusão.

## 9. Limitações locais e pendências para staging

- **HTTPS real, proxy reverso e cadeia confiável (A07/P-T02):** confirmar `__Host-`/`Secure` atrás do Traefik e o `Location` relativo dos redirecionamentos. Confirmar também que a checagem de `Origin` × `Host` continua correta atrás do proxy, que preserva o `Host` original.
- **Next 16.4.6:**
  - com JavaScript, o `redirect()` dentro de uma Server Action renderiza o destino sem passar pelo rewrite do proxy e cai no 404. Por isso as transições de autenticação devolvem `redirectTo` e o cliente navega pela URL pública;
  - sem JavaScript, o 303 nativo funciona;
  - o logout é um Route Handler (`POST /sair`).
  - Revalidar ao atualizar o Next.
- **Fora desta entrega:**
  - limite por IP;
  - lista ampla de senhas vazadas;
  - limpeza das tabelas;
  - troca de senha pelo próprio usuário logado;
  - reativação de usuário;
  - MFA (2FA é da Fase 3).
- **Barbearias criadas antes da T05** na base de desenvolvimento (`barbearia-a`, `barbearia-b`) não têm dono. Recrie a base local ou use `shop:create`.
