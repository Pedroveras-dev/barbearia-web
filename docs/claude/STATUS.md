# Estado do trabalho — Barbearia Web

Atualizado em: 17/11/2026 (America/Fortaleza), sessão 1 do Claude Code (3ª entrega: T05 local — autenticação e papéis).
Responsável pela próxima atualização: integrante que iniciar a próxima sessão.
Decisões, regras e arquitetura adotadas: [`DECISOES.md`](DECISOES.md). Skills: [`SKILLS.md`](SKILLS.md).

## Estado confirmado

- Fontes atuais (Jp, 17/11): guia + decisões confirmadas em `DECISOES.md` + estado verificado do repositório.
- **Continuam ausentes:** `navalha_barber-final.zip`, `PRODUCT.md`, `AGENTS.md` da equipe, `docs/business-rules.md`, `docs/architecture.md`, `docs/roadmap.md`, `docs/design.md`, `docs/design-reference.html`, `docs/planejamento-funcionalidades.md`.
- `~/Downloads/Barbearia_Web_Claude_Code_30_11_2026.zip` foi conferido: é idêntico, byte a byte, ao pacote documental já commitado (8 arquivos).
- Fundação local da Fase 1 a partir do scaffold oficial do Next 16.4.6, não do ZIP do guia.
- Código enviado ao GitHub (repositório privado, 17/11/2026). Nada foi implantado. Fase 0 (servidor, HTTPS, backup, contas de teste): **nada iniciado**.

## Recorte de entrega

Meta: 30/11/2026, America/Fortaleza — **Fase 1 vendável**, condicionada a progresso comprovado e operação mínima (D-J03).
Equipe e capacidade: **pendentes** (D-J04). Planejamento por frentes; nenhuma pessoa ou hora presumida.
Fases 0 a 5 concluídas: **não comprovado**.

### Riscos do prazo (atualizado com evidências de 17/11)

| Risco | Situação | Efeito |
|---|---|---|
| Capacidade da equipe desconhecida | Aberto | Não é possível confirmar 30/11. Em 17/11 foram concluídas localmente T00, T01 e T04 e parte de T03 |
| Design ausente (A01) | Aberto | Telas da Fase 1 com tokens provisórios; layout definitivo depende de fonte ou aprovação de Jp |
| Infraestrutura/domínio (Fase 0, A07) | Não iniciado | Staging, HTTPS, backup e restore ficam sem prazo até haver acesso. **Bloqueia a publicação**, não o desenvolvimento local |
| Comportamento do Next 16 (rewrite, Vary) | Mitigado localmente | Achado e corrigido por teste HTTP; restrição observada D-T14 (com reprodução) e pendências P-T01/P-T02 para staging |

## Trabalho atual

Branch: `feat/t05-auth`. Base: `feat/t04-host-resolution`.
Remoto: `https://github.com/Pedroveras-dev/barbearia-web` (privado), configurado e com push em 17/11/2026, autorizado por Jp: `main` (`ccfdb6b`), `feat/t01-local-foundation` (`1d408f7`), `feat/t04-host-resolution` (`1ef48ce`), `feat/t05-auth` (`24c20b7`), todas com upstream. Sem force-push, merge ou deploy.
**CI no GitHub: ainda não executada.** O workflow dispara em `pull_request` e em push para `main`, e `main` ainda não contém `.github/workflows/ci.yml`; o push das branches de tarefa não dispara. Para rodar, é preciso abrir um PR (ex.: `feat/t05-auth` → `main`) — ação ainda não autorizada.
**Próxima tarefa executável:** confirmar no `02_PROGRAMADO.md` a próxima da Fase 1 (provável T06/T07: dados da barbearia e fila com a proposta A05). Pendentes de T05 antes do piloto: lista de operadores autorizados, registro do canal verificado, limpeza de tabelas, senhas vazadas.

## Registro de tarefas

| ID | Frente | Estado | Evidência | Próximo passo |
|---|---|---|---|---|
| T00 | Produto/coordenação | Implementada localmente | Inventário; decisões A01, A03–A07 respondidas por Jp em 17/11 | Revisão da equipe |
| T01 | Infra/qualidade | Implementada localmente | `npm run check` exit 0; `npm ci` reproduzido em clone limpo com Node 24 | Executar a CI no GitHub após o primeiro push autorizado |
| T03 | Backend/dados | Em andamento | `tenantDb` + 8 testes A/B (Postgres real) | Estender a cada nova tabela |
| T04 | Backend/dados | **Implementada localmente** | 97 testes unit/integração + 19 testes HTTP; 2 testes de mutação; `/security-review`: nenhum achado reportado nesta execução | Proxy confiável e domínio real (A07) antes do staging |
| T12 (parcial) | Infra/qualidade | Em andamento | `.github/workflows/ci.yml` preparado e simulado localmente | Rodar no GitHub; staging e backup dependem da Fase 0 |
| T05 | Backend/dados + interface | **Implementada localmente** | `npm run check` exit 0: 179 testes unit/integração + 31 HTTP; 5 mutações detectadas; navegador (login, erro, expiração, saída, 360 px, teclado); `/security-review`: nenhum achado reportado. Detalhes em `AUTENTICACAO.md` | HTTPS/proxy real em staging (P-T02); revisão humana |
| T02, T06–T11, T13, T14 | — | A iniciar | — | — |

Estados permitidos: a iniciar, em andamento, bloqueada, implementada localmente, validada em staging, aceita.

## Entrega de 17/11 (3ª rodada — T05)

- Commits: `139c9b0` (ajustes de registro da T04), `1689f1b` (schema, migration, regras puras), `3ede494` (servidor: login, sessão, limite, equipe, recuperação), `5e64ab2` (interface e proxy) + commit de docs.
- Testes: unit 124 (regras de senha, sessão, papéis, origem, tokens, config); integração 55 com PostgreSQL real (login, limite com 20 tentativas paralelas, expiração, revogação, sessão de outra barbearia, último dono sob concorrência, código expirado/reusado/de outra barbearia/concorrente, auditoria append-only); HTTP 31 (cookie `__Host-`, 303/403, headers forjados, logout, origens recusadas).
- Mutações detectadas: limite ignorando bloqueio (3 falhas), sem trava da barbearia (1), sem checagem de sessão estrangeira (1), código reutilizável (2), sem checagem de papel na transação (3).
- Navegador (Next dev, `demo.localhost`, banco dev): definir senha com erro de senha curta; login com erro genérico e correto; criação de barbeiro com código; expiração por inatividade (sessão envelhecida 61 min no banco dev) → mensagem; saída → mensagem; 360 px sem rolagem horizontal, botões ≥ 56 px, login só com teclado; sem erros no console/servidor.
- Problema real achado no navegador e corrigido: `redirect()` em Server Action com JS caía no 404 (D-T20).
- TDD: aplicado com falha observada para as regras puras; os testes da camada com banco foram escritos depois do código e compensados pelas mutações acima.
- Banco dev: migration `0001` aplicada; barbearia fictícia `demo` criada por `shop:create`. `barbearia-a`/`barbearia-b` antigas seguem sem dono.
- `.claude/launch.json` (servidor de preview local) criado e **não** commitado.

## Entrega de 17/11 (2ª rodada)

| Área | Arquivos | Motivo |
|---|---|---|
| Resolução por host | `src/proxy.ts`, `src/server/tenant/{host,routing,resolve}.ts`, `src/lib/hostname.ts`, `src/lib/env.ts` | Host → plataforma ou barbearia; rejeição segura; só o header `Host` |
| Páginas | `src/app/(platform)/page.tsx`, `src/app/(tenant)/[domain]/page.tsx`, `src/app/not-found.tsx` | Separação plataforma/barbearia; 404 em pt-BR |
| Feature | `src/features/shops/{index.ts,server/current-shop.ts}` | Revalidação Host × segmento interno na página |
| Slug | `src/server/platform/shop-input.ts` | Mínimo de 1 caractere, para `a.barbearia.test` (D-T15) |
| Testes | `tests/unit/tenant-*.test.ts`, `tests/integration/host-resolution.test.ts`, `tests/e2e/*` | A/B, headers falsificados, sufixos enganosos, rota interna |
| CI | `.github/workflows/ci.yml` | `npm ci` + `npm run check` com Postgres temporário |
| Docs | `docs/claude/{DECISOES,SKILLS,STATUS}.md`, `CLAUDE.md`, `.env.example` | Decisões de Jp, skills, estado |

## Comandos e testes executados (17/11/2026)

| Comando | Resultado |
|---|---|
| `npx vitest run --project unit` | 74 testes OK (host, rotas, slug, ID) |
| `npx vitest run --project integration` | 23 testes OK (A/B no Postgres real, `getCurrentShop` com segmento adulterado e headers forjados) |
| `npm run test:e2e` (1ª execução) | **3 falhas reais**: rewrite virando proxy externo (404) e 500 com `X-Forwarded-Proto` forjado; 308 na barra final. Corrigido (D-T14, D-T16) |
| `npm run test:e2e` (2ª) | **1 falha**: `Vary: Host` descartado pelo Next. Tentativa via `next.config` sem efeito e revertida → pendência P-T01; teste passa a exigir `private, no-store` |
| `npm run test:e2e` (final) | 19 testes OK |
| Mutação 1: proxy confia em `X-Forwarded-Host` | 2 testes HTTP falharam (detectado) → restaurado |
| Mutação 2: sem bloqueio do segmento interno nem revalidação na página | 4 testes HTTP falharam (detectado) → restaurado |
| `npm run check` | **exit 0**: lint, typecheck, 97 testes, build, 19 testes HTTP |
| Simulação da CI (clone limpo, `node:24`, Postgres 18 descartável): `npm ci && npm run check` | **exit 0**: Node 24.22.3, npm 11.19.1, 97 + 19 testes |
| `/security-review` sobre `1d408f7..179e37d` | Nenhum achado reportado nesta execução (critério e limites em `DECISOES.md` §9; ref local temporária `origin/HEAD` criada só para a ferramenta e removida depois) |

**CI:** preparada, revisada e simulada localmente. **Não executada no GitHub** (não há remoto nem push autorizado).
**Não verificado:** navegador (páginas ainda são placeholders), staging, proxy reverso real.

## Testes de A/B e casos de borda (T04)

- Hosts `a.barbearia.test` e `b.barbearia.test` alternados: cada um recebe só a própria barbearia e os próprios cortes (integração + HTTP).
- Plataforma (`barbearia.test`, `www.barbearia.test`): página da plataforma, nunca de uma barbearia.
- Headers forjados (`X-Forwarded-Host`, `X-Forwarded-Proto`, `X-Shop-Id`, `X-Tenant`): ignorados.
- Sufixos enganosos e hosts inválidos (`a.barbearia.test.evil.tld`, `evilbarbearia.test`, `x.a.barbearia.test`, ponto final, porta inválida, userinfo, IPv6, não-ASCII, IP): 404 (ou 400 sem `Host`), sem dados.
- Barbearia inexistente (`c.barbearia.test`): 404 real, antes do streaming.
- Rota interna `/<host>/…` acessada diretamente (maiúsculas, `%2E`, barra final, a partir da plataforma ou de outra barbearia): 404, sem dados.

## Decisões e perguntas

Todas em [`DECISOES.md`](DECISOES.md). Resumo do que mudou nesta rodada: D-J01 a D-J10 (confirmadas por Jp), papéis (A04), proposta da fila (A05), contrato de cortes, D-T09 a D-T18, P-T01.

### Bloqueios reais da próxima tarefa (T05)

Nenhum bloqueio total. A parte central de T05 pode avançar com a matriz confirmada. Dependem de decisão **antes do piloto**, mas não de começar:

1. Recuperação de acesso do dono (sem e-mail/WhatsApp automatizado na Fase 1: procedimento manual pela equipe?).
2. Duração e expiração da sessão; limite de tentativas de login.

## Evidências a preencher durante o desenvolvimento

- Branch e commits: `main` → `ccfdb6b`; `feat/t01-local-foundation` → `5a65221`, `1d408f7`; `feat/t04-host-resolution` → `179e37d` + commits de CI e docs desta rodada
- Comandos executados e resultado: tabela acima
- Testes de A/B e casos de borda: seção acima
- Revisão, staging e aceite: revisão de segurança automatizada registrada; revisão humana, staging e aceite **não registrados**
- Backup/restore, rollback e monitoramento: **não registrado**
- Autorizações externas concedidas: instalação de skills/plugins gratuitos de fonte confiável (Jp, 17/11). Nenhuma instalação foi necessária. Push, deploy e serviços pagos: não autorizados
- Bloqueios e próximo passo: ver acima; próximo passo T05

Campos vazios significam **não registrado**, nunca sucesso implícito.
