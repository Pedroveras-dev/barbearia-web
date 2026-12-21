# Referências, skills e plugins do Claude Code — Barbearia Web

Avaliação inicial em 17/11/2026 com Claude Code 2.1.319. Critério (Jp, 17/11/2026): só fontes da Anthropic, dos mantenedores oficiais da tecnologia ou de fornecedores reconhecidos com autoria e repositório verificáveis; o menor conjunto útil; sem alterar configurações globais nem ampliar permissões.

**Instalações:** nenhuma. Nada foi adicionado em `.claude/` nem em configurações globais.

As três categorias são diferentes e não se somam:

- **Referência técnica:** documentação lida para decidir; não é uma skill.
- **Skill:** instrução empacotada que o Claude Code carrega sob demanda (`Skill`/`/nome`).
- **Plugin:** pacote instalável que pode trazer skills, hooks, agentes ou servidores MCP.

## 1. Referências técnicas

| Referência | Fonte | Versão | Uso registrado |
|---|---|---|---|
| Documentação do Next.js no pacote (`node_modules/next/dist/docs/`) e bloco gerado no `AGENTS.md` | Vercel/Next.js | Igual ao `next` instalado (16.4.6) | T04: proxy, `headers()`, Cache Components, 404 durante streaming. T05: autenticação, cookies, Server Actions |
| Código-fonte do Next.js instalado (`node_modules/next/dist/server/`) | Vercel/Next.js | 16.4.6 | T04: comportamento do rewrite e do `Vary` |
| NIST SP 800-63B-4, OWASP Password Storage / Session Management / ASVS 5.0 | NIST, OWASP | Versões vigentes em 11/2026 | T05: política de senha, hash, sessão (resumo em `AUTENTICACAO.md`) |

## 2. Skills

| Skill | Autor e fonte | Carregada e usada? | Observação |
|---|---|---|---|
| `frontend-design:frontend-design` (T09) | Anthropic, marketplace oficial | **T09: carregada pelo subagente de telas** para a composição da vitrine dentro da base clara | Sem instalação nova |
| `/security-review` | Anthropic, embutida no Claude Code | **T04 e T05: sim** (`1d408f7..179e37d`; `139c9b0..5e64ab2`). **T07: sim** (`origin/main..4a918c9`, inclui a base clara). **T08: sim** (foco em `4562f68..7aa4b91`) | Revisão automatizada; ver escopo e limites em `DECISOES.md` §9 |
| `/code-review` | Anthropic, embutida no Claude Code | Não usada até agora | Disponível para revisão de correção antes de integrar |
| `claude-code-setup:claude-automation-recommender` | Anthropic, plugin `claude-code-setup` (marketplace oficial) | **T05: sim**, a pedido de Jp | Somente leitura. Sugestões de hooks/automações ficam no **backlog** (Jp, 17/11): nada instalado |
| `frontend-design` | Anthropic, marketplace oficial `claude-plugins-official` (v1.1.1) | **T06: lido do cache do marketplace** (SKILL.md), não instalado. **21/11: carregado pela ferramenta Skill** (já disponível na sessão, nenhuma instalação feita por este projeto) para a base clara | Direção visual: plano de tokens antes do código, evitar padrões genéricos, um único elemento marcante |
| `design:accessibility-review` | Anthropic, plugin `design` 1.2.0 (já habilitado) | **T06: sim. 21/11: roteiro aplicado à base clara** (contraste calculado, teclado e foco a 360 px). **T07: não carregada**; as verificações (estrutura de títulos, `role="status"`, ícones ocultos, 360 px, 640 px) foram feitas diretamente no navegador | Roteiro WCAG 2.1 AA; auditoria automatizada no navegador (contraste, alvos, rótulos, landmarks) + teclado |
| `superpowers:*` (verification-before-completion, test-driven-development) | Jesse Vincent, `github.com/obra/superpowers`, via marketplace oficial | **T04: não carregada. T05: `test-driven-development` carregada e usada** (falha observada nas regras puras). **T07: `test-driven-development` carregada e usada** nas regras da fila (falha observada antes do código; mutações detectadas). **T08: usada** (logger, gravação autorizada e contrato do formulário com falha observada antes do código; 2 mutações detectadas) | Disponível na sessão; não foi carregada na rodada da T04 |

Disponíveis nesta máquina mas **não adotadas** por procedência não verificada no projeto: skills do pacote `anthropic-skills:*` sem autor/repositório identificáveis (ex.: `email-and-password-best-practices`, `better-auth-best-practices`, `create-auth`, `owasp-security`). O nome do pacote não comprova autoria.

## 3. Plugins

| Plugin | Fonte | Situação | Quando considerar |
|---|---|---|---|
| `superpowers` | obra/superpowers, marketplace oficial | Já habilitado no usuário (não instalado por este projeto) | — |
| `claude-code-setup` | Anthropic, marketplace oficial | Já habilitado no usuário | — |
| `next-dev-loop` (skill da Vercel) | `github.com/vercel/next.js/tree/canary/skills/next-dev-loop` | Não instalado | T06–T09 (telas). Exige `npm i -g agent-browser` (instalação **global**): decidir antes |
| `claude-security` | Anthropic, marketplace oficial (v0.12.0) | Não instalado | T13, antes do piloto. Grava `CLAUDE-SECURITY-*/` na raiz (adicionar ao `.gitignore`) |
| `playwright` (MCP) | Microsoft, marketplace oficial | Não instalado | Se o navegador embutido do app não bastar |
| `github` (MCP) | GitHub, marketplace oficial | Não instalado | Depois do primeiro push autorizado |

Avaliados e não adotados:

- `security-guidance` (Anthropic): hooks permanentes em toda edição, fim de turno e commit; chamadas extras de LLM; instala o Agent SDK via pip.
- `context7` (Upstash): envia consultas a serviço externo; a documentação local cobre a necessidade.
- `vercel`: deploy, fora do escopo.
- `typescript-lsp`: exige binário global.
- PostgreSQL e GitHub Actions: nenhuma skill dos mantenedores oficiais encontrada; usar a documentação oficial.

## Como reproduzir em outra máquina

1. Instale o Claude Code; o marketplace `anthropics/claude-plugins-official` já vem registrado.
2. `npm ci` no projeto: a documentação do Next.js vem junto em `node_modules/next/dist/docs/`.
3. `/security-review` e `/code-review` já fazem parte do Claude Code.
4. Opcional, por usuário: `/plugin install superpowers@claude-plugins-official`.
5. Antes de instalar qualquer item recomendado, leia o `SKILL.md`, scripts e hooks e registre aqui data, versão e escopo.

Reavaliar só quando surgir uma necessidade concreta, não a cada tarefa.

## Avaliação de ferramentas na T09 (21/11/2026)

| Ferramenta | Fonte | Decisão | Motivo |
|---|---|---|---|
| Playwright (CLI ou MCP) | Microsoft | **Não instalada** | Exige baixar navegadores (centenas de MB) e uma instalação nova. O navegador embutido do app, já aprovado, cobriu teclado, modal, Voltar/Avançar e 360 px. Limite que continua: troca real de abas e zoom real de 200% |
| frontend-design | Anthropic | **Usada** (subagente de telas) | Composição da vitrine, sem mudar tokens |
| PR Review Toolkit (`pr-test-analyzer`) | Anthropic | **Não usada** | Está no catálogo oficial, mas não está habilitada nesta sessão, e não surgiu dúvida concreta de cobertura (o revisor de critérios não apontou lacuna) |
| Subagentes nativos | Claude Code | **Usados** (dados, telas e um revisor como visitante) | Pedido de Jp; arquivos separados por dono, banco de teste usado por um de cada vez |


## Avaliação de ferramentas na T10 (22/11/2026)

| Ferramenta | Fonte | Decisão | Motivo |
|---|---|---|---|
| `/security-review` | Anthropic, embutida | **Usada** sobre `1e6a168..HEAD` | Autorização, URLs assinadas e acesso aos originais. Nenhum achado reportado (`DECISOES.md` §9) |
| Revisor focado (subagente nativo, só leitura) | Claude Code | **Usado** | Caminho do original privado até a publicação. Os achados e o que foi corrigido estão em `STATUS.md` |
| Playwright (CLI ou MCP) | Microsoft | **Não instalado** | Exigiria baixar navegadores e fazer uma instalação nova. Os testes HTTP cobriram envio, publicação e revogação, e o navegador foi conferido por Jp manualmente no painel |
| frontend-design | Anthropic | **Usada** (subagente editorial) | Composição do painel dentro da base clara, sem tokens novos |
| Subagentes nativos | Claude Code | **Usados**: armazenamento, editorial e revisor | Pedido de Jp. Arquivos com dono definido, bancos de teste separados (`barbearia_test` e `barbearia_editorial_test`) e commits feitos pelo integrador |
| Dependências novas | sharp (Lovell Fuller, Apache-2.0), AWS SDK v3 (Amazon, Apache-2.0) | Versões fixas com mais de duas semanas | Reprocessador de imagem e API S3 do R2. O sharp já vinha no lockfile, como dependência opcional do Next |

## Avaliação de ferramentas na T11 (29/11/2026)

| Ferramenta | Fonte | Decisão | Motivo |
|---|---|---|---|
| Playwright MCP (`@playwright/mcp`, Chromium) e `playwright-cli` com a skill `playwright-cli` | Microsoft | **Usado** (MCP) na verificação final | Instalado por Jp **no nível do usuário**, não pelo projeto: o MCP está em `~/.claude.json`, a CLI é global e o Chromium está em `~/.cache/ms-playwright`. Serviu para conferir plataforma, A e B no mesmo build a 360 px (metadados, canonical, foco por teclado, alvos de 44 px, console) e salvar as capturas. Observação: o MCP está configurado como `@latest`, sem versão fixa. Os arquivos que ele grava (`.playwright-mcp/`) ficam fora do Git |
| frontend-design | Anthropic | **Usada** (subagente de conteúdo) | Composição da página da plataforma na base clara, sem tokens novos |
| `/security-review` | Anthropic, embutida | **Usada** sobre `a89aa5e..HEAD` | O proxy e a leitura do host mudaram (isolamento). Resultado em `DECISOES.md` §9 |
| Subagentes nativos | Claude Code | **Usados**: conteúdo/layout e metadados/indexação | Pedido de Jp. Um dono por arquivo de rota; testes de integração do conteúdo no `barbearia_editorial_test`; build e testes HTTP só com o subagente de metadados |

## Avaliação de ferramentas na revisão de UX (20/12/2026)

| Ferramenta | Fonte | Decisão | Motivo |
|---|---|---|---|
| `design:design-critique` | Plugin de design já habilitado | **Usada** | Roteiro da análise: primeira impressão, usabilidade, hierarquia, consistência e acessibilidade |
| Playwright e axe-core | Já no projeto (`devDependencies`) | **Usados** | Capturas dos três perfis e verificação AA das telas fora da suíte |
| Subagentes | Claude Code | **Não usados** | Não foram pedidos |
