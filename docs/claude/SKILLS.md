# Skills e plugins do Claude Code — Barbearia Web

Avaliação feita em 17/11/2026 com Claude Code 2.1.319. Critério (Jp, 17/11/2026): só fontes da Anthropic, dos mantenedores oficiais da tecnologia ou de fornecedores reconhecidos com autoria e repositório verificáveis; o menor conjunto útil; sem alterar configurações globais nem ampliar permissões.

**Resultado:** nenhuma instalação nova foi necessária para a T04 e a CI. Nada foi adicionado em `.claude/` nem em configurações globais.

## Em uso

| Nome | Autor e fonte | Versão/revisão | Para quê | Etapas |
|---|---|---|---|---|
| Documentação do Next.js no pacote + bloco `AGENTS.md` | Vercel/Next.js, `node_modules/next/dist/docs/` | Igual ao `next` instalado (16.4.6) | Fonte da API da versão real: proxy, `headers()`, Cache Components, streaming | Todas que tocam Next.js |
| `/security-review` | Anthropic, embutido no Claude Code | Versão do Claude Code | Revisão de segurança do diff da branch | Toda mudança de isolamento, autenticação, upload ou rota pública |
| `/code-review` | Anthropic, embutido no Claude Code | Versão do Claude Code | Revisão de correção do diff | Antes de cada integração |
| `superpowers:verification-before-completion`, `superpowers:test-driven-development` | Jesse Vincent, `github.com/obra/superpowers` (listado no marketplace oficial `anthropics/claude-plugins-official`) | Commit fixado pelo marketplace | Evidência antes de declarar algo pronto; testes primeiro | Todas |

## Recomendadas para etapas futuras (não instaladas)

| Nome | Autor e fonte | Quando | Observação |
|---|---|---|---|
| `next-dev-loop` | Vercel, `github.com/vercel/next.js/tree/canary/skills/next-dev-loop` | T06–T09 (telas) | Exige `npm i -g agent-browser` (instalação **global**) e `next dev` rodando. Decidir antes de instalar |
| `claude-security` | Anthropic, `claude-plugins-official` (v0.12.0) | T13, antes do piloto | Varredura profunda, cara em tokens; grava `CLAUDE-SECURITY-*/` na raiz (adicionar ao `.gitignore`) |
| `playwright` | Microsoft, `claude-plugins-official` | T06–T09, se o navegador embutido não bastar | Servidor MCP |
| `github` (MCP) | GitHub, `claude-plugins-official` | Depois do primeiro push | Exige autenticação; sem remoto hoje |

## Avaliadas e não adotadas

- `security-guidance` (Anthropic): instala hooks permanentes em toda edição, fim de turno e commit, faz chamadas extras de LLM e instala o Agent SDK via pip. Intrusivo demais para agora.
- `context7` (Upstash): manda consultas a um serviço externo; a documentação local do Next.js cobre a necessidade.
- `vercel`: integração de deploy, fora do escopo atual.
- `typescript-lsp`: exige binário global.
- PostgreSQL e GitHub Actions: nenhuma skill dos mantenedores oficiais foi encontrada; usar a documentação oficial.

## Como reproduzir em outra máquina

1. Instale o Claude Code; o marketplace `anthropics/claude-plugins-official` já vem registrado.
2. `npm ci` no projeto: a documentação do Next.js vem junto em `node_modules/next/dist/docs/`.
3. `/security-review` e `/code-review` já fazem parte do Claude Code.
4. Superpowers (opcional, por usuário): `/plugin install superpowers@claude-plugins-official`.
5. Para uma skill recomendada, leia o `SKILL.md` e os hooks antes de instalar e registre aqui: data, versão e escopo.

Reavaliar só quando surgir uma necessidade concreta, não a cada tarefa.
