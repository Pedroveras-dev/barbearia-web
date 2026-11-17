# Estado do trabalho — Barbearia Web

Atualizado em: 17/11/2026 (America/Fortaleza), primeira sessão do Claude Code no projeto.
Responsável pela próxima atualização: integrante que iniciar a próxima sessão.

## Estado confirmado

- Pasta do projeto continha **apenas o pacote documental** (`00_COMECE_AQUI.md`, `CLAUDE.md`, `docs/claude/*`, `docs/referencias/guia-desenvolvimento-original.md`). Não era repositório git.
- **Ausentes no projeto** (verificados em 17/11): `navalha_barber-final.zip`, `PRODUCT.md`, `AGENTS.md` da equipe, `docs/business-rules.md`, `docs/architecture.md`, `docs/roadmap.md`, `docs/design.md`, `docs/design-reference.html`, `docs/planejamento-funcionalidades.md`, `package.json`, lockfile, `.env*`. A busca se limitou a `/home/zeraora/barbearia_web/`.
- Como não havia código nem bootstrap, foi criada a **fundação local da Fase 1** a partir do scaffold oficial `create-next-app@16.4.6` (não do ZIP citado no guia).
- Nada foi implantado; nenhuma conta, servidor, credencial real ou serviço externo foi usado. Downloads: pacotes npm, imagem Docker `postgres:18-alpine` e a fonte Outfit (baixada pelo `next/font` no build).

## Recorte de entrega

Meta solicitada: 30/11/2026, America/Fortaleza.
Recorte proposto: Fase 1 vendável + requisitos operacionais do piloto (ver `02_PROGRAMADO.md`).
Confirmação da equipe após diagnóstico: **pendente**.
Fases 0 a 5 concluídas: **não comprovado**. Fase 0 (servidor, HTTPS, backup, contas de teste): **nada iniciado**.

Leitura do diagnóstico: a ausência do bootstrap custou pouco (a fundação local ficou pronta no primeiro dia), mas a ausência das **fontes de produto e de design** (A01) é o maior risco do prazo: fila (A05), papéis (A04), fotos (A06) e layout dependem delas. Com 13 dias restantes e equipe/disponibilidade ainda não informadas (A03), a Fase 1 em 30/11 continua **viável apenas como proposta condicionada**.

## Trabalho atual

Branch: `feat/t01-local-foundation` (local, sem push).
Próxima tarefa executável: **T04 (parte local)** — `getShopByHost`: domínio raiz por variável validada, extração do subdomínio, slugs reservados, host desconhecido → 404 seguro, testes A/B com host trocado. Em paralelo, sem custo externo: workflow de CI (GitHub Actions com serviço PostgreSQL) **apenas como arquivo**, sem habilitar deploy.
Dependências imediatas: decisões de A07 (cadeia de proxy confiável, domínio raiz) antes de fechar T04; fontes A01.

## Registro de tarefas

| ID | Responsável | Estado | Evidência | Próximo passo |
|---|---|---|---|---|
| T00 | Claude (sessão 1) | Implementada localmente | Inventário acima; revisão da equipe pendente | Equipe confirmar recorte, pessoas e onde estão as fontes |
| T01 | Claude (sessão 1) | Implementada localmente | `npm run check` exit 0 em 17/11; lockfile criado; `.env.example` fictício | CI como arquivo; outro integrante reproduzir com `npm ci` |
| T03 | Claude (sessão 1) | Em andamento | `tenantDb` para `haircuts` + 8 testes A/B em PostgreSQL real | Estender a cada nova tabela; host/sessão/cache em T04/T05 |
| T02, T04–T14 | A definir | A iniciar | Nenhuma | Refinar após decisões A01–A09 |

Estados permitidos: a iniciar, em andamento, bloqueada, implementada localmente, validada em staging, aceita.

## O que foi construído (commit `5a65221`)

| Área | Arquivos | Observação |
|---|---|---|
| App | `src/app/{layout,page}.tsx`, `globals.css` | pt-BR, Outfit via `next/font`, `noindex`; página neutra sem recursos simulados; tokens **provisórios** |
| Ambiente | `src/lib/env.ts`, `.env.example`, `compose.yaml`, `scripts/db/init-test-db.sql` | Env validado por Zod, lido sob demanda; Postgres só em `127.0.0.1:54329`; bases `barbearia_dev` e `barbearia_test` |
| Dados | `src/server/db/{schema,client,tenant,shop-id}.ts`, `drizzle/0000_init_shops_haircuts.sql` | `shops` (plataforma) e `haircuts` (`shop_id` NOT NULL, FK `restrict`, índice); SQL revisado |
| Isolamento | `tenantDb(shopId)` | `shopId` só vem do fechamento; recurso de outra barbearia = inexistente (`null`/`false`); ID malformado não chega ao banco |
| Plataforma | `src/server/platform/{shops,shop-input}.ts`, `scripts/create-shop.ts`, `scripts/seed-dev.ts` | Onboarding manual (guia 1.1); slug validado; duplicidade via constraint do banco |
| Qualidade | `eslint.config.mjs`, `vitest.config.mts`, `tests/**` | `max-lines` 350, `no-explicit-any`, bloqueio de import do banco em app/features/components |

## Comandos executados e resultado (17/11/2026)

| Comando | Resultado |
|---|---|
| `npm install --save-exact …` | OK após trocar `@types/node` 26→24 (peer do Vitest 5); 0 vulnerabilidades; scripts de instalação do esbuild **não aprovados** (funciona sem eles) |
| `docker compose up -d --wait db` | Container `barbearia-web-dev-db` saudável |
| `npm run db:generate` | Gerou `0000_init_shops_haircuts.sql` |
| `npm run lint` | OK |
| `npm run typecheck` | Falhou com `tsc` puro (`LayoutProps` é gerado pelo Next); corrigido para `next typegen && tsc --noEmit` → OK |
| `npm run test` | 3 arquivos, 32 testes OK (unit + integration) |
| Prova de mutação | Removido o filtro `shop_id` de `tenantDb` → 3 testes A/B falharam; código restaurado → 32 OK |
| `npm run check` | **exit 0** (lint, tipos, 32 testes, build com rota `/` estática) |
| `npm run db:migrate` / `db:seed` (2×) | Migração aplicada na base dev; seed criou A (2 cortes) e B (1 corte); 2ª execução idempotente |
| `shop:create` com `painel` / slug duplicado | Recusados (`invalid_input` / `slug_taken`) |
| `drizzle-kit migrate` com URL não local | Recusado pela trava antes de conectar |

Não executado: verificação no navegador (página é só um placeholder), CI, staging, testes de host/sessão/cache/arquivos (não existem ainda).

## Testes de A/B e casos de borda

`tests/integration/tenant-isolation.test.ts` (PostgreSQL real): listagem só do próprio tenant; leitura, atualização e exclusão com ID de B a partir de A falham sem alterar B; `shopId` forjado nos valores é ignorado em create/update; IDs malformados (`../barbearia-b`, `1 OR 1=1`, vazio) tratados como inexistentes; dono opera o próprio recurso; slug duplicado e reservado recusados.
**Ainda não cobertos:** host, sessão/cookie, cache, uploads — dependem de T04, T05, T09, T10.

## Decisões e perguntas

| ID | Decisão | Estado | Evidência/responsável |
|---|---|---|---|
| D-P01 | Fase 1 como recorte para 30/11 | Proposta | Confirmar com Jp/equipe |
| D-P02 | Separar PoCs futuras do que bloqueia o piloto | Proposta | Não marcar Fase 0 como concluída |
| D-P03 | Papéis, fila e autorização de fotos | Pendente | A04–A06; depende das fontes |
| D-T01 | Next 16.4.6 com padrões do scaffold oficial (Turbopack, `cacheComponents`, `partialPrefetching`) | Técnica, reversível | 17/11, Claude. `cacheComponents` exige atenção ao ler `headers()` por host (T04) |
| D-T02 | TypeScript 5.9.3 e ESLint 9 (versões do scaffold), não TS 7/ESLint 10 | Técnica, reversível | Compatibilidade com `eslint-config-next` 16.4.6 |
| D-T03 | `@types/node` 24 | Técnica | Peer do Vitest 5 (`^22 ‖ ≥24`). Versão do Node em produção: **pendente** |
| D-T04 | PostgreSQL 18 local via Docker; driver `pg` desde o início | Técnica, reversível | Recomendação da avaliação (§4) de validar o driver de produção cedo. Versão de produção e uso de Neon no preview: pendentes |
| D-T05 | Recurso de outra barbearia se comporta como inexistente (futuro 404) | Técnica | Evita sondagem de IDs. Distinto do 403 do guia 1.3 (sessão de outra barbearia), que entra em T05 |
| D-T06 | Slug: 3–63 caracteres e reservas extras (`mail`, `staging`, `cdn`, `static`, `assets`, `docs`, `suporte`, `plataforma`, `operador`) | **Proposta** | Guia só lista `www, api, painel, admin, app, status` "e semelhantes" |
| D-T07 | Repositório git criado; pacote documental commitado em `main` (`ccfdb6b`); trabalho em branch | Técnica | Sem remoto configurado |
| D-T08 | `AGENTS.md` atual é o bloco gerado pelo Next 16 | Registro | O `AGENTS.md` da equipe (ciclos de review 3–8) **continua ausente**; mesclar quando chegar |

### Perguntas que exigem decisão (não implementadas por isso)

1. **A01** — Onde estão `navalha_barber-final.zip` e os documentos de origem? Se existirem, comparar com a fundação antes de T04.
2. **A03** — Quem são os integrantes, papéis e horas disponíveis até 30/11?
3. **A04** — Matriz de papéis: quem cria usuários, edita conteúdo/horários/fila e revoga acesso?
4. **A05** — Tabela de precedência dos seis estados da fila (ex.: "fechado" vs. "pausa" vs. "desatualizado") e limiar de "fila cheia".
5. **A07** — Domínio raiz da plataforma e se haverá proxy (Traefik) confiável na frente do app para o host encaminhado.
6. Campos de um corte além do nome (descrição, preço exibido, fotos antes/depois?) — dependem de `PRODUCT.md`/design.

## Evidências a preencher durante o desenvolvimento

- Branch e commits: `main` → `ccfdb6b`; `feat/t01-local-foundation` → `5a65221` (+ commit deste STATUS)
- Comandos executados e resultado: ver tabela acima
- Testes de A/B e casos de borda: ver seção acima (somente camada de dados)
- Revisão, staging e aceite: **não registrado**
- Backup/restore, rollback e monitoramento: **não registrado**
- Autorizações externas concedidas, com escopo e data: nenhuma solicitada
- Bloqueios e próximo passo: fontes A01 e decisões A03–A07; próximo passo T04 local

Campos vazios significam **não registrado**, nunca sucesso implícito.
