# Barbearia Web

Plataforma multi-tenant de sites para barbearias. Planejamento e regras: [`docs/claude/`](docs/claude/) e [`CLAUDE.md`](CLAUDE.md). Estado atual: [`docs/claude/STATUS.md`](docs/claude/STATUS.md).

## Requisitos locais

- Node.js 26 (`.nvmrc`; `nvm use` se usar nvm) e npm 11 — use `npm ci` (há `package-lock.json`).
- Docker, para o PostgreSQL de desenvolvimento (descartável, só em `127.0.0.1:54329`).

## Primeira execução

```bash
npm ci
cp .env.example .env.local   # valores fictícios, apenas locais
npm run db:up                # PostgreSQL 18 com as bases barbearia_dev e barbearia_test
npm run db:migrate           # aplica drizzle/*.sql na base de desenvolvimento
npm run db:seed              # Barbearias A, B e C fictícias, com dono e identidade de demonstração (idempotente, não apaga nada)
npm run check                # lint + tipos + testes + build + testes HTTP
npm run dev -- -H localhost  # abrir http://barbearia-a.localhost:3000/definir-senha
```

## Testar a Fase 1

Roteiro para quem vai testar, com a configuração extra do `.env.local` (fotos e barbearias de demonstração): [`docs/claude/ROTEIRO_TESTES.md`](docs/claude/ROTEIRO_TESTES.md).

Para atualizar uma cópia antiga: `git switch main`, `git pull`, `npm ci`, `npm run db:up`, `npm run db:migrate`.

## Scripts

| Comando | O que faz |
|---|---|
| `npm run check` | `lint`, `typecheck`, `test`, `build` e `test:e2e`, nessa ordem |
| `npm run test` | Vitest: projeto `unit` e projeto `integration` (PostgreSQL real em `TEST_DATABASE_URL`, que é truncada a cada teste) |
| `npm run db:generate` | Gera migration SQL a partir de `src/server/db/schema.ts` — revise o SQL antes de commitar |
| `npm run db:migrate` | Aplica migrations; recusa banco não local sem `ALLOW_NON_LOCAL_MIGRATION=yes` (exige autorização específica) |
| `npm run shop:create -- --slug x --name "Y" --owner dono --operator "Nome"` | Onboarding técnico: barbearia + primeiro dono + código de uso único (15 min) para o dono definir a senha |
| `npm run auth:recover-owner -- --shop x --user dono --operator "Nome" --confirmed-via "..." --reason "..."` | Recuperação manual de acesso do dono (procedimento em [`AUTENTICACAO.md`](docs/claude/AUTENTICACAO.md)) |
| `npm run shop:branding -- --shop x --file identidade.json --operator "Nome"` | Aplica a identidade visual de uma barbearia (ver [`DESIGN.md`](docs/claude/DESIGN.md)) |
| `npm run shop:queue-settings -- --shop x --file horario.json --operator "Nome"` | Horário semanal e limite de "fila cheia" do termômetro (ver [`FILA.md`](docs/claude/FILA.md)) |
| `npm run dev:fila -- --shop barbearia-c --wait 25` | Só desenvolvimento: põe a fila de uma barbearia fictícia num estado (banco local) |
| `npm run db:down` | Para o banco local (`-- -v` apaga o volume) |

## Regras de arquitetura já aplicadas

- Dados de barbearia só via `tenantDb(shopId)` (`src/server/db/tenant.ts`); o `shopId` vem do servidor, nunca da entrada.
- `src/server/platform/` concentra operações fora do tenant (criar/buscar barbearia).
- ESLint bloqueia `src/app`, `src/features` e `src/components` de importar o cliente do banco, `drizzle-orm`, `pg` ou `server/platform`.
- Autenticação e papéis: [`docs/claude/AUTENTICACAO.md`](docs/claude/AUTENTICACAO.md).
- Identidade visual por barbearia, tokens e componentes: [`docs/claude/DESIGN.md`](docs/claude/DESIGN.md) (proposta atual, sem fonte de design aprovada).
