# Estado do trabalho — Barbearia Web

Atualizado em: 25/12/2026 (America/Fortaleza): telas do Figma (Rodada 1), etapa 1, na branch `feat/figma-rodada-1`. Antes: registro do que entrou na `main` de 12 a 17/12 (PRs 16 a 24) e dos PRs 25 e 26, ainda abertos. Levantamento por leitura do código, dos PRs e da CI; nenhum teste foi executado localmente nesta atualização. A meta de 30/11 passou sem a Fase 1 vendável: faltam a Fase 0 (servidor, domínio, HTTPS, backup), o staging, os aceites e o piloto.
Responsável pela próxima atualização: Jp. Quem está desenvolvendo no momento: **a confirmar** (ver "Equipe" abaixo).
Decisões, regras e arquitetura adotadas: [`DECISOES.md`](DECISOES.md). Skills: [`SKILLS.md`](SKILLS.md).

## Estado confirmado

- Fontes atuais (Jp, 17/11): guia + decisões confirmadas em `DECISOES.md` + estado verificado do repositório.
- **Continuam ausentes:** `navalha_barber-final.zip`, `PRODUCT.md`, `AGENTS.md` da equipe, `docs/business-rules.md`, `docs/architecture.md`, `docs/roadmap.md`, `docs/design.md`, `docs/design-reference.html`, `docs/planejamento-funcionalidades.md`.
- `~/Downloads/Barbearia_Web_Claude_Code_30_11_2026.zip` foi conferido: é idêntico, byte a byte, ao pacote documental já commitado (8 arquivos).
- Fundação local da Fase 1 a partir do scaffold oficial do Next 16.4.6, não do ZIP do guia.
- Código no GitHub (repositório privado). Jp integrou T01–T06 na `main` pelos PRs 1–4 em 17/11/2026 e a documentação pelo PR 6 em 18/11. O PR 5 foi fechado sem merge. Em 21/11, Jp integrou a base clara, a T07 e a T08 pelos PRs 7–9, e a `main` ficou em `92dddd0`. **CI com sucesso na `main`** depois do merge (execução 44934014343). Até 09/12 nada tinha sido implantado; em dezembro surgiu um site de teste na Vercel com Supabase (D-T55). Fase 0 (servidor, HTTPS, backup, contas de teste): **nada iniciado**.
- **Equipe (Jp, 18/11):** Jp é o único desenvolvedor disponível; os outros integrantes estão em outro país. As horas de Jp não foram informadas. **Desde 12/12** os PRs vêm da conta `wallace-mht`, com commits assinados "Claude Code" e "OpenCode". Falta Jp confirmar quem é e se a D-J11 ainda vale.

## Recorte de entrega

Meta: 30/11/2026, America/Fortaleza — **Fase 1 vendável**, condicionada a progresso comprovado e operação mínima (D-J03).
Equipe: **um desenvolvedor (Jp)**, horas não informadas (D-J11). A avaliação do prazo e os níveis de resultado estão em `02_PROGRAMADO.md` §2.1.
Fases 0 a 5 concluídas: **não comprovado**.

### Riscos do prazo (atualizado com evidências de 17/11)

| Risco | Situação | Efeito |
|---|---|---|
| Capacidade: um desenvolvedor, horas desconhecidas, com tempo de aprendizado | Aberto | Não é possível confirmar 30/11. Sem trabalho em paralelo e sem revisão por pares. Ver `02_PROGRAMADO.md` §2.1 |
| Design ausente (A01) | Aberto | Telas da Fase 1 com tokens provisórios; layout definitivo depende de fonte ou aprovação de Jp |
| Infraestrutura/domínio (Fase 0, A07) | Não iniciado. O site de teste na Vercel/Supabase não substitui esta fase | Staging, HTTPS, backup e restore ficam sem prazo até haver acesso. **Bloqueia a publicação**, não o desenvolvimento local |
| Comportamento do Next 16 (rewrite, Vary) | Mitigado localmente | Achado e corrigido por teste HTTP; restrição observada D-T14 (com reprodução) e pendências P-T01/P-T02 para staging |
| Escopo avançou para as Fases 2 e 3 sem a Fase 0 e sem aceite da Fase 1 | Aberto (20/12) | Mais superfície para testar e revisar antes do piloto |
| Integração sem revisão: PRs 16 a 24 sem nenhum review | Aberto (20/12) | Pagamento, OAuth e 2FA estão na `main` sem revisão de segurança formal (P-T22) |

## Trabalho atual

**25/12 — telas do Figma (Rodada 1), etapa 1: site público e reserva:** pedido de Jp ("integre essas telas e fluxo à barbearia atual"; D-J29). Branch `feat/figma-rodada-1`, a partir da `develop` `faa51dc`.
- **Feito:** base (tokens, Archivo Narrow, IBM Plex Mono, botões, avisos, monograma, cabeçalho com "Entrar"), A1, C1 (abertura com foto, letreiro ao vivo, barra fixa, tabela de preços, "Cortes da casa", sobre, endereço e horário), C2, C3, C4–C8 (etapas, lista de preços, profissionais em linha, grade de horários, confirmação), C9–C11 (Sua reserva). Barbearia de demonstração "Riscado" por `npm run demo:riscado` (dados do Figma; barbeiros sem senha; sem WhatsApp, porque o número do Figma pode ser de alguém).
- **Verificação local:** tipos e lint; unidade e integração 800 de 809 (as 8 de mídia que só falham no Windows e o teste instável de Argon2, que passa sozinho); HTTP 118/118; navegador 22/22 (axe, 360 px, alvos de 44 px); comparação lado a lado com o Figma de C1, C2, C3, C5 e do fluxo C6–C8.
- **Não feito / diferente do Figma:** "Ver antes e depois" não aparece na demonstração (não há par de fotos); botão WhatsApp ausente sem número; rodapé diz "Site feito com" + `PLATFORM_NAME` (o Figma diz "Régua Certa"); as fotos de demonstração foram geradas por IA (o próprio Figma pede trocar antes de mostrar a clientes); "Link desta reserva" e a remarcação continuam na página da reserva, fora do Figma.
- **Pendente:** etapa 2 (painel); decisão de Jp sobre os PRs 25 e 26 (o 26 contradiz o C4).

**20/12 — auditoria e melhoria de UX/UI:** pedido de Jp. Branch `feat/ux-revisao`, a partir de `docs/registro-dezembro`. **Integrada na `develop` pelo PR 27** (Jp, 21/12; `27a2376`), com CI verde no PR; levou junto o registro de dezembro. **Ainda não está na `main`.** Nenhuma migration, regra de negócio ou permissão mudou.

- **Método:** 34 telas capturadas a 360 px como visitante, barbeiro e dono, com dados fictícios em banco local separado; problemas priorizados antes de alterar código.
- **Corrigido, por impacto:**
  1. painel e site mostravam esperas diferentes com a agenda em uso (D-T58);
  2. "Cancelar reserva" cancelava num toque; agora pergunta antes, com "Manter reserva" em foco, e fica depois de "Remarcar";
  3. `/reservar`: fila numa linha só, para a escolha aparecer antes;
  4. Ajustes do dono: de 6,1 para 1,5 telas, com índice que diz o que falta configurar (D-T59); preços editados na própria linha;
  5. painel do barbeiro: "Cheguei" virou "Cliente chegou", e o motivo para desfazer fica recolhido;
  6. navegação: "Painel" no site para quem tem sessão; nomes iguais na aba e no título; aba marcada na tela de cancelamento; link "Links para divulgar" também para o barbeiro;
  7. página não encontrada com caminho de volta (D-T60); botão de reserva no detalhe do corte; orientação de senha esquecida; dias de remarcação numa faixa; link da reserva com botão copiar.
- **Verificação:**
  - `npm run check` exit 0: lint, tipos, **798** testes de unidade e integração, build e **119** HTTP. Depois dele mudaram só um texto para leitor de tela e um seletor de teste; lint, tipos e build foram repetidos;
  - `npm run test:browser`: **22** de 22 (um teste novo, de cancelamento pelo teclado);
  - teste do item 1 escrito antes da correção e visto falhar;
  - axe sem violações em 19 telas (A e AA), com os blocos recolhidos abertos;
  - 360 e 1280 px sem rolagem lateral; pausar e retomar com painel e site iguais nos três momentos.
- **Não verificado:** leitor de tela real, aparelho físico, Pix conectado (sem credenciais), staging. `/security-review` não foi executado (o proxy só ganhou HTML fixo; entra na P-T22).
- **Capturas antes/depois:** `docs/design-capturas/2026-12-20-ux/`.
- **Junção com o PR 26** (simulada com `git merge-tree`): conflito em 2 arquivos, ambos simples: a linha de importação de `reserva/[token]/page.tsx` e trechos de `tests/browser/agenda.spec.ts`. O cancelamento em "Minhas reservas", que só existe no PR 26, continua num toque e deve seguir o mesmo padrão. O conjunto não foi testado.
- **Oportunidades que ficaram:** P-T25. **Aceite visual do Matheus:** pendente.

**20/12 — o que entrou de 12 a 17/12 (registro):** `main` em `fcce3b5`, `develop` em `be103f9`, mesmo conteúdo. São 34 commits desde `976c065`, sem contar merges, em PRs abertos pela conta `wallace-mht` e **sem nenhum review**. CI verde na `main` (execução 50200212937).

| PR | Conteúdo | Integração |
|---|---|---|
| 16 | Agenda, reservas, fila unificada, RLS nas tabelas novas, Pix do Mercado Pago em sandbox, PWA, Playwright + axe-core na CI | 14/12, `9273f22` |
| 17 | Termômetro calculado, remarcação, atraso do barbeiro e 2FA do dono; reserva feita pela equipe, "Divulgar", WhatsApp por `wa.me`, edição dos dados da barbearia | 17/12, `936907a` |
| 19 | Botão Entrar, cadastro do cliente, seletor deslizante, tolerância por profissional, cancelar e finalizar corte, logo de navalha | 17/12, `4196f99` |
| 21 | Tela "Sou cliente / Sou barbeiro"; logo, dados e fotos saem do menu do painel | 17/12, `fb86e5a` |
| 23 | Reserva em passos na mesma tela, `GET /api/horarios`, funções da Vercel em `pdx1` | 17/12, `be103f9` |
| 18, 20, 22, 24 | `develop` → `main` | 17/12, último `fcce3b5` |

- **Verificado por nós (20/12):** histórico, diffs, migrations, estado da CI e leitura de partes sensíveis (reserva, política de pagamento, RLS, 2FA, conta do cliente).
- **Só relatado nos PRs:** testes locais, medições do site de teste e conferências no navegador.
- **Abertos, com CI verde e sem conflito com a `main`:**
  - **PR 26** (`cec1174`): conta do cliente com telefone e senha, obrigatória para reservar; migrations `0016` e `0017`. Inclui os commits do PR 25.
  - **PR 25** (`cd98d54`): "Minhas reservas", agenda pública de horários e próximas reservas no painel. Fechar se o 26 entrar.
- **Sem PR:** `feat/opencode-operacao-local` (7 commits de 12/12), instalação no computador da barbearia. Conflita com a `main` em `.env.example`, `package.json`, `platform-paths.ts`, `tests/e2e/global-setup.ts` e `tests/e2e/seo.e2e.test.ts` (P-T21).
- **Decisões:** D-J18 a D-J28 estão implementadas e atribuídas a Jp, mas **a confirmar** (`DECISOES.md` §2.1). Técnicas: D-T49 a D-T57. Pendências novas: P-T13 a P-T24.
- **Documentos ainda sem revisão:** `AUTENTICACAO.md` (2FA), `FILA.md` (espera calculada), `MIDIA.md` e `PLATAFORMA.md` (páginas fora do menu), `SEGURANCA.md` (limites na Vercel) e `ROTEIRO_TESTES.md` (agenda, reserva e Pix) descrevem o estado até 09/12.
- **Para atualizar uma cópia local:** `git switch main`, `git pull`, `npm ci`, `npm run db:up`, `npm run db:migrate` (aplica `0011` a `0015`).

**Próxima tarefa executável:** (0) levar a `develop` para a `main` quando Jp decidir; o PR 26 agora conflita com a `develop` nos 2 arquivos previstos (conferido em 21/12 com `git merge-tree`); (1) Jp confirma ou corrige as decisões D-J18 a D-J28; (2) revisar o PR 26 antes do merge, incluindo a P-T16; (3) revisão de segurança dos PRs 16 a 23 (P-T22); (4) atualizar o roteiro de testes com a agenda e a reserva. Dado real de cliente só depois de resolver a P-T13 e a P-T23.

### Histórico até 09/12

`main` em `92dddd0`: PRs 7 (base clara), 8 (T07) e 9 (T08) integrados por Jp em 21/11/2026. O #9 entrou primeiro e já continha os commits dos outros dois, por isso os três aparecem integrados juntos. CI verde nos três PRs (execuções 44933045624, 44933063306 e 44933083235) e na `main` depois do merge (44934014343).
**19/11:** pedido de T06 recebido de novo. A T06 já estava concluída e integrada (PR 4), então nada foi refeito. Conferido no navegador a 375 px:
- A e B com identidades próprias, alternando os hosts e recarregando;
- `demo`, que tem tema inválido, caiu na paleta padrão sem injeção;
- foco de 3 px; console sem erros;
- seed idempotente ("Já existe com dono ativo" para A e B);
- Node 26 alinhado entre `.nvmrc`, `engines` e CI.

`npm run check` não foi repetido, porque o código não mudou desde a CI verde da `main`.
As branches de tarefa `feat/t01…t06` já foram integradas na `main` e continuam no remoto.
**09/12 — correções da auditoria de segurança (Jeiel, 04/12) e revisão própria:** pedido de Matheus via Jp, seguindo o "Plano de correções da auditoria". Branch `fix/auditoria-seguranca`, a partir da `main` `5ec9f88`. **Integrada na `main` pelo PR 14** (Jp, 09/12; `6d69aa8`), com CI verde no PR (execução 48394889177) e na `main` (48395235821). Detalhes, configuração e medições: [`SEGURANCA.md`](SEGURANCA.md).
- **Feito (plano C1.1, C1.2, C1.3, C1.5, C1.6, parte de C1.8 e C1.9):**
  - `npm audit` zerado, e a CI bloqueia alta/crítica em produção;
  - leituras públicas com limite por barbearia, pool próprio e cache curto da fila;
  - cache da barbearia por endereço;
  - limite por IP, ativo só com proxy confiável;
  - cabeçalhos de segurança e CSP em "só relatar";
  - aviso `<noscript>`;
  - `X-Powered-By` removido.
- **Achados novos e corrigidos:** Argon2 sem limite global (memória), corpo de 9 MB em rotas sem sessão, e módulos duplicados no servidor (caches e limites em várias cópias, inclusive mais de um pool de banco por processo).
- **Verificação:**
  - `npm run check` exit 0 na versão final: lint, tipos, **667** testes de unidade e integração, build e **118** testes HTTP;
  - 5 mutações detectadas;
  - carga local, `main` antiga contra a branch: p95 da barbearia B com 300 conexões contra a A cai de 610 ms para 418 ms, e para 129 ms com o limite por IP;
  - navegador (Playwright, build de produção, `CSP_MODE=enforce`): plataforma, home com foto, página do corte, modal de antes/depois e login sem violação de CSP. O painel não foi verificado;
  - `/security-review`: nenhum achado.
- **Não feito:** P-T03/C1.7 (recomendação em `SEGURANCA.md` §6), C1.10, C1.12 e todo o bloco A (Fase 0), que depende de servidor e autorização de custo.
- **Correções ao relatório da auditoria:** `SEGURANCA.md` §7.

**02/12 — material para os testes da equipe (só documentação):** pedido de Matheus via Jp.
- O passo a passo do README foi refeito num clone limpo da `main`, com banco separado (criado e apagado no ensaio): `npm ci`, migrations, seed e build com sucesso. Home, `/cortes` e `/api/fila` de A, B e C responderam 200, e `/painel` sem sessão respondeu 303.
- Achado: só com o `.env.example`, o envio de fotos é recusado e os links de demonstração não aparecem. O roteiro traz as linhas que faltam. Windows e macOS não foram testados.
- **Correção de registro:** as capturas `docs/design-capturas/2026-11-22-painel-fotos/` **não** tinham entrado na `main`. O commit `6a7e9ae` foi enviado à branch da T10 quatro minutos depois do merge do PR 12. Elas voltam nesta entrega.
- `npm audit`: 0 nas dependências de produção; 5 nas de desenvolvimento, uma delas crítica (P-T12).
- `npm run check` não foi repetido, porque o código não mudou desde a CI verde da `main`.

**Próxima tarefa na época (09/12), substituída pela de 20/12:** tratar o que os testes da equipe acharem, e a tarefa curta de qualidade pedida pelo plano de testes (D-J16): Playwright + axe-core e `npm audit` + gitleaks na CI. A T12 (staging, backup) depende da Fase 0: domínio, servidor e autorização de custo. A prova no R2 (P-T08) depende de um bucket de teste autorizado.

**29/11 — T11, página da plataforma, dados locais e SEO essencial (bloco 1.6 do guia, parte da página; o deploy é da T12):** branch `feat/t11-plataforma-seo`, a partir da `main` `a89aa5e`. **Integrada na `main` pelo PR 13** (Jp, 29/11; `5ec9f88`), com CI verde no PR e na `main` (execução 46305890379).
- **Decisões:**
  - Matheus via Jp (D-J16): direção visual aprovada como modelo inicial; plataforma na base clara; conteúdo comercial é "critério do cliente";
  - Jp (D-J17): contato configurável e vazio; dados das barbearias pela equipe por comando; demonstração só fora de produção; nome "Barbearia Web";
  - técnicas: D-T39 a D-T41. Detalhes em [`PLATAFORMA.md`](PLATAFORMA.md).
- **Integrador:**
  - `07f8ccd`: contrato (`src/lib/site-env.ts`, campos novos em `content.ts`, `src/server/seo/contract.ts`);
  - `0b484f5`: decisões e T10 integrada;
  - correção de um teste HTTP entre as duas entregas, e documentação.
- **Subagente de conteúdo** (`fbc945f`):
  - página da plataforma: o que a Fase 1 entrega, sem preço nem recurso futuro; contato só se configurado; demonstração com A, B e C rotuladas;
  - endereço, contato e horário na home, sempre por `tenantDb`; rótulo de barbearia fictícia;
  - faixa de ambiente;
  - A, B e C com endereço fictício e **sem telefone**, aplicado no banco local por `shop:branding` (auditado);
  - TDD nos auxiliares puros e 1 mutação detectada.
- **Subagente de metadados** (`e79b10a`):
  - `buildMetadata` (título, descrição e canonical pelo `Host`);
  - `X-Robots-Tag`, `X-App-Env` e `robots.txt` pelo proxy;
  - P-T05 resolvida e P-T07 em parte, com 404 reais;
  - testes HTTP com o mesmo build em ambiente local e em produção com indexação liberada (porta 3198);
  - TDD e 3 mutações detectadas.
- **Verificação:**
  - `npm run check` exit 0: lint, tipos, **637** testes unit/integração, build, **103** HTTP.
  - Navegador, com Playwright MCP, build de produção local e `DEMO_SHOP_SLUGS` de A/B/C, a 360 px. Plataforma, A e B no mesmo build:
    - título, canonical do próprio host com a porta e `noindex, nofollow`;
    - A sem dados de B e B sem dados de A;
    - endereço fictício e horário;
    - rótulo de demonstração;
    - sem rolagem lateral;
    - foco de 3 px no primeiro link pelo Tab;
    - links da demonstração com 44 px;
    - console sem erros.
  - Cabeçalhos (curl):
    - `X-App-Env: local` e `X-Robots-Tag` nos três hosts;
    - `robots.txt` com `Disallow: /`;
    - 404 para corte inexistente e para caminho desconhecido da plataforma;
    - `X-Forwarded-Host` forjado não muda o canonical;
    - `/painel` com noindex.
  - Capturas para o Matheus: `docs/design-capturas/2026-11-29-plataforma/`.
- **Ambientes:**
  - local: verde;
  - CI: verde no PR 13 e na `main`;
  - staging e produção: nada. A prova do `noindex` em staging está pendente (P-T10).
- **Limites:**
  - contato da plataforma vazio de propósito;
  - nenhum dado real de barbearia (P-T11);
  - sem sitemap nem Open Graph;
  - leitor de tela e zoom real de 200% não testados;
  - o `metadata` raiz é calculado no build (o `X-Robots-Tag` do proxy é a garantia na requisição).
- **Pendente:**
  - aceite visual do Matheus;
  - dados reais aprovados;
  - domínio de produção antes de liberar a indexação;
  - staging.

**22/11 — T10, fotos autorizadas, gestão de cortes e logo (bloco 1.5 do guia, parte do dono):** branch `feat/t10-fotos-autorizadas`, a partir da `main` `1e6a168`. **Integrada na `main` pelo PR 12** (Jp, 22/11; `a89aa5e`), com CI verde no PR e na `main` (execução 45067054623). Capturas do painel de fotos: `docs/design-capturas/2026-11-22-painel-fotos/` (entraram só na entrega de 02/12; ver acima).
- **Decisões de Jp (D-J15, A06):** só o dono; toda foto exige autorização; declaração e referência ao termo, sem dados do cliente; revogar apaga só a cópia pública. Técnicas: D-T35 a D-T38. Fluxos, interrupções e janela residual: [`MIDIA.md`](MIDIA.md).
- **Integrador:**
  - `ab8ddfa`: contrato `src/server/media/contract.ts`, migration `0007` com gatilhos (aplicada **só** nos bancos locais) e dependências fixadas (sharp 0.35.5, `@aws-sdk/client-s3` e `s3-request-presigner` 3.1162.0);
  - `f876102`: serviço provisório;
  - `51fabe8`, `833e743`, `fe55fb9`: ajustes e correções da revisão.
- **Subagente de armazenamento** (`3fe9b14`): validação e reprocessamento, driver local e R2, URL assinada, serviço do dono, limpeza (`npm run media:cleanup`), rotas locais de mídia; 56 testes novos e 4 mutações detectadas.
- **Subagente editorial** (`520a12a`): `/painel/cortes` (lista, novo, edição), espaços Capa/Antes/Depois com envio, autorização, publicação, retirada, revogação e exclusão, logo no painel e no cabeçalho; 54 testes novos e 3 mutações detectadas.
- **Revisor focado** (terceiro subagente, só leitura), sobre o caminho do original privado até a publicação:
  - nenhum caminho publica foto sem autorização;
  - 1 achado médio: o motivo da revogação aceitava telefone e fica guardado para sempre;
  - 3 achados baixos: objeto órfão fora da fila de limpeza, `haircuts.remove` sem a trava de fotos enviadas, e gatilhos sem `FOR SHARE`.
  - **Corrigidos** os dois primeiros baixos e o médio, que agora tem o mesmo filtro da referência, também no texto alternativo. Os gatilhos sem `FOR SHARE` ficaram documentados como limite (`MIDIA.md` §4). 2 mutações detectadas nas correções.
- **`/security-review`** sobre `1e6a168..HEAD`: **nenhum achado reportado** (alto/médio, confiança ≥ 8/10). Detalhes em `DECISOES.md` §9.
- **Verificação:**
  - `npm run check` exit 0: lint, tipos, **503** testes unit/integração, build, **79** HTTP;
  - com PostgreSQL real:
    - isolamento A/B no envio, na autorização, na publicação, na pré-visualização e na URL assinada;
    - barbeiro e dono desativado recusados;
    - gatilhos testados;
    - interrupção antes e depois de gravar o objeto, e falha ao apagar;
    - concorrência na publicação e no espaço da foto;
    - expiração e adulteração da assinatura;
    - seed sem apagar fotos enviadas.
  - HTTP: fluxo completo da foto, rotas de mídia de A pedidas no host de B (404), assinatura adulterada ou vencida (404), logo.
  - **Navegador, por Jp** (build de produção local, `MEDIA_STORAGE=local`, `dono-c`, corte "Acabamento simples" da T09), com tudo conforme o esperado:
    - envio sem autorização não aparece no site;
    - referência e texto com telefone recusados;
    - publicação mostra a cópia;
    - cópia em `webp` sem EXIF, contra o original `jpeg` com EXIF;
    - link privado em outro host, adulterado ou vencido recusado;
    - revogação retira a foto e a URL antiga dá 404, com o original mantido;
    - exclusão;
    - logo.
  - A senha do `dono-c` foi redefinida por Jp com `npm run auth:recover-owner` (código no terminal dele; sessões antigas encerradas e auditoria registrada).
- **Ambientes:** local e CI verdes. Staging e produção: nada.
- **Limites:**
  - R2 real não testado, só os parâmetros do presign e dos comandos, sem rede (P-T08);
  - limpeza periódica e purga de CDN pendentes (P-T09);
  - Playwright não instalado;
  - leitor de tela e zoom real de 200% não testados;
  - o filtro de dados pessoais é uma mitigação, não uma garantia.
- **Pendente:**
  - aceite tela a tela (a direção visual foi aprovada por Matheus como modelo inicial, D-J16);
  - prova no R2;
  - aceite de Produto e staging.

**21/11 — T09, vitrine de cortes (bloco 1.5 do guia, parte do visitante):** branch `feat/t09-vitrine`, a partir da `main` `bd63312`. **Integrada na `main` pelo PR 11** (21/11), com CI verde.
- Decisões de Jp (D-J14): categorias livres por barbearia, rascunho/publicado e posição manual. Técnicas: D-T33 (URL é a seleção) e D-T34 (migration `0006` editada à mão; cortes antigos ficam em rascunho).
- `37842be` (integrador): contrato `src/features/haircuts/contracts.ts`, `src/lib/slug.ts`, schema e migration `0006` (aplicada **só** no banco local).
- `30c40c9` (subagente de dados): `tenantDb.haircuts` (publicados, por slug, categorias, fotos, gravação atômica), `loadCatalog`/`loadHaircut`/`loadCatalogPreview`, catálogos fictícios no seed, 16 testes de integração e 3 mutações detectadas.
- `0704b02` (subagente de telas): `/cortes`, `/cortes/<slug>`, modal de antes/depois, seção na home, ilustrações de demonstração próprias e 14 testes HTTP.
- **Revisor (terceiro subagente, só HTTP como visitante):** 10/10 critérios aprovados. Achados: P-T05 (detalhe inexistente responde 200) e a mesma ilustração na capa e no "depois" da C. Observações anteriores à T09 em P-T07.
- **Verificação:**
  - `npm run check` exit 0: lint, tipos, **397** testes unit/integração, build, **68** HTTP;
  - TDD no contrato (25 testes vermelhos antes do código) e nos loaders (pelo subagente de dados).
  - Navegador (build de produção local, 360 px):
    - filtro aplicado por teclado, com foco visível de 3 px;
    - URL `?categoria=degrade`, e o anúncio "1 corte encontrado em Degradê." no **mesmo** elemento de `role="status"`;
    - Voltar/Avançar recompõem lista, anúncio e filtro ativo;
    - modal aberto com Enter: `:modal`, foco em "Fechar", Tab preso no modal, Escape fecha e o foco **volta ao botão**;
    - corte sem foto sem imagem nem botão;
    - A (tema escuro) e C (base clara) legíveis, sem rolagem lateral;
    - home com "Fila agora", "Cortes" e "Sobre", console sem erros.
  - Capturas: `docs/design-capturas/2026-11-21-vitrine/`.
- **Limites:**
  - Playwright não foi instalado, então troca real de abas e zoom real de 200% continuam sem verificação;
  - leitor de tela real não testado;
  - os filtros funcionam sem JavaScript, mas o modal precisa dele.
- **Pendente:**
  - T10 (gestão no painel, upload, consentimento);
  - P-T05 e P-T06;
  - aprovação visual do Matheus (vitrine incluída);
  - CI e staging.

**21/11 — base clara (D-J12, D-T25):** branch `feat/t06-base-clara` (a partir de `e4a85f2`), **integrada na `main` pelo PR 7** (21/11), com CI verde.
- `8ef3d44`: tema padrão neutro; linha fina na cor da barbearia no lugar da faixa listrada; "Sobre" sem cartão; mais espaço; campos com borda de 1 px. O mecanismo de tema e a autenticação não mudaram.
- `a747499`: barbearia C fictícia no seed (idempotente; A e B intactas, "Já existe com dono ativo").
- Especificação nova em `docs/design.md`; capturas em `docs/design-capturas/2026-11-21/` (início, entrar e painel em 360 px e desktop, mais A e B).
- Verificação:
  - `npm run check` exit 0: lint, tipos, 219 testes unit/integração, build, 36 HTTP;
  - contraste calculado pelo módulo de tema: menor texto 6,91:1 na base e em C;
  - teclado a 360 px: ordem usuário → senha → Entrar → Definir senha, foco visível;
  - sem rolagem horizontal;
  - login e painel do `dono-c` pelo fluxo normal: a senha foi definida com o código do seed via `/definir-senha`, e o login foi feito por Jp no navegador.
- Limites:
  - o navegador embutido salva desktop a 800 px de largura;
  - leitor de tela real e zoom de 200% não foram feitos;
  - o logout não foi refeito no navegador nesta rodada (coberto pelos testes HTTP).
- Pendente: avaliação de Matheus; decidir se a base aceita modo escuro ou fundos coloridos por barbearia (A01 segue aberta).

**21/11 — T08, painel da fila e lembrete (blocos 1.3 e 1.4 do guia):** branch `feat/t08-painel-fila`, derivada de `feat/t07-termometro` (`4562f68`). **Integrada na `main` pelo PR 9** (21/11, junto com a T07 e a base clara), com CI verde no PR e na `main`.
- `3343534`: logger Pino central com redação (D-T32; resolve P-T04).
- `82674a9`: `revision` em `queue_status` (migration `0005`, aplicada **só** no banco local); `reportQueue` autorizado, condicionado à revisão e auditado (D-T29).
- `7aa4b91`: painel (salvar espera, Sem fila, pausar; retomar exige espera), lembrete visual aos 60 min, `GET /api/painel/fila` sem registrar atividade (D-T30, D-T31).
- Fluxo, regras e limitações: [`FILA.md`](FILA.md) §6.
- **Verificação:**
  - `npm run check` exit 0: lint, tipos, **348** testes unit/integração, build, **54** HTTP.
  - TDD: logger, gravação e contrato do formulário falharam antes do código; 2 mutações detectadas (gravar sem conferir a revisão; exigir permissão de dono).
  - Navegador (build de produção local, `dono-c`, 360 px):
    - 25 min → home pública com Fila normal;
    - 60 → Fila cheia;
    - pausa → retomar vazio recusado → 20 → Sem fila;
    - 61 min → lembrete; 121 min → "A informação venceu" e site Desatualizado; 30 min → recuperado;
    - A e B intactas;
    - duas abas → conflito, nada salvo;
    - servidor desligado → incerteza sem reenvio;
    - sessão envelhecida → nada salvo, rascunho guardado e devolvido após novo login sem salvar;
    - Sair → `/api/painel/fila` 401;
    - 1 captura de desktop (1280 px renderizado, salvo a 800).
  - Achado e corrigido no navegador: com a informação vencida, o campo vinha preenchido com a espera antiga; agora começa vazio.
  - Capturas: `docs/design-capturas/2026-11-21-painel-fila/`.
- **Limites:**
  - troca real de abas e zoom real de 200% não foram verificados: o navegador embutido não dispara `visibilitychange`/`focus` e não tem zoom de página;
  - leitor de tela não testado;
  - o fluxo de barbeiro no navegador não foi feito (coberto por testes de integração e HTTP);
  - a home pública aberta leva até cerca de 60 s para refletir uma atualização.
- **Pendente:**
  - lembrete fora do navegador (piloto);
  - feriados;
  - aceite visual (Matheus);
  - staging;
  - validação com o barbeiro na rotina real.

**21/11 — T07, termômetro público da fila (bloco 1.4 do guia, parte pública):** branch `feat/t07-termometro`, derivada de `feat/t06-base-clara` (`b3a0fb5`). **Integrada na `main` pelo PR 8** (21/11), com CI verde.
- `c3bf41e`: regra pura (seis estados na ordem A05, validade de 120 min, horário semanal em Fortaleza, dado inválido ou futuro, `changesAt`, elegibilidade do lembrete).
- `3f7210b`: tabelas `queue_settings`/`queue_status` (migration `0004`, aplicada **só** no banco local), `tenantDb(shopId).queue`, `shop:queue-settings` estrito e auditado.
- `8d1717a`: termômetro na home e `GET /api/fila` (barbearia pelo Host, só campos públicos, `private, no-store`); a página esconde os minutos ao vencer e revalida.
- `4a918c9`: horários fictícios no seed (A/B sempre abertas, C comercial; limite de 60 min só nas fictícias) e `npm run dev:fila`.
- Regras, origem, contrato de dados, o que a T08 grava e roteiro de demonstração: [`FILA.md`](FILA.md). Decisões D-J13, D-T26–D-T28.
- **Verificação:**
  - `npm run check` exit 0: lint, tipos, **311** testes unit/integração, build, **44** HTTP.
  - TDD: os testes da regra pura falharam antes do código. Os testes com banco e HTTP foram escritos depois do código, compensados por 4 mutações detectadas: 120:00 exclusivo, pausa antes de desatualizado, leitura sem filtro de barbearia, leitura que renova `updated_at`.
  - Navegador (build de produção local, `next start`):
    - C Fechado (sábado após 14:00), C normal, A cheia (tema escuro), B pausa, a 360 px;
    - página aberta com a validade vencendo → minutos somem e o servidor confirma Desatualizado;
    - servidor desligado com a página aberta → minutos somem, "não foi possível consultar" (nunca Sem fila);
    - evento de volta à aba disparado manualmente → a página buscou a pausa nova;
    - 640 px (equivale ao zoom de 200% numa tela de 1280) sem rolagem lateral;
    - títulos h1 → h2, `role="status"`, ícones ocultos;
    - console sem erros, exceto as recusas de conexão do teste de servidor desligado.
  - Capturas: `docs/design-capturas/2026-11-21-fila/`.
- **Limites:**
  - o navegador embutido não dispara `visibilitychange` nem `focus` ao trocar de aba, então a suspensão real da aba não foi reproduzida (a lógica de tempo é coberta por testes unitários);
  - a captura de desktop foi renderizada a 1280 px e **salva a 800 px**;
  - leitor de tela real não testado;
  - o zoom foi emulado por largura, não pelo zoom do navegador.
- **Pendente:**
  - T08 (painel, lembrete);
  - feriados;
  - validação com o piloto, inclusive se a informação ajuda o barbeiro na rotina;
  - log estruturado (P-T04);
  - decisão visual sobre temas escuros (A01);
  - avaliação de Matheus.

## Registro de tarefas

| ID | Frente | Estado | Evidência | Próximo passo |
|---|---|---|---|---|
| T00 | Produto/coordenação | Implementada localmente | Inventário; decisões A01, A03–A07 respondidas por Jp em 17/11 | Revisão da equipe |
| T01 | Infra/qualidade | Implementada localmente | `npm run check` exit 0; `npm ci` reproduzido em clone limpo com Node 26 (D-T21); CI verde na `main` | Staging (Fase 0) |
| T03 | Backend/dados | Em andamento | `tenantDb` + 8 testes A/B (Postgres real) | Estender a cada nova tabela |
| T04 | Backend/dados | **Implementada localmente** | 97 testes unit/integração + 19 testes HTTP; 2 testes de mutação; `/security-review`: nenhum achado reportado nesta execução | Proxy confiável e domínio real (A07) antes do staging |
| T12 (parcial) | Infra/qualidade | Em andamento | CI executada no GitHub com sucesso na `main` (17/11) | Staging e backup dependem da Fase 0 |
| T05 | Backend/dados + interface | **Implementada e validada localmente** (Jp, 17/11) | Ajustes: dono administra só barbeiros, trigger de dono ativo, regularização de A/B. Testes da 3ª rodada + novos (ver abaixo) | Pendências de piloto e staging (abaixo) |
| T06 | Interface/design | **Implementada localmente**; base clara integrada na `main` (PR 7, CI verde) | Tema por `shop_id`, componentes compartilhados, A, B e C distintos na mesma build; 219 testes unit/integração + 36 HTTP; AA verificado. Detalhes em `DESIGN.md` e `docs/design.md` | Avaliação das telas por Matheus; aceite |
| T08 | Backend/dados + interface | **Implementada localmente**; integrada na `main` (PR 9, CI verde) | Painel da fila, gravação com revisão e auditoria, lembrete visual; 348 + 54 testes; fluxo completo no navegador. Detalhes em `FILA.md` §6 | Staging; validar com o barbeiro |
| T07 | Backend/dados + interface | **Implementada localmente**; integrada na `main` (PR 8, CI verde) | Regra pura, `GET /api/fila`, termômetro na home; 311 + 44 testes; navegador a 360/640 px. Detalhes em `FILA.md` | T08; validar com o piloto |
| T09 | Backend/dados + interface | **Implementada localmente**; integrada na `main` (PR 11, CI verde) | Contrato, consultas por `tenantDb`, `/cortes`, detalhe, modal, seção na home; 397 + 68 testes; revisor 10/10; navegador a 360 px | Aprovação visual |
| T10 | Backend/dados + interface | **Implementada localmente**; integrada na `main` (PR 12, CI verde); conferida por Jp no navegador local | Fotos autorizadas, gestão de cortes, logo; 503 + 79 testes; revisão focada e `/security-review`; detalhes em `MIDIA.md` | Prova no R2 (P-T08); staging; aceite |
| T11 | Interface + metadados | **Implementada localmente**; integrada na `main` (PR 13, CI verde) | Página da plataforma, dados locais, SEO essencial; 637 + 103 testes; Playwright a 360 px | Aceite visual; staging (P-T10) |
| T13 | Qualidade | Em andamento | Roteiro manual pronto (`ROTEIRO_TESTES.md`); auditoria de Jeiel (04/12) corrigida e integrada na `main` (PR 14, CI verde; `SEGURANCA.md`) | Incluir agenda e reserva no roteiro; testes da equipe; staging |
| T02, T14 | — | A iniciar | — | Qualidade (plano de testes) e T12 |
| F2-AGENDA | Agenda, reservas, fila unificada (Fase 2) | **Implementada localmente**; integrada na `main` (PRs 16, 17, 19, 21 e 23; CI verde) | Textos dos PRs; leitura parcial em 20/12 | Confirmar decisões; revisão; testes da equipe |
| F3-PIX | Pix, sinal, reembolso, remarcação (Fase 3) | **Implementada localmente**; integrada na `main`, só sandbox | Sem prova no provedor | P-T14, P-T20, P-T22, P-T24 |
| F3-2FA | Verificação em duas etapas do dono (Fase 3) | **Implementada localmente**; integrada na `main` (PR 17) | Textos dos PRs; leitura em 20/12 | P-T15 |
| F2-CONTA | Conta do cliente | Em andamento: PR 26 aberto | CI verde; não integrado; conflita com a `develop` em 2 arquivos desde o PR 27 | Resolver conflito; revisão; P-T16 |
| UX-REV | Revisão de UX/UI | **Implementada localmente**; integrada na `develop` (PR 27, CI verde) | 798 + 119 testes, 22 no navegador, axe em 19 telas; capturas em `docs/design-capturas/2026-12-20-ux/` | Aceite visual; P-T25; `main` |

Estados permitidos: a iniciar, em andamento, bloqueada, implementada localmente, validada em staging, aceita.

## Entrega de 18/11 (só documentação)

- Registro de Jp como único desenvolvedor: `01_CONTEXTO.md`, `02_PROGRAMADO.md` §2.1 (avaliação do prazo) e `DECISOES.md` D-J11.
- Correções de registro: estado do GitHub e da CI (`STATUS.md`, `DECISOES.md` §7 e D-T07).
- Achado, sem mudança de código: P-T03 (consultas de `src/server/auth/` fora do `tenantDb`).
- Conferido em 18/11 no ambiente local (Next dev, banco dev):
  - inicial de A e de B → 200, cada uma com o próprio nome;
  - host inexistente → 404;
  - rota interna a partir de B → 404;
  - `X-Forwarded-Host` forjado → ignorado;
  - `/painel` sem sessão → 303 para `/entrar`;
  - `POST /sair` sem `Origin` → 403;
  - login com usuário inexistente → mensagem genérica.
- `npm run check` não foi repetido, porque não houve mudança de código.

## Entrega de 17/11 (4ª rodada — ajustes da T05 e T06)

**Ajustes da T05**
- `5ec907d`: dono administra só barbeiros (desativar, encerrar sessões e gerar código sobre um dono, inclusive si mesmo, → negado); troca de papel removida do painel; trigger `users_keep_active_owner` (migration 0002) impede deixar a barbearia sem dono ativo por qualquer caminho, com teste de concorrência. Teste de dois donos se desativando: ambas negadas, os dois ativos.
- `89874a2`: `regularizeShopOwner` + `npm run db:seed` idempotente e não destrutivo. Base dev: `barbearia-a` (2 cortes) e `barbearia-b` (1 corte) ganharam dono, dados preservados; 2ª execução sem mudanças. Códigos só no terminal.
- `d198384`: Node 26 em `.nvmrc`, `engines` e CI; `@types/node` 26.6.6 (D-T21). Contêiner limpo `node:26`: `npm ci`, Argon2 e `npm run check` exit 0 (185 + 31 testes naquele momento).

**T06** (`a6fce1f`, `1051710`, `57a8e1e` + docs)
- Dados: `shop_branding` (migration 0003), `resolveTheme`/`resolveContent` puros, `shop:branding` com validação estrita e auditoria; identidades fictícias de A e B em `scripts/themes/`.
- Interface: tokens em `globals.css`, componentes em `src/components/ui`, `ThemeScope` no layout das barbearias; início público, entrar, definir senha e painel temáticos.
- Testes: unit 29 novos (contraste WCAG, fallback, injeção de CSS, monograma, conteúdo); integração 5 novos (A/B isolados, alterar A não muda B, entrada inválida não grava, auditoria); HTTP 5 novos (A ≠ B alternando hosts, login temático, alteração de A só em A, tema quebrado → padrão sem injeção, plataforma neutra).
- `npm run check` exit 0: lint, tipos, **219** testes unit/integração, build, **36** HTTP.
- Navegador (Next dev, base local): A (escuro) e B (claro) em início, entrar, definir senha e painel; erro de login, senha definida, expiração (sessão envelhecida 61 min) e saída com mensagens; sair em B não afeta a sessão de A; tema inválido gravado direto no banco para `demo` → paleta escura padrão, `<script>` exibido como texto, aviso ao dono no painel.
- Acessibilidade (skill `design:accessibility-review` + script no navegador, 4 telas × 2 barbearias × 360/1280 px): nenhum texto abaixo de AA (mínimo 6,53:1 em B e 7,68:1 em A); sem campo sem rótulo; 1 `h1` e 1 `main` por tela; sem rolagem horizontal; foco visível de 3 px. Achado e corrigido: links "Definir senha"/"Entrar" com 18 px de altura → 44 × 44 px.
- Console sem erros nem avisos de hidratação; servidor sem erros.
- Não feito: leitor de tela real e zoom de 200%.
- TDD: testes falharam antes do código no ajuste de donos, na regularização e no resolvedor de tema; os testes de integração de `shop_branding` e os HTTP foram escritos junto com o código.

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

### Pendências antes do piloto (não bloqueiam a T07)

1. Operadores autorizados a emitir códigos de recuperação.
2. Registro do canal verificado de cada dono.
3. Limpeza e retenção de `sessions`, `login_throttles`, `password_tokens` e da auditoria.
4. Verificação de senhas comprometidas (lista ampla offline ou serviço externo autorizado).
5. HTTPS real, proxy reverso e comportamento de cache/CDN (A07, P-T01, P-T02).
6. Avaliação da proposta visual (A01) e decisão sobre múltiplos donos/transferência.

## Evidências a preencher durante o desenvolvimento

- Branch e commits: `main` → `ccfdb6b`; `feat/t01-local-foundation` → `5a65221`, `1d408f7`; `feat/t04-host-resolution` → `179e37d` + commits de CI e docs desta rodada
- Comandos executados e resultado: tabela acima
- Testes de A/B e casos de borda: seção acima
- Revisão, staging e aceite: revisão de segurança automatizada registrada; revisão humana, staging e aceite **não registrados**
- Backup/restore, rollback e monitoramento: **não registrado**
- Autorizações externas concedidas: skills/plugins gratuitos de fonte confiável (Jp, 17/11; nenhuma instalação feita); remoto GitHub e push dos commits existentes (Jp, 17/11); PR 1 e Auto-fix (Jp, 17/11); push das branches da base clara, T07 e T08 e abertura dos PRs 7–9 (Jp, 21/11). Deploy e serviços pagos: não autorizados
- Bloqueios e próximo passo: ver acima; próximo passo T07

Campos vazios significam **não registrado**, nunca sucesso implícito.
