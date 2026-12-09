# Segurança: correções da auditoria de 04/12 e revisão de 09/12

Fontes:
- **"Auditoria — barbearia-web"** de 04/12/2026 (Jeiel), sobre a `main` em `5ec9f88`.
- **"Plano de correções da auditoria"** (passos C0.x, C1.x e D1–D3).
- Revisão de segurança própria de 09/12/2026.

Os três documentos foram recebidos por Jp e não estão versionados. Implementação na branch `fix/auditoria-seguranca`, integrada na `main` pelo PR 14 (09/12, CI verde). Decisões técnicas: D-T42 a D-T48 em [`DECISOES.md`](DECISOES.md).

## 1. Situação de cada item

| Item | Situação | Onde |
|---|---|---|
| Achado 1, `npm audit` (C1.6) | **Feito.** 0 vulnerabilidades, em produção e em desenvolvimento; a CI bloqueia alta/crítica em produção | `package.json` (`overrides`), `.github/workflows/ci.yml` |
| Achado 2, cabeçalhos (C1.5) | **Feito**, com CSP em modo "só relatar" como pede o plano. O HSTS fica no proxy reverso (C0.1) | `src/server/protection/security-headers.ts`, `request-guard.ts` |
| Achado 3, sobrecarga entre barbearias (C1.1, C1.3) | **Feito**: cache curto da fila, limite por barbearia, pool separado para as leituras públicas | `src/server/protection/public-reads.ts`, `src/server/db/client.ts` |
| Limite por IP (C1.2) | **Feito, desligado até existir proxy confiável**: só funciona com `TRUSTED_CLIENT_IP_HEADER` | `rate-limit.ts`, `request-guard.ts` |
| Teste de carga (C1.4) | **Local feito** (seção 5). Em staging: **pendente** (Fase 0) | — |
| Auth fora do `tenantDb` (C1.7, P-T03) | **Não feito.** Recomendação na seção 6 | — |
| `Vary: Host` (C1.8, P-T01) | **Mitigado**: o Next 16.4.6 descarta o `Vary` nas páginas, então o teste HTTP exige `private`/`no-store` em páginas e APIs; cache compartilhado não as guarda | `tests/e2e/security.e2e.test.ts` |
| Rewrite e falta de JavaScript (C1.9, P-T07) | **Parte feita**: `X-Powered-By` removido e aviso `<noscript>`. Os cabeçalhos internos de rewrite continuam: o roteador do cliente usa | `next.config.ts`, `src/components/ui/loading-fallback.tsx` |
| Limpeza de mídia e purga de CDN (C1.10, P-T09) | **Pendente**: depende do executor de tarefas (C0.4) | — |
| `noindex` em staging (C1.11) | **Já feito na T11**; a prova em staging está pendente (P-T10) | — |
| Acessibilidade (C1.12) | Pendente; com o Levy (front) e a tarefa de qualidade | — |
| Infraestrutura (C0.1 a C0.4) | **Pendente**: servidor, domínio, custo e autorização | — |
| Decisões D1 a D3 | Produto | Seção 6 |

## 2. Achados novos da revisão de 09/12

1. **Argon2 sem limite global.**
   - O login não pede sessão e roda Argon2 (cerca de 19 MiB por cálculo) em toda tentativa, inclusive com usuário inexistente.
   - O limite por usuário não segura nomes aleatórios vindos de muitos IPs: esses pedidos podiam esgotar a memória.
   - **Correção:** no máximo 4 cálculos ao mesmo tempo, 64 na espera. Passado isso, a resposta é "tente de novo em instantes", sem sessão e sem consumir o código.
2. **Corpo de 9 MB em rotas sem sessão.**
   - O limite das Server Actions, aumentado para as fotos, vale para todas as ações do Next.
   - **Correção:** o proxy recusa mais de 64 KB fora do painel ou sem sessão válida (413; 411 sem tamanho declarado).
3. **Módulos duplicados no servidor.**
   - Achado pelos testes HTTP: o Next carrega o mesmo módulo em vários pacotes do mesmo processo.
   - Sem correção, o painel invalidaria um cache diferente do que `/api/fila` lê, cada cópia teria seu próprio limite, e haveria mais de um pool de banco por processo.
   - **Correção:** `src/lib/process-singleton.ts`; recusas reconhecidas pelo nome do erro, não por `instanceof`.
4. **A consulta "qual barbearia é este endereço" ia ao banco em toda requisição** (o proxy e a página consultavam de novo). **Correção:** cache de 30 s; endereço desconhecido, no máximo 5 s.

## 3. Configuração

Todos os valores são **propostas** para calibrar no staging, na máquina real. Valor inválido derruba o servidor na leitura, com mensagem só com o nome do campo.

| Variável | Padrão | O que faz |
|---|---|---|
| `PUBLIC_QUEUE_CACHE_MS` | 2000 | Tempo em que os dados da fila são reaproveitados por barbearia (0 desliga). O estado exibido é recalculado com o relógio em toda requisição; o que o barbeiro salva aparece na hora |
| `SHOP_LOOKUP_CACHE_MS` | 30000 | Cache de "barbearia por endereço"; desconhecido, até 5 s |
| `PUBLIC_READS_PER_SHOP` / `PUBLIC_READ_QUEUE` / `PUBLIC_READ_WAIT_MS` | 3 / 20 / 2000 | Leituras públicas simultâneas por barbearia, quantas esperam e por quanto tempo |
| `PUBLIC_DB_POOL_MAX` / `DB_POOL_MAX` | 5 / 10 | Pool das leituras públicas e pool principal (painel, login, gravações) |
| `RATE_LIMIT_PER_MINUTE` | 120 | Requisições por minuto por IP e endereço |
| `TRUSTED_CLIENT_IP_HEADER` | vazio | Cabeçalho que o proxy reverso **sobrescreve** com o IP real (ex.: `x-real-ip`). Vazio desliga o limite por IP. Nunca configurar sem proxy confiável: o visitante poderia inventar o IP |
| `ARGON2_MAX_CONCURRENT` / `ARGON2_MAX_QUEUE` / `ARGON2_WAIT_MS` | 4 / 64 / 10000 | Limite global do Argon2 |
| `CSP_MODE` | `report-only` | `report-only`, `enforce` ou `off` |

## 4. Como funciona

- **Leituras públicas:**
  - fila, vitrine, identidade, endereço e horário, logo e conferência do corte no proxy passam por `publicRead(shopId)`: um limite por barbearia e um pool próprio;
  - uma enxurrada contra a A só espera atrás das vagas da A e nunca toma as conexões do painel, do login ou das outras barbearias;
  - passado o limite, a página mostra "indisponível", a identidade cai no tema neutro e nunca há erro 500;
  - as recusas viram **um aviso por barbearia a cada 10 s** no log, não uma linha por pedido.
- **Cabeçalhos** em toda resposta que passa pelo proxy:
  - `nosniff`, `X-Frame-Options: DENY`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`;
  - `Referrer-Policy` (`no-referrer` no painel e no login);
  - CSP com `frame-ancestors 'none'`, `object-src 'none'`, `base-uri` e `form-action` `'self'`;
  - arquivos estáticos com `nosniff`.
- **CSP sem nonce:**
  - o guia do Next 16 (`content-security-policy.md`) diz que o pré-render parcial (Cache Components) é **incompatível** com CSP por nonce, então `script-src` precisa de `'unsafe-inline'`;
  - alternativa futura: o SRI experimental do Next (hashes no build).
  - **Conferido em 09/12** com `CSP_MODE=enforce` e build de produção:
    - plataforma, home da C com foto enviada, página do corte, modal de antes e depois, e login, **sem nenhuma violação** no console;
    - o painel não foi verificado.
- **Limite por IP:**
  - janela de 1 minuto em memória;
  - chave IP + endereço, com o IP sendo o último valor do cabeçalho confiável;
  - 429 com `Retry-After`, em JSON nas APIs.
- **Limitação conhecida:** caches e limites valem por processo. Com mais de uma réplica, cada uma tem os seus; para dividir entre réplicas, é preciso um armazenamento compartilhado (ex.: Redis).

## 5. Medição local (09/12, não substitui o staging)

O teste mede o p95 de `/api/fila` da **barbearia B** enquanto a **barbearia A** recebe carga por 5 s.

**Condições:**
- uma máquina de desenvolvimento, build de produção (`next start`);
- PostgreSQL local, barbearias fictícias;
- mesma máquina gerando a carga.

| Carga contra a A | `main` antiga (`5ec9f88`) | esta branch | esta branch + limite por IP |
|---|---|---|---|
| 50 conexões | 146 ms | 107 ms | 46 ms |
| 150 conexões | 309 ms | 223 ms | 123 ms |
| 300 conexões | 610 ms | 418 ms | 129 ms |
| Sem carga | 16 ms | 10 ms | 10 ms |

- **Banco:** deixou de ser o gargalo. O cache e o limite por barbearia cortaram as consultas, e a vazão de `/api/fila` subiu cerca de 60%.
- **CPU:** com uma pessoa só atacando, o que restou é a CPU do processo Node, um só para todas as barbearias. **Por isso o limite por IP, atrás do proxy, é o que de fato protege.**
- **Ataque distribuído** (muitos IPs): fica para a infraestrutura (Fase 0): proteção do proxy ou CDN, e mais réplicas.

## 6. Pendências e decisões

- **P-T03 (C1.7):**
  - **Situação atual:** as consultas de `src/server/auth/` usam `getDb()` com filtro de `shop_id`, chaves compostas e testes A/B; nenhum vazamento conhecido.
  - **Recomendação:** registrar como **exceção centralizada** a busca de sessão pelo hash do token, que é global por natureza, e mover para o `tenantDb` as consultas de usuário quando a decisão D2 (múltiplos donos) for tomada, porque ela mexe nessas mesmas consultas.
  - **Decisão:** é de Jp.
- **D1:** layout, temas e modo escuro. Com o Levy.
- **D2:** transferência de dono e múltiplos donos.
- **D3:** repositório canônico. O plano cita o `navalha_barber`; tudo foi feito neste repositório, que é o que tem T01–T11.
- **Fase 0, plano C0.1 a C0.4:** proxy real com HTTPS e HSTS, backup e restauração, R2 real, executor de tarefas. Depende de servidor, domínio e autorização de custo.

## 7. Correções ao relatório da auditoria

Para o registro da equipe; nenhuma muda as conclusões.

- **`cross-spawn` crítico:** vinha do **ESLint**, não do `drizzle-kit`. Desde 04/12 saíram mais dois avisos altos do `cross-spawn` (GHSA-m6qr-m48x-3xhh, GHSA-w3gc-668g-rf8f) e um baixo do `minimatch`. Todos foram corrigidos aqui.
- **"main (103 testes)":** 103 era a contagem dos testes **HTTP**. Na época, a `main` tinha 637 testes de unidade e integração. Os 503 da T10 também eram de unidade e integração.
- **Tabela de carga:** o texto cita 300 conexões, mas a tabela parava em 150. A seção 5 traz a linha de 300.
- **"Heurística detectando dado pessoal no login":** ela fica nas **fotos** (referência do termo, motivo da revogação e texto alternativo), não no login.
- **Commit `6a7e9ae`, das capturas:** corrigido: as capturas entraram na `main` com o PR 14.
