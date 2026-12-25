# Decisões, regras e arquitetura adotadas — Barbearia Web

Documento **criado pela equipe/Claude** a partir do guia e das instruções de Jp. **Não é** um dos documentos de origem citados no guia (`PRODUCT.md`, `docs/business-rules.md`, `docs/architecture.md`, `docs/roadmap.md`, `docs/design.md`, `AGENTS.md`), que continuam ausentes. Se eles aparecerem, comparar diferenças antes de alterar o projeto.

Classificação usada:

- **Confirmada (Jp)** — instrução explícita de Jp, com data.
- **Confirmada (guia)** — texto do guia em `docs/referencias/guia-desenvolvimento-original.md`.
- **Proposta** — ainda precisa ser validada (por Jp, pela barbearia piloto ou por documento de origem).
- **Pendente** — sem decisão; não implementar a parte que depende dela.
- **Técnica** — escolha reversível de implementação, justificada aqui.
- **Atribuída a Jp, a confirmar** — o código ou o PR diz "decisão de Jp" ou "pedido de Jp", mas Jp ainda não confirmou neste registro. Está implementada; não é regra aprovada.

## 1. Fontes vigentes

| ID | Decisão | Classe | Data |
|---|---|---|---|
| D-J01 | Documentos de origem e `navalha_barber-final.zip` **não foram fornecidos**. Fontes atuais: guia + decisões de Jp registradas aqui | Confirmada (Jp) | 17/11/2026 |
| D-J01a | O arquivo `Barbearia_Web_Claude_Code_30_11_2026.zip` (Downloads) foi conferido: é **idêntico byte a byte** ao pacote documental já commitado (`ccfdb6b`); não contém código nem documentos de origem | Verificado | 17/11/2026 |
| D-J02 | Seguir com a base local já validada; não aguardar o ZIP | Confirmada (Jp) | 17/11/2026 |

## 2. Prazo e equipe

| ID | Decisão | Classe | Data |
|---|---|---|---|
| D-J03 | Data-alvo 30/11/2026 para a **Fase 1 vendável**, condicionada a evidências de progresso e operação mínima | Confirmada (Jp) | 17/11/2026 |
| D-J04 | Integrantes e horas **pendentes**; planejar por frentes, sem inventar pessoas ou capacidade | Confirmada (Jp) / Pendente. Atualizada por D-J11 | 17/11/2026 |
| D-J12 | **Orientação visual de Matheus (líder da equipe), repassada por Jp:** base minimalista, em branco e tons claros, como uma tela que depois recebe a identidade de cada barbearia. Matheus avaliará as capturas. Registrada como especificação nova em `docs/design.md`; não encerra a A01 | Confirmada (Jp/Matheus); telas aguardando avaliação | 21/11/2026 |
| D-J13 | **Termômetro (T07), respostas de Jp:** (1) barbearia sem horário ou sem limite configurados → termômetro **escondido**, mantendo o aviso "em preparação"; (2) o limite de 60 min (proposta) é aplicado **só às barbearias fictícias** A/B/C; cada barbearia real configura o seu, sem padrão no sistema; (3) feriados e datas especiais ficam **fora da T07** (pendência) | Confirmada (Jp) | 21/11/2026 |
| D-J14 | **Vitrine (T09), respostas de Jp:** (1) categorias **livres por barbearia** (o nome é da barbearia; o filtro mostra só as que têm cortes publicados); (2) estados **rascunho e publicado**, e só "publicado" aparece no site; retirar da publicação = voltar a rascunho; (3) ordem por **posição manual**, com empate pelo nome | Confirmada (Jp) | 21/11/2026 |
| D-J15 | **Fotos (T10, A06), respostas de Jp:** (1) só o **dono** envia fotos e registra ou revoga a autorização; (2) **toda** foto enviada a um corte exige autorização registrada antes de ser publicada; (3) a autorização guarda **quem registrou, quando, o escopo fixo** ("vitrine desta barbearia, só esta foto") e uma **referência curta ao termo**, sem nome nem telefone do cliente; (4) a revogação tira a foto da vitrine e **apaga a cópia pública**; o **original privado fica** até o dono excluir a foto | Confirmada (Jp) | 22/11/2026 |
| D-J16 | **Matheus (líder), via Jp, 22/11:** (1) a direção visual da base clara está aprovada **como modelo inicial** ("tá bem dentro da proposta"), sem aceite final de cada tela; (2) a página da plataforma segue a mesma base clara; (3) texto de venda, contato, preço e indexação são "critério do cliente"; (4) o **plano de testes** da equipe (PDF "Plano de testes — Barbearia Web", 18/11, recebido por Jp e não versionado) deve ser executado ao fim da Fase 1, e Jeiel fará os testes da plataforma quando voltar | Confirmada (Matheus via Jp) | 22/11/2026 |
| D-J17 | *(O item 2 mudou em dezembro; ver D-J23.)* **Plataforma e SEO (T11), respostas de Jp:** (1) contato da plataforma **configurável e vazio** até a equipe confirmar um; (2) endereço, contato e horários das barbearias preenchidos **pela equipe por comando** (`shop:branding`), sem editor do dono nesta fase; os horários vêm da configuração da fila; (3) links para as barbearias fictícias **só fora de produção**; (4) nome "Barbearia Web", configurável. Detalhes em [`PLATAFORMA.md`](PLATAFORMA.md) | Confirmada (Jp) | 29/11/2026 |
| D-J11 | Jp é, por enquanto, o **único desenvolvedor disponível**. Os demais estão em outro país, sem data de retorno. A carga horária de Jp não foi informada e não será presumida. Avaliação do prazo em `02_PROGRAMADO.md` §2.1 | Confirmada (Jp) | 18/11/2026 |

### 2.1 Decisões de dezembro, registradas em 20/12/2026

Levantadas do código e dos textos dos PRs 16 a 26. Todas as linhas desta tabela são **atribuídas a Jp, a confirmar**. Para confirmar uma linha, Jp responde com o ID e o texto muda para "Confirmada (Jp)" com a data.

| ID | Decisão | Onde está | Data citada |
|---|---|---|---|
| D-J18 | **Termômetro calculado:** com a agenda em uso, o site mostra a menor espera entre os profissionais que trabalham agora, calculada pela fila unificada. A pausa do painel continua valendo. Sem agenda ou sem ninguém trabalhando, vale a espera digitada. Muda o "estimativa manual" da §4 | PR 17, `src/server/agenda/public-wait.ts` | 14/12 |
| D-J19 | **Remarcação pelo cliente:** quantas vezes quiser, com o preço normal do novo dia. Até T−50, **inclusive**, o sinal vira crédito inteiro; entre T−50 e T a barbearia fica com 50%; a partir de T, não dá mais. O crédito vira o sinal da nova reserva, sem novo Pix | PR 17, `src/server/booking/reschedule.ts`, `payments/policy.ts` | 14/12 |
| D-J20 | **Atraso do barbeiro** (mais de 15 min desde `max(T, chegada)`): o cliente escolhe o sinal inteiro de volta **ou** remarcar com 10% de desconto sobre o preço do corte **já reservado** | PR 17, `payments/policy.ts` | 14/12 |
| D-J21 | **Verificação em duas etapas do dono** (opcional; só o dono liga e desliga) | PR 17, `src/server/auth/second-factor.ts` | 14/12 |
| D-J22 | **Reserva feita pela equipe:** sem sinal e sem antecedência mínima; basta nome e horário (telefone opcional). O dono marca para qualquer profissional; o barbeiro, só na própria agenda. Pagamento fica para depois ("fila, reservas e WhatsApp agora") | PRs 17 e 19 | 17/12 |
| D-J23 | **Dados da barbearia:** o dono passou a poder editar textos, contatos e horário pelo painel (PR 17), o que substitui o "sem editor do dono" da D-J17. No mesmo dia, o painel deixou de mostrar "Enviar logo", "Dados da barbearia" e "Cortes e fotos" (PR 21): as páginas existem só pelo endereço, "para a equipe". **Ponto a resolver:** elas continuam exigindo a sessão de um **dono**; a equipe não tem acesso próprio. Também conflita com a D-J15 (o dono envia as fotos) | PRs 17 e 21, `/painel/barbearia`, `/painel/cortes` | 17/12 |
| D-J24 | **Tolerância de atraso do cliente:** 5 min por padrão, de 0 a 60, escolhida por profissional. "Cliente ausente" só depois dela. Substitui o T+10 do guia para a marcação manual | PR 19, migration `0015` | 17/12 |
| D-J25 | **Sem caixa de consentimento** na reserva: o aviso de privacidade aparece e a versão exibida é gravada (`aviso-reserva-v1`). Precisa de revisão jurídica antes do piloto | PR 19, `src/server/booking/create.ts` | 17/12 |
| D-J26 | **Entrada e reserva:** tela "Sou cliente / Sou barbeiro" (`/acesso`), barra de navegação no painel, logo de navalha e reserva em passos na mesma tela, com o Navalha & Co. como referência de forma | PRs 19, 21 e 23 | 17/12 |
| D-J27 | **Agenda visível ao público:** horários ocupados dos próximos dias com profissional e situação, sem nomes nem telefones | **PRs 25 e 26, não integrados** | 17/12 |
| D-J28 | **Conta do cliente obrigatória para reservar:** telefone e senha (mínimo de 8 caracteres), sessão de 30 dias, recuperação por código que o dono gera. O telefone não é verificado; por isso a conta só vê e cancela as reservas que ela mesma fez | **PR 26, não integrado** | 17/12 |
| D-J29 | **Figma "Barbearia Web — Protótipo Rodada 1" é a fonte do front** (Jp, 25/12): as telas do site (C1–C11 e A1) seguem o arquivo 100%; o arquivo é só lido, nunca alterado. Conflito com regra do projeto vai para Jp. Consequências: reserva com nome e telefone, sem senha (C4, contrário ao PR 26); sem o rótulo "Barbearia fictícia" nas telas (D-J17 previa o rótulo; o aviso de ambiente continua fora de produção); grade de horários com ocupados riscados no lugar da roleta | Confirmada (Jp) | 25/12 |

## 3. Papéis da Fase 1 (A04)

Confirmada (Jp), 17/11/2026. **Implementação:** na tarefa de autenticação (T05), não na T04.

| Capacidade | Dono | Barbeiro | Visitante |
|---|---|---|---|
| Ver informações públicas da barbearia | ✓ | ✓ | ✓ |
| Consultar conteúdo da própria barbearia (inclusive não publicado) | ✓ | ✓ | — |
| Gerenciar dados públicos, horários e identidade visual | ✓ | — | — |
| Criar, editar e retirar da publicação cortes e fotos | ✓ | — | — |
| Operar a fila e atualizar suas informações | ✓ | ✓ | — |
| Criar e desativar acessos de barbeiros | ✓ | — | — |
| Revogar sessões de barbeiros | ✓ | — | — |
| Administrar usuários, permissões, identidade ou publicação | ✓ | — | — |

Regras associadas:

- O primeiro dono é criado pelo **onboarding técnico** (`npm run shop:create` estendido em T05). Sem cadastro público nesta etapa.
- A barbearia **nunca pode ficar sem dono ativo** (precisa ser garantido no servidor e testado com concorrência).
- **Pendentes:** transferência de propriedade e múltiplos donos (decisão específica futura).
- **Ajuste confirmado (Jp, 17/11/2026):** o dono administra apenas acessos de **barbeiros**. Não cria, promove, desativa, rebaixa nem redefine a senha de outro dono (nem a própria pelo painel). A recuperação do dono segue o procedimento técnico autorizado.
- **Pendente:** dono pode revogar a própria sessão em outros dispositivos? Recuperação de acesso do dono? (detalhar em T05).

## 4. Termômetro da fila (A05)

**Proposta de Jp para validar com a barbearia piloto**, 17/11/2026. Não é informação recuperada do guia. **Implementação:** tarefa da fila (T07), onde a precedência e os limites viram testes.

Ordem de avaliação (o primeiro que se aplicar vence):

| # | Estado | Condição |
|---|---|---|
| 1 | Fechado | Fora do horário de funcionamento configurado |
| 2 | Desatualizado | Durante o funcionamento, sem atualização válida ou com mais de 120 min desde a última |
| 3 | Pausa | Atualização válida e pausa ativada |
| 4 | Sem fila | Espera informada = 0 |
| 5 | Fila cheia | Espera ≥ limite configurado |
| 6 | Fila normal | 0 < espera < limite |

- Validade de 120 min e lembrete aos 60 min: **Confirmada (guia)**.
- Seis estados: **Confirmada (guia)**. Ordem acima: **Proposta (Jp)**.
- Limite de "fila cheia" = **60 min, configurável por barbearia**: **Proposta (Jp)** — valor de produto, não do guia.
- Fase 1 usa **estimativa manual** do painel; cálculo por atendimentos/agenda é Fase 2: **Confirmada (Jp)**. O cálculo entrou em 17/12 (D-J18).
- Fechado, pausa e desatualizado **não exibem** estimativa antiga como atual: **Confirmada (Jp)**.
- **Implementado localmente na T07 (21/11):** detalhes, convenções e arquivos em [`FILA.md`](FILA.md). A fronteira dos 120 min, o relógio futuro e o formato do horário viraram convenções técnicas (D-T26); "sem configuração", o limite de demonstração e os feriados foram decididos por Jp (D-J13).
- **Continuam pendentes:** feriados e datas especiais; validação da ordem e do limite com a barbearia piloto; observar com o barbeiro se a informação ajuda na rotina real.

## 5. Domínio, host e proxy (A07)

| ID | Decisão | Classe | Data |
|---|---|---|---|
| D-J05 | Domínio de produção **pendente**; não bloqueia o trabalho local | Confirmada (Jp) | 17/11/2026 |
| D-J06 | Domínio raiz vem da configuração (`PLATFORM_ROOT_DOMAIN`) | Confirmada (Jp) | 17/11/2026 |
| D-J07 | Hosts fictícios de teste: `a.barbearia.test`, `b.barbearia.test` (não são domínios contratados) | Confirmada (Jp) | 17/11/2026 |
| D-J08 | Acesso local direto: **não** confiar em `X-Forwarded-Host` nem em headers de tenant enviados pelo cliente. Confiança em proxy reverso fica para quando a infraestrutura for conhecida | Confirmada (Jp) | 17/11/2026 |
| D-J09 | O host **seleciona** a barbearia; não autoriza dados privados nem mutações | Confirmada (Jp) / guia | 17/11/2026 |
| D-J10 | Slugs reservados obrigatórios do guia: `www`, `api`, `painel`, `admin`, `app`, `status` | Confirmada (guia) | — |
| D-P04 | Reservas adicionais: `mail`, `staging`, `cdn`, `static`, `assets`, `docs`, `suporte`, `plataforma`, `operador` | **Proposta (Claude)**, implementada e marcada no código como proposta | 17/11/2026 |
| D-T15 | Slug com **1–63** caracteres (limite de um rótulo DNS). O mínimo de 3 que eu tinha proposto foi retirado porque impedia `a.barbearia.test`, host de teste definido por Jp (D-J07) | Técnica, segue D-J07 | 17/11/2026 |

## 6. Contrato de cortes para a vitrine

**Proposta de contrato (Jp)**, 17/11/2026. Implementação na tarefa da vitrine (T09); hoje a tabela `haircuts` tem apenas `id`, `shop_id`, `name`, `created_at`, `updated_at`.

- `id`, `shop_id`; `name`; `slug` único **dentro da barbearia**; `description` opcional; `category` opcional (filtros); estado de publicação; ordem de exibição; `created_at`, `updated_at`.
- Fotos relacionadas ao corte, com ordenação e texto alternativo. Fluxo de imagens e autorização de fotos de clientes: detalhar em T10.
- **Fora da Fase 1:** preço por barbeiro, duração, disponibilidade e a estrutura de serviços/agenda (Fase 2).
- **Decidido em 21/11 (D-J14):** categorias livres por barbearia; estados rascunho/publicado; ordem por posição manual e nome.
- **Implementação (T09):** contrato em `src/features/haircuts/contracts.ts`; migration `0006` (colunas do corte e tabela `haircut_photos`). Na T09 as fotos são só ilustrações de demonstração identificadas (`demo:<nome>`, garantido por CHECK no banco); upload, originais privados e consentimento são da **T10**.
- **T10 (22/11):** gestão de cortes e fotos pelo painel e fluxo de mídia em [`MIDIA.md`](MIDIA.md) (D-J15, D-T35–D-T38).
- **Pendentes:** outros filtros além da categoria.

## 7. Arquitetura efetivamente adotada

Somente o que está no código e foi verificado. Evidências em `STATUS.md`.

| Tema | Adotado | Classe |
|---|---|---|
| Stack | Next.js 16.4.6 (App Router, Turbopack, Cache Components), React 19.3, TS 5.9 strict, Tailwind 4, Drizzle 0.45 + `pg`, Zod 4, Vitest 5, ESLint 9 | Confirmada (guia) + versões técnicas |
| Banco local | PostgreSQL 18 em Docker, `127.0.0.1:54329`; base `_test` separada | Técnica |
| Acesso a dados | `tenantDb(shopId)` em `src/server/db/tenant.ts`; recurso de outra barbearia = inexistente | Confirmada (guia) + Técnica |
| Operações de plataforma | Centralizadas em `src/server/platform/` | Confirmada (CLAUDE.md) |
| Resolução de tenant | `src/server/tenant/`: normalização e classificação do host (funções puras) + `getShopByHost` (somente leitura) | Confirmada (guia) |
| Roteamento | `src/proxy.ts` usa **apenas** o header `Host`. Sem `Host` → 400; host inválido, desconhecido ou de barbearia inexistente → 404 antes de renderizar. Barbearia → rewrite interno `/<host>/…` montado sobre `request.url`. Rota interna acessada diretamente → 404 | **Implementação comprovada** (testes HTTP com `next start`) |
| Páginas de tenant | `src/app/(tenant)/[domain]/` revalida o host da requisição contra o segmento antes de ler dados | **Implementação comprovada** (integração + teste de mutação) |
| Cache HTTP | Páginas da barbearia: `private, no-store`. Rejeições do proxy: `no-store` + `Vary: Host` | **Comprovada** por teste HTTP |
| `Vary: Host` | Presente só nas respostas do próprio proxy (rejeições). **Ausente** nas páginas renderizadas: o Next 16.4.6 descarta o valor, venha ele do proxy ou de `headers()` no `next.config` (testado e revertido) | **Pendente P-T01** (ver seção 9) |
| CI | `.github/workflows/ci.yml`: `npm ci` + `npm run check` com Postgres 18 temporário (service), Node pela `.nvmrc` (26, D-T21), actions oficiais fixadas por SHA, `contents: read`, sem deploy e sem secrets | **Executada no GitHub com sucesso** na `main` após os merges dos PRs 1–4 por Jp (17/11/2026, execução 44226496245) |

## 8. Decisões técnicas (reversíveis)

| ID | Decisão | Motivo |
|---|---|---|
| D-T01 | Padrões do scaffold oficial do Next 16.4.6 | Combinação testada pelo próprio Next |
| D-T02 | TypeScript 5.9 / ESLint 9 | Versões do scaffold; compatibilidade com `eslint-config-next` |
| D-T03 | `@types/node` 24 | Peer do Vitest 5. Versão do Node em produção: **pendente** |
| D-T04 | Driver `pg` desde o início | Validar o driver de produção cedo (avaliação §4) |
| D-T05 | Recurso de outra barbearia se comporta como inexistente | Evita sondagem de IDs; o 403 do guia 1.3 (sessão de outra barbearia) entra em T05 |
| D-T07 | Trabalho em branches por tarefa; integração na `main` por PR | Remoto GitHub privado desde 17/11/2026 (autorizado por Jp); merges feitos por Jp |
| D-T08 | `AGENTS.md` atual é o bloco gerado pelo Next | O `AGENTS.md` da equipe continua ausente |
| D-T09 | Existência da barbearia é verificada **no proxy** (consulta ao banco) | Com Cache Components, `notFound()` durante o streaming responde 200 + `noindex`; a documentação do Next 16 indica o Proxy para um 404 real |
| D-T10 | Segmento interno `[domain]` recebe o **host normalizado** (não o slug) | Prepara domínio próprio (Fase 5) sem mudar a estrutura; o guia nomeia o segmento `[domain]` |
| D-T11 | Host com ponto final (`a.barbearia.test.`), mais de um nível de subdomínio, porta inválida, userinfo ou caracteres fora de ASCII → rejeitado | Evita chaves de cache/cookie duplicadas e ambiguidades |
| D-T12 | `www.<raiz>` é tratado como host da plataforma, igual à raiz | `www` é reservado pelo guia; redirecionar para a raiz é decisão futura de SEO |
| D-T13 | Sem cache da consulta de barbearia no proxy por enquanto | Cache exige política de invalidação (remoção/renomeação de slug); medir antes |
| D-T14 | **Restrição observada (não é regra geral do Next.js):** no ambiente local abaixo, `next start -H 127.0.0.1` faz o rewrite da barbearia responder 404; com `-H localhost` responde 200. Use `-H localhost` localmente. **Não** usar `0.0.0.0` nem omitir `-H` só para contornar: ampliaria a exposição de rede. O endereço de escuta em produção será definido e validado com a infraestrutura (P-T02) | Ver “Reprodução de D-T14” abaixo. Hipótese, pela leitura de `resolve-routes.js`: a origem usada na comparação do rewrite mantém o valor de `-H`, enquanto `request.url` troca `127.x`/`::1` por `localhost`. Não verificado em outras versões nem atrás de proxy reverso |
| D-T16 | Rewrite montado sobre `request.url` (e não sobre `request.nextUrl.clone()`), com verificação de que a origem não muda | Com `X-Forwarded-Proto` forjado, a versão anterior gerava 500 e uma requisição externa para `https://localhost` (achado pelo teste HTTP) |
| D-T17 | `npm run check` inclui `test:e2e` (build de produção + `next start` + HTTP com `Host` arbitrário) | Só o servidor real comprova o proxy, os rewrites e os headers |
| D-T18 | ~~CI em Node 24 (LTS); desenvolvimento local testado em Node 26~~ **Substituída por D-T21** | `@types/node` 24 alinhado. Versão de produção ainda **pendente** |
| D-T19 | Sessões próprias no PostgreSQL (token aleatório, só SHA-256 no banco) + Argon2id via `@node-rs/argon2` 2.2.2; sem biblioteca de autenticação | Better Auth exige identidade global; Auth.js Credentials não revoga; ver `AUTENTICACAO.md` §1 |
| D-T20 | Transições de autenticação com JS devolvem `redirectTo` e o cliente navega; logout é Route Handler `POST /sair` | `redirect()` em Server Action com JS ignora o rewrite do proxy e cai no 404 (Next 16.4.6, visto no navegador) |
| D-T21 | **Node 26** (LTS ativa em 11/2026) para desenvolvimento, testes e CI: `.nvmrc` = 26 (usado pela CI via `node-version-file`), `engines.node` `>=26 <27`, `@types/node` 26.6.6 | Alinha a máquina de desenvolvimento (26.13) e a CI. Verificado em contêiner limpo `node:26` (v26.13.1, npm 11.20.0): `npm ci`, hash Argon2 e `npm run check` com exit 0. `@node-rs/argon2` usa N-API (binário pré-compilado, sem script de instalação). Versão de produção = a mesma até a Fase 0 dizer o contrário |
| D-T22 | Dono administra só barbeiros; papel não muda pelo painel; trigger no banco garante dono ativo | Ajuste de Jp (17/11): administração de outros donos e transferência estão pendentes |
| D-T23 | Identidade por barbearia em `shop_branding` (JSON validado), lida por `tenantDb(shopId).branding` e resolvida para variáveis `--bw-*` fixas; gravação só por comando técnico com validação estrita | Sem CSS do usuário; padrão previsível em falha; detalhes em `DESIGN.md` |
| D-T24 | ~~Proposta visual (A escuro/latão, B claro/verde; Outfit; faixa listrada como assinatura)~~ **Base substituída por D-T25** em 21/11. As identidades de A e B continuam como dados de demonstração | Histórico |
| D-T26 | Convenções do termômetro (T07): 120:00 ainda vale e 120:00,001 é desatualizado; horário até 60 s no futuro é aceito, além disso é inválido; dado inválido = Desatualizado; falha de leitura = "não foi possível consultar" (nunca Sem fila); horário semanal em America/Fortaleza, até 4 intervalos por dia, abre no início e fecha no fim, intervalo pode passar da meia-noite | Derivadas do guia e dos requisitos de Jp; detalhes e testes em `FILA.md` |
| D-T27 | A página não confia no relógio do aparelho: o tempo é ancorado no `serverNow` recebido, e o tempo decorrido é o maior entre o relógio monotônico e a diferença do relógio de parede. Em `changesAt` os minutos somem na hora e a página consulta `GET /api/fila`. Revalida também ao voltar para a aba, ao reconectar, ao restaurar a página e a cada 60 s com a aba visível | Um timer sozinho pode ficar suspenso; o erro sempre esconde a estimativa cedo, nunca a mostra vencida |
| D-T28 | Demonstração antes da T08 por `npm run dev:fila`: só barbearias de `scripts/dev-shops.ts` e banco local (`assertLocalDatabase`); sem rota pública de depuração e sem relógio ajustável por parâmetro | Pedido de Jp na T07 |
| D-T29 | Painel da fila (T08): só três ações (salvar espera, Sem fila = espera 0, pausar); estados derivados nunca são escolhidos. Gravação condicionada à `revision` vista pela pessoa (migration `0005`), dentro de `withStaffLock("queue.operate")`, com relógio do servidor e auditoria `queue.updated` na mesma transação | Evita sobrescrever atualização mais recente sem infraestrutura nova; dono e barbeiro operam a fila (§3) |
| D-T30 | `GET /api/painel/fila` fica fora do portão `/painel` do proxy e lê a sessão com `touch: false` | A consulta automática do painel não registra atividade, então não mantém a sessão viva (requisito da T05) |
| D-T31 | Campo de espera vazio depois de pausa ou com informação vencida; rascunho guardado só na aba (`sessionStorage`, 2 h) quando a sessão expira, devolvido sem salvar; sem reenvio automático depois de falha de rede | Nunca republicar estimativa antiga como observada agora; nunca publicar observação antiga como atual |
| D-T32 | Logger central Pino 10.4.0 (`src/lib/logger.ts`), JSON em stdout, redação por caminho de senha/token/código/cookie/authorization; `LOG_LEVEL` (padrão `info`, `silent` em testes) | Guia §2.3; resolve P-T04 sem infraestrutura de observabilidade |
| D-T33 | Vitrine (T09): a URL é a única fonte da seleção (`/cortes?categoria=<slug>`). Vazio = sem filtro; valor malformado = aviso "filtro inválido", nunca usado em consulta; categoria bem formada mas sem cortes publicados = zero resultados; parâmetros desconhecidos são ignorados; parâmetro repetido usa o primeiro. Detalhe em `/cortes/<slug>` (slug único por barbearia) | Compartilhar, recarregar e Voltar/Avançar recompõem a mesma seleção sem estado no cliente |
| D-T34 | Migration `0006` editada à mão depois do `drizzle-kit generate`: `slug` criado nulo, preenchido nas linhas existentes (`corte-<id>`) e só então exigido; a unicidade `(id, shop_id)` vem antes da chave estrangeira das fotos. Cortes existentes ficam em rascunho | Nada vira público pela migration; o SQL gerado falharia com dados existentes |
| D-T35 | Limites de imagem (T10): até **8 MB** por envio (o proxy do Next guarda só 10 MB do corpo e corta o resto sem erro; `serverActions.bodySizeLimit` = 9 MB); formato reconhecido pelo **conteúdo decodificado** (JPEG, PNG ou WebP; SVG, GIF, HEIC/AVIF, TIFF e animação recusados); até 40 MP e 8000 px por lado; mínimo de 320 px (foto) e 64 px (logo). Saída WebP: original privado até 2400 px, cópia pública até 1600 px, logo até 512 px | Ajustáveis depois do piloto. Os bytes enviados nunca são gravados como chegaram: orientação aplicada e metadados (EXIF/GPS/XMP/ICC) removidos já no original privado |
| D-T36 | Chaves de armazenamento geradas no servidor, sob `shops/<shop_id>/` (CHECK no banco); cópia pública com chave aleatória **nova a cada publicação** | Uma URL de antes de uma revogação nunca volta a funcionar; o navegador não escolhe caminho nem nome |
| D-T37 | Regras da autorização garantidas também no PostgreSQL (migration `0007`): cópia pública só com autorização ativa; revogação só depois de retirar a cópia; a autorização só recebe a revogação, uma vez; linha de mídia não é apagada fisicamente | O serviço confere antes, e o banco recusa mesmo que o código erre |
| D-T38 | Fila de objetos a apagar (`media_object_cleanup`): linha "pending" antes de gravar um objeto e "remove" na transação que deixa de referenciá-lo; `npm run media:cleanup` apaga o objeto e depois a linha. Leitura privada por URL assinada de 300 s; objeto público com `max-age=600`; fotos enviadas sem o otimizador de imagem do Next | Uma interrupção deixa no máximo um objeto órfão sem referência, removido depois. Janela residual descrita em `MIDIA.md` §4 |
| D-T39 | SEO essencial (T11): canonical = esquema (`http` só com `APP_ENV=local`) + **cabeçalho `Host`** validado (a mesma regra do `getCurrentShop`, nunca `X-Forwarded-*`) + caminho canônico. Mantém a porta que o navegador usou; `www.<raiz>` vira `<raiz>`; host ou caminho inválido → sem canonical | Coerente por host confiável, sem link apontando para outro servidor |
| D-T40 | Indexação decidida **no proxy, na hora da requisição**: `X-Robots-Tag: noindex, nofollow` em tudo enquanto não indexável e sempre nas rotas privadas; `robots.txt` respondido pelo proxy (mesmo corpo para todos os hosts de um ambiente); `X-App-Env` indica o ambiente. Sem sitemap até existir domínio | Um HTML pré-renderizado com outro ambiente não escapa; um Route Handler `robots.txt` seria pré-renderizado no build (detalhes em `PLATAFORMA.md` §4) |
| D-T41 | 404 reais no proxy: `/cortes/<slug>` sem corte publicado da barbearia do host (uma consulta por `tenantDb`, só nesse caminho; falha do banco deixa a página mostrar "indisponível") e caminhos desconhecidos no host da plataforma (lista em `src/server/tenant/platform-paths.ts`) | Resolve P-T05 e parte de P-T07. Uma rota nova da plataforma precisa entrar na lista |
| D-T42 | Leituras públicas por `publicRead(shopId)`: limite por barbearia (3 simultâneas, 20 na espera, 2 s) e pool próprio (5 conexões); passado o limite, "indisponível" sem erro 500 | Auditoria de 04/12, achado 3 (plano C1.3). Detalhes em `SEGURANCA.md` |
| D-T43 | Cache em memória dos dados da fila (2 s por barbearia, chamada única, invalidado pelo painel) e da barbearia por endereço (30 s; desconhecida 5 s). O estado da fila é recalculado com o relógio a cada requisição | Plano C1.1; o proxy consultava o banco em toda requisição |
| D-T44 | Limite por IP e endereço (120/min) só com `TRUSTED_CLIENT_IP_HEADER`, o cabeçalho que o proxy reverso sobrescreve; sem ele, nenhum limite por IP | Plano C1.2. Limitar só por barbearia deixaria uma pessoa bloquear a barbearia para todos |
| D-T45 | Cabeçalhos de segurança pelo proxy; CSP sem nonce (`'unsafe-inline'` em `script-src`), começando em `report-only` (`CSP_MODE`) | Plano C1.5. O guia do Next 16 diz que o pré-render parcial é incompatível com CSP por nonce; modo de bloqueio conferido no navegador sem violações |
| D-T46 | Argon2 com limite global por processo (4 simultâneos, 64 na espera) | Revisão de 09/12: login sem sessão com nomes aleatórios podia esgotar a memória |
| D-T47 | Corpo acima de 64 KB só no painel com sessão válida (413/411 no resto) | Revisão de 09/12: o limite de 9 MB das Server Actions vale para todas as ações |
| D-T48 | Pools, caches e limites guardados por processo em `globalThis` (`src/lib/process-singleton.ts`); recusas reconhecidas pelo nome do erro | O Next carrega o mesmo módulo em vários pacotes do servidor (achado pelos testes HTTP em 09/12) |
| D-T49 | **Retenção do Pix de 30 min** (configurável de 30 a 60), igual ao vencimento da cobrança, no lugar dos 10 min do guia. Pix exige `agora + 30 min + antecedência ≤ T`. Encaminha a A20; falta a prova no provedor. O código cita um "plano da equipe de 12/12", que não está no repositório | O Mercado Pago documenta mínimo de 30 min. **A confirmar por Jp**, porque muda uma regra do guia |
| D-T50 | **RLS** (`ENABLE` + `FORCE`, política por `app.shop_id`) nas 11 tabelas de agenda, clientes, fila e pagamentos, sempre via `withShopRls`. As 17 tabelas restantes **não** têm (P-T13) | Guia §2.4; testado com uma role sem `BYPASSRLS` |
| D-T51 | Reserva dupla impedida no banco por exclusion constraint (`btree_gist`) sobre o profissional e o intervalo ocupado | Garantia do PostgreSQL sob concorrência |
| D-T52 | Mercado Pago por OAuth em cada barbearia, **só sandbox** (`PAYMENTS_MODE=sandbox` por padrão). Tokens cifrados (AES-256-GCM); webhook com assinatura, deduplicação e releitura no provedor; reembolso com novas tentativas | Guia, Fase 3. Sem credenciais e sem prova real (P-T20) |
| D-T53 | 2FA por aplicativo (TOTP) com 10 códigos de recuperação; segredo cifrado com `AUTH_SECOND_FACTOR_KEY`; a sessão só nasce depois do código; até 3 tentativas por desafio de 5 min | Implementa a D-J21 |
| D-T54 | App instalável (PWA) por barbearia; o service worker guarda só a página offline e os ícones | Nenhum dado de barbearia em cache no aparelho |
| D-T55 | **Site de teste na Vercel com Supabase** (banco em `us-west-2`; funções em `pdx1`, `vercel.json`). Não é o ambiente do guia (VPS em São Paulo; Vercel e Neon só para preview) | Escolha vista nos commits; autorização e uso **a confirmar por Jp** (P-T23) |
| D-T56 | Migrations `0011` a `0015` integradas; os números `0008` a `0010` ficaram reservados para a operação local (P-T21). O PR 26 traz `0016` e `0017` | Trabalho de dois agentes em paralelo |
| D-T57 | Fluxo de branches: `feat/**` → `develop` → `main`. A CI roda nas quatro famílias (`main`, `develop`, `feat/**`, `fix/**`) e inclui Playwright + axe-core | Visto nos PRs 16 a 24 e em `ci.yml` |
| D-T58 | **Uma regra só para a espera no site e no painel** (`src/server/queue/effective-report.ts`), com o campo público `view.calculated` em `GET /api/fila` | O painel mostrava o valor digitado e o site o calculado (D-J18). A regra não mudou; só o painel passou a segui-la. Detalhes em `FILA.md` §6 |
| D-T59 | **Ajustes em seções:** `/painel/agenda` é um índice e `?secao=` abre um assunto por vez. A seção só aparece quando os dados do dono foram carregados (`panel.setup`); salvar volta para a mesma seção | A página tinha 6,1 telas a 360 px. Sem rota nova e sem mudar permissões |
| D-T60 | Recusa 404 do proxy em HTML, com "Ir para o início", só para navegação (`Accept: text/html`) num endereço que existe. HTML fixo, sem dado do pedido nem da barbearia; APIs e hosts desconhecidos seguem em texto puro | Endereço digitado errado deixava a pessoa numa página sem saída |
| D-T61 | Letreiro da inicial (Figma "letreiro"): seis estados com as palavras do Figma; cor escura derivada da cor da barbearia (`signColor`: pares exatos do Figma, senão HSL com saturação ≤ 0,4 e luminosidade 0,1, com contraste AA para o branco); "próximo horário livre" = o primeiro início livre de qualquer barbeiro, no serviço mais curto dele, em até 7 dias | Figma C1; nenhuma regra nova de fila ou de agenda |
| D-T62 | Grade de horários (Figma C7): `dayGrid` devolve todos os inícios do dia, livres e ocupados; a página e `GET /api/horarios` mostram os ocupados riscados, sem dizer de quem é a reserva. Só os dias em que algum barbeiro trabalha aparecem. A reserva continua conferindo o horário no servidor | Figma: "Substitui a roleta: todos os horários ficam visíveis" |
| D-T63 | Categorias do filtro na ordem da própria vitrine (posição do primeiro corte, depois o nome), e não mais em ordem alfabética | Figma C2 |
| D-T25 | Base clara (D-J12): tema padrão neutro (branco, `#F6F7F8`, texto `#1C1F23`, grafite `#262A2F` no lugar da cor); a cor da barbearia aparece só na linha fina do topo, no monograma e no botão principal; sem faixa listrada nem cartão na seção "Sobre"; campos com borda de 1 px. Barbearia C fictícia demonstra a base com uma cor própria, sem alterar A e B | Mudança só de tokens e marcação; o mecanismo de tema e a autenticação não mudaram. Contraste mínimo de texto 6,91:1 |

### Reprodução de D-T14 (17/11/2026)

- **Ambiente:** Linux 7.0, Node 26.13.0, Next.js 16.4.6 (`next start`, build de produção), PostgreSQL 18 local com as barbearias de teste `a` e `b`, `PLATFORM_ROOT_DOMAIN=barbearia.test`.
- **Comando:** `next start -p 3197 -H 127.0.0.1`, depois `curl -H 'Host: a.barbearia.test' http://127.0.0.1:3197/` e o mesmo com `Host: barbearia.test`.
- **Resultado:** barbearia **404**, plataforma 200. Repetido com `-H localhost` (porta 3196): barbearia **200**, plataforma 200.
- **Antes da correção D-T16** o log mostrava a tentativa de proxy externo; na versão atual o 404 ocorre sem mensagem no log.
- **Alcance:** só esta combinação de versão e ambiente. Não foi testado `-H ::1`, IP de rede, contêiner nem proxy reverso. Validar de novo na infraestrutura real (P-T02).

## 9. Revisões de segurança

| Data | Escopo | Ferramenta | Resultado |
|---|---|---|---|
| 17/11/2026 | Diff `1d408f7..179e37d` (T04: proxy, resolução por host, páginas de tenant, testes) | `/security-review` (embutido no Claude Code), com subagente de análise | **Nenhum achado reportado nesta execução.** Critério da ferramenta: só vulnerabilidades altas ou médias, com confiança ≥ 8/10 após filtragem de falsos positivos; exclui por regra negação de serviço, limitação de taxa, falta de hardening e arquivos de teste. Pontos examinados: acesso à rota interna, headers forjados, SSRF por rewrite, cache entre hosts, injeção. **Limites:** análise estática por LLM, só sobre o diff; não é pentest nem revisão humana; não cobre infraestrutura, proxy reverso nem CDN |
| 17/11/2026 | Diff `139c9b0..5e64ab2` (T05: autenticação, sessões, limite, recuperação, equipe, proxy) | `/security-review` (embutido), com subagente de análise | **Nenhum achado reportado nesta execução** (mesmo critério da T04: alto/médio, confiança ≥ 8/10). Observação abaixo do limiar: dono pode desativar/encerrar sessões de outro dono (relevante só quando houver múltiplos donos). Limites: análise estática por LLM sobre o diff; não é pentest nem revisão humana |
| 21/11/2026 | Diff `origin/main..4a918c9` (T07: `GET /api/fila`, leitura pública, tabelas da fila, comandos; inclui a base clara, que é só visual) | `/security-review` (embutido), com subagente de análise | **Nenhum achado reportado nesta execução** (mesmo critério: alto/médio, confiança ≥ 8/10). Pontos examinados: revalidação Host × segmento na nova rota, rota interna bloqueada no proxy, `shopId`/headers do navegador ignorados, seleção explícita dos campos públicos, `private, no-store`, escopo `shop_id` em `tenantDb.queue`, SQL parametrizado, validação estrita, restrições dos comandos de desenvolvimento, ausência de HTML injetado. Limites: análise estática por LLM sobre o diff; não é pentest nem revisão humana; não cobre proxy reverso, CDN nem cache em staging (P-T01/P-T02/A07) |
| 21/11/2026 | Diff `4562f68..7aa4b91` (T08: `reportQueueAction`, `reportQueue` com revisão e auditoria, `GET /api/painel/fila`, painel, logger, extração de `requireActionSession`) | `/security-review` (embutido), com subagente de análise focado nas novas mutações | **Nenhum achado reportado nesta execução** (alto/médio, confiança ≥ 8/10). Pontos examinados: barbearia da sessão = barbearia do Host (escrita de A em B impossível), campos de autoridade descartados pelo Zod, horário do servidor, releitura de papel/ativo na transação, CSRF (Origin = Host; outra origem também barrada pelo Next), revisão atômica, SQL parametrizado, rota privada fora do portão com 401/403 e `private, no-store`, rota interna bloqueada, ausência de HTML injetado, `sessionStorage` só com o valor digitado, logs sem segredos nem dados pessoais, refatoração sem enfraquecer as ações de equipe. Limites: análise estática por LLM sobre o diff; não é pentest nem revisão humana; não cobre staging |
| 22/11/2026 | Diff `1e6a168..HEAD` (T10: envio e reprocessamento, armazenamento local/R2, URLs assinadas, autorização e revogação, publicação, logo, ações do painel, rotas de mídia, migration `0007`) | `/security-review` (embutido), com subagente de análise; mais um revisor focado no caminho do original privado até a publicação | **Nenhum achado reportado nesta execução** (alto/médio, confiança ≥ 8/10). Pontos examinados: leitura do original de outra barbearia, travessia de caminho no driver local, barbeiro ou dono desativado, ids adulterados, cópia pública sem autorização, XSS por upload, metadados/GPS, SQL, logs, limpeza. O revisor focado achou 1 problema médio de privacidade e 3 baixos: 3 corrigidos e 1 documentado como limite (`STATUS.md`). Limites: análise estática por LLM; não é pentest nem revisão humana; não cobre o R2 real, o proxy reverso nem a CDN |
| 29/11/2026 | Diff `a89aa5e..HEAD` (T11: `site-env`, campos públicos da barbearia, `src/server/seo/*`, proxy com `X-Robots-Tag`/`X-App-Env`/`robots.txt`, 404 de P-T05 e P-T07, links de demonstração, bloco de endereço e horário) | `/security-review` (método embutido), com subagente de análise | **Nenhum achado reportado nesta execução** (alto/médio, confiança ≥ 8/10). Pontos examinados: injeção de host no canonical e nos links de demonstração (o atacante só controla a porta numa requisição feita por ele mesmo; páginas `private, no-store`), XSS em `wa.me`/`tel`/`mailto` (só dígitos validados três vezes), oráculo de existência no 404 (rascunho, outro corte e inexistente respondem igual), desvio das rotas privadas pela lista da plataforma ou pelo `robots.txt`, cabeçalhos sem segredo, SQL parametrizado, leitura do endereço e do horário só por `tenantDb`. Limites: análise estática por LLM; não é pentest nem revisão humana; não cobre proxy reverso, CDN nem staging |
| 09/12/2026 | Diff `main..fix/auditoria-seguranca` (correções da auditoria: cache e limite por barbearia, pool público, limite por IP, cabeçalhos e CSP, limite de corpo, limite de Argon2, singletons por processo, overrides de dependências) | `/security-review` (método embutido), com subagente de análise | **Nenhum achado reportado nesta execução** (alto/médio, confiança ≥ 8/10). Pontos examinados: vazamento entre barbearias pelos caches (chaves, invalidação, identidade depois do cache), desvio de login ou de autorização pelo proxy, pelo limite de Argon2 e pelos fallbacks, confiança no cabeçalho de IP, CSP, `globalThis`, logs e overrides. Abaixo do limiar: barbearia nova aparece em até 5 s quando criada dentro de transação; envio sem `Content-Length` em rota pública recebe 411. Limites: análise estática por LLM; não é pentest nem revisão humana; não cobre proxy reverso, CDN nem staging |
| 12–17/12/2026 | PRs 16 a 23 (agenda, Pix, 2FA, edição pelo dono, reserva em passos) | Nenhuma revisão formal registrada | **Pendente (P-T22).** O PR 16 relata uma revisão própria que achou e corrigiu um CSRF no OAuth (`254ca21`) e lista o `/security-review` como pendência; o PR 17 diz que não o executou; os PRs 19, 21 e 23 não o mencionam. Nenhum PR teve revisão de outra pessoa no GitHub |
| 17/12/2026 | PR 26 (conta do cliente), **não integrado** | `/security-review`, segundo o texto do PR | Um achado médio, corrigido no próprio PR: conta criada com o telefone de outra pessoa veria as reservas dela (`bookings.by_account`, migration `0017`). Não conferido por nós |

## 10. Pendências que afetam tarefas próximas

| ID | Pendência | Bloqueia |
|---|---|---|
| A07 | Cadeia de proxy confiável em produção (Traefik/Coolify) e domínio raiz real. O site de teste usa a Vercel (D-T55) | Fechar T04 para staging/produção (não bloqueia local) |
| P-T01 | **Mitigada (09/12):** o teste HTTP exige `private`/`no-store` em páginas e APIs. Texto original: `Vary: Host` ausente nas páginas renderizadas (Next 16.4.6). Hoje não há risco de dados: as páginas da barbearia são `private, no-store`, e caches HTTP usam o host na chave. A página estática da plataforma sai com `s-maxage` de 1 ano | Antes de pôr CDN/cache compartilhado na frente: confirmar que ele usa o host na chave ou que o proxy reverso acrescenta `Vary: Host` |
| P-T02 | Validar na infraestrutura real (staging): endereço de escuta do Next, comportamento do rewrite atrás do proxy reverso, `private, no-store` nas páginas da barbearia e chave de cache/CDN por host. Não ampliar a exposição de rede para contornar D-T14 | Staging (não bloqueia o desenvolvimento local) |
| A04-det | **Resolvida (Jp, 17/11):** sessão 8 h/60 min, limite 5/15/15, recuperação manual com código de 15 min. Implementada localmente (T05), ver `AUTENTICACAO.md`. Restam: operadores autorizados, registro do canal verificado, dono agindo sobre outro dono (decidir com múltiplos donos), limite por IP (A07), lista ampla de senhas vazadas | Piloto |
| A05-det | **Resolvida na T07** (D-T26, D-J13). Restam feriados e datas especiais e a validação com o piloto | Piloto |
| P-T04 | **Resolvida na T08** (D-T32): logger Pino central com redação. Pendente só o destino dos logs em produção (Fase 0) | — |
| P-T05 | **Resolvida na T11 (D-T41).** Texto original: detalhe de corte inexistente (ou de outra barbearia) responde **200** com o estado "Corte não encontrado", sem dados de outra barbearia: com Cache Components o `notFound()` durante o streaming responde 200 (mesma causa de D-T09). O site inteiro já é `noindex` | Antes da T11 (SEO): decidir se o proxy confere o corte para um 404 real |
| P-T06 | **Parcialmente resolvida na T10:** editor com auditoria e reaproveitamento do rótulo da categoria. Resta o CHECK de tamanho no banco. Texto original: gestão de cortes pelo painel (texto, publicação, ordem) e fotos com autorização: T10. Quando existir editor: auditar as gravações (como `shop:branding`), reaproveitar o rótulo de uma categoria já existente (hoje dois rótulos com o mesmo slug mostram o menor no filtro) e considerar CHECK de tamanho de nome/descrição/alt no banco (hoje só o Zod limita) | T10 |
| P-T07 | **09/12:** aviso `<noscript>` e `X-Powered-By` removido; restam os cabeçalhos internos de rewrite (usados pelo roteador do cliente). **Parcialmente resolvida na T11 (D-T41):** caminho desconhecido da plataforma → 404. Continuam os cabeçalhos de rewrite e o texto de carregamento sem JavaScript. Texto original: observado pelo revisor da T09, mas anterior a ela: as respostas expõem os cabeçalhos `x-middleware-rewrite`/`x-nextjs-rewritten-path` com o caminho interno (`/<host>/…`, cujo acesso direto já dá 404); o host da plataforma responde 200 vazio com `noindex` para caminhos desconhecidos; sem JavaScript, aparece o texto de carregamento do streaming | Avaliar com a infraestrutura (Fase 0/T11); nenhum dado de barbearia exposto |
| LEMBRETE | O lembrete aos 60 min é só visual, no painel aberto. Não há aviso com o navegador fechado (WhatsApp oficial é Fase 2) | Validar no piloto se basta |
| A06 | **Resolvida (Jp, 22/11, D-J15)** e implementada localmente na T10. Resta a prova no R2 de teste (P-T08) | — |
| P-T08 | Prova real no Cloudflare R2: bucket de teste autorizado, token restrito aos dois buckets, URL pré-assinada e sua expiração, cópia pública com cache, domínio público | Staging/piloto (Fase 0) |
| P-T10 | Prova da instrução de não indexar num staging real: o proxy reverso precisa preservar `Host`, `X-Robots-Tag` e `X-App-Env` (P-T02) | Staging (T12) |
| P-T11 | Dados reais de publicação de cada barbearia (nome, endereço, contato e horário aprovados pelo dono) e o contato confirmado da plataforma; mudar a indexação real só com domínio de produção e aceite | Piloto |
| P-T12 | **Resolvida em 09/12** (overrides, `npm audit` na CI; ver `SEGURANCA.md`). Texto original: `npm audit` (02/12): 0 em produção (`--omit=dev`); 5 em desenvolvimento. A crítica é `cross-spawn` 7.0.6 (GHSA-ghv9-86vm-4v8m, injeção de comando **no Windows**, via ESLint); as 4 moderadas vêm do `esbuild` usado pelo `drizzle-kit`. A correção do `cross-spawn` (7.1.x) foi publicada em 28–29/11, com várias versões em horas | Atualizar com revisão na tarefa de qualidade, antes de pôr `npm audit` como bloqueio na CI |
| P-T13 | **17 tabelas sem RLS**, entre elas `users`, `sessions`, `password_tokens`, `login_throttles`, `audit_events`, `user_second_factors` e `login_challenges`. No Supabase, o risco depende de configuração: conferir se a API pública (Data API) está fechada para o esquema e se o usuário da aplicação não tem `BYPASSRLS` | Qualquer dado real no Supabase |
| P-T14 | `npm run agenda:tasks` não tem quem o execute, e o script recusa banco que não seja local (`assertLocalDatabase`). Sem ele não há expiração de reserva sem pagamento, novas tentativas de reembolso, anonimização após 12 meses nem limpeza de eventos | Pix real e piloto |
| P-T15 | A recuperação do dono pela equipe (`auth:recover-owner`) não desliga o 2FA: sem o celular e sem os códigos, o dono fica sem acesso | Piloto |
| P-T16 | **Achado na leitura do PR 26 (20/12):** o limite de tentativas da conta do cliente grava o telefone em `login_throttles` (`cliente:<telefone>`). A linha só sai num login certo ou na troca de senha, e a anonimização não a alcança. Definir limpeza ou guardar só um hash | Integrar o PR 26, ou logo depois |
| P-T17 | Na Vercel há várias instâncias, e os limites e caches da D-T42 à D-T48 são **por processo**: não valem para o conjunto. Conferir também o `TRUSTED_CLIENT_IP_HEADER` (sem ele não há limite por IP) | Uso do site de teste além da equipe |
| P-T18 | Botão "Sair" na Vercel: o POST vazio chega sem `Content-Length` e recebe 411 (efeito da D-T47). A correção (campo oculto) está **só no PR 26**; a `main` continua sem ela | Site de teste a partir da `main` |
| P-T19 | Os 8 testes de mídia que os PRs relatam falhar no Windows, por causa do separador `\`. Na CI (Linux) passam | Quem desenvolve no Windows |
| P-T20 | Prova no Mercado Pago em sandbox: credenciais, assinatura do webhook, `date_of_expiration`, mínimo de 30 min e e-mail do pagador | Pix |
| P-T21 | Branch `feat/opencode-operacao-local` (instalação no Windows da barbearia, licença offline, backup e túnel): sem PR, parada em 12/12 e com conflito em 5 arquivos. Decidir se esse modelo de produto continua. Se trouxer migrations `0008` a `0010`, reordenar o `_journal.json` | Decisão de Jp e Matheus |
| P-T22 | Revisar os PRs 16 a 23 (`/security-review` e leitura humana), com atenção a pagamento, OAuth, webhook e 2FA | Piloto |
| P-T23 | Local dos dados: o banco do site de teste fica nos EUA. Decidir hospedagem e tratamento de dados pessoais antes de clientes reais. Há uma conta de teste no Supabase, criada na validação do PR 26 | Piloto |
| P-T24 | Regras de sinal ainda abertas: quando termina o sinal reforçado de 30% (hoje, após um atendimento concluído ou o perdão); complemento por Pix quando o crédito de uma remarcação tardia fica menor que o sinal; relação entre a tolerância de 5 min (D-J24) e o T+10 da retenção automática, que segue em `payments/policy.ts` | Pix |
| P-T25 | **UX, para decidir:** (1) retomar uma pausa exige digitar a espera, mesmo com o cálculo pela agenda ativo (regra da T08); (2) horários dos profissionais digitados como texto ("09:00-12:00"); (3) o aviso "Salvo" volta ao recarregar, porque fica no endereço (`?aviso=`); (4) na home, serviços repetidos por profissional; (5) na reserva de quem já chegou, o botão "Cancelar" abre uma tela que só oferece "Cliente ausente" | Não bloqueia; (1) muda regra e depende de Jp |
| P-T09 | Execução periódica de `npm run media:cleanup` (executor de tarefas) e purga de CDN depois de retirar/revogar | Piloto |
| P-T03 | **09/12, plano C1.7:** recomendação em `SEGURANCA.md` §6 (exceção centralizada para a sessão; usuários no `tenantDb` junto com a decisão D2). Texto original: `src/server/auth/` consulta `users`, `sessions`, `login_throttles` e `password_tokens` com `getDb()` e filtro explícito de `shop_id` (chaves compostas `(user_id, shop_id)` e testes A/B), **sem** passar por `tenantDb`, como pede o guia §2.4 item 2. Não estava registrado como exceção (achado em 18/11) | Decidir: mover para `tenantDb` ou documentar a exceção centralizada. Não bloqueia a T07; resolver antes da RLS (Fase 2) |
| A01 | Documentos de origem e design (continuam ausentes) | Layout definitivo. A base clara (`docs/design.md`, D-J12/D-T25) foi aprovada por Matheus **como modelo inicial** (D-J16); o aceite tela a tela continua pendente. Pendente também: decidir se a base minimalista aceita modo escuro ou fundos coloridos por barbearia |
| PILOTO | Antes do piloto: operadores autorizados à recuperação; registro do canal verificado do dono; limpeza e retenção de `sessions`, `login_throttles`, `password_tokens` e auditoria; verificação de senhas comprometidas; HTTPS real, proxy reverso e cache (A07/P-T01/P-T02) | Piloto |
