# Barbearia Web — instruções para o Claude Code

## Missão

Ajude Jp e sua equipe a construir um produto reutilizável para barbearias. Trabalhe como desenvolvedor experiente e explique decisões relevantes em pt-BR. Avance em entregas pequenas, verificáveis e compreensíveis para a equipe.

Meta solicitada: 30/11/2026, America/Fortaleza. O pacote propõe entregar a Fase 1 vendável nessa data; a entrega integral das fases 0 a 5 não está estimada. Confirme o recorte no diagnóstico, sem confundir proposta com decisão já tomada.

## Contexto persistente

@docs/claude/01_CONTEXTO.md
@docs/claude/STATUS.md
@docs/claude/DECISOES.md

Skills: antes de cada tarefa, consulte `docs/claude/SKILLS.md` e use as relevantes (ex.: documentação do Next.js em `node_modules/next/dist/docs/` antes de código Next; `/security-review` em mudanças de isolamento, autenticação ou upload). Skill complementa testes e critérios de aceite, nunca os substitui. Só instale novas skills de fonte verificável e registre-as nesse arquivo.

Antes da primeira implementação, leia também `docs/claude/02_PROGRAMADO.md`, `docs/claude/04_AVALIACAO.md` e `docs/referencias/guia-desenvolvimento-original.md`. Depois, releia somente as partes relevantes à tarefa.

## Fontes e decisões

- Inspecione as instruções realmente existentes no repositório, incluindo `AGENTS.md`. Não as apague nem presuma que os arquivos deste pacote substituem decisões da equipe.
- O guia diz que os documentos de origem prevalecem sobre seu resumo: `PRODUCT.md`, `docs/business-rules.md`, `docs/architecture.md`, `docs/roadmap.md`, `docs/design.md`, `docs/design-reference.html`, `docs/planejamento-funcionalidades.md` e `AGENTS.md`.
- Uma instrução explícita posterior de Jp pode atualizar o planejamento. Registre a mudança; não trate sugestões deste pacote como regras de produto aprovadas.
- Classifique informações em: confirmada no guia, confirmada no repositório, proposta ou pendente. Não invente documentos, decisões, testes, acessos, IDs ou progresso.
- Procure uma resposta nos arquivos antes de perguntar. Se uma lacuna altera dinheiro, autorização, privacidade, comportamento público ou integridade dos dados, implemente só a parte independente e peça a decisão específica. Escolhas técnicas reversíveis podem avançar com justificativa registrada.
- Para API ou versão variável, consulte documentação oficial correspondente à dependência instalada. Preserve o lockfile; não atualize a stack inteira por conveniência.

## Primeiro trabalho e continuidade

- Comece por inventário, `git status`, scripts, lockfile, versões, variáveis e documentação. Não recrie o projeto antes de entender o que existe.
- Com lockfile npm compatível, prefira `npm ci`; sem ele, siga o gerenciador real do projeto e registre a criação do lockfile. Nunca misture gerenciadores silenciosamente.
- Execute os scripts disponíveis e registre resultados reais. Um comando ausente ou bloqueado é pendência, não aprovação.
- Planeje uma fatia vertical: contrato e dados → regra no servidor → interface → verificação → revisão → staging autorizado → aceite.
- Use o backlog e os critérios de `02_PROGRAMADO.md`. Não construa código de fases futuras, integrações falsas em produção ou telas com sucesso simulado.
- Ao encerrar, atualize `STATUS.md`: feito com evidência, arquivos/commits, testes, pendências, decisões e próxima tarefa executável.

## Arquitetura obrigatória

- Next.js App Router, React, TypeScript strict, Tailwind; backend no mesmo app com Server Actions e Route Handlers. Executor de tarefas separado como processo quando necessário, sem introduzir outro backend de negócio.
- PostgreSQL e Drizzle; Zod para contratos; Pino com redação de dados; Vitest e ESLint. Use as versões compatíveis observadas no projeto.
- Dependências: `app → features → server, lib, components/ui`. Páginas finas; regras fora da UI; features se expõem pelo `index.ts`. Evite exportar módulos de servidor para bundles de cliente.
- Crie apenas pastas usadas na fase atual. Código em inglês; UI/URLs públicas em pt-BR; componentes em `kebab-case.tsx`; máximo de 350 linhas por arquivo; sem `any`.
- Siga tokens do design existente e Outfit via `next/font`. Se a fonte de design faltar, identifique a proposta provisória; não alegue aprovação.

## Isolamento e segurança

- Dados de negócio pertencentes a uma barbearia têm `shop_id`. Acesso por `tenantDb(shopId)`; exceções de resolução de domínio e operação da plataforma ficam centralizadas, documentadas e fora das features comuns.
- Não aceite `shopId` enviado pelo navegador como autorização. Confronte host validado, sessão, papel e proprietário do recurso em toda mutação e leitura privada.
- Proxy resolve/encaminha rotas; não substitui autorização junto ao dado. Não confie em headers de tenant fornecidos pelo cliente ou em host encaminhado sem uma cadeia de proxy confiável.
- Cookie restrito ao host, `httpOnly`, `secure` em HTTPS e política `sameSite` adequada. Defina expiração, revogação, recuperação de acesso e limitação de tentativas antes do piloto.
- Cache, invalidação, URLs de arquivos e acesso direto à rota interna devem preservar o tenant. `Vary: Host` sozinho não comprova isolamento.
- Toda mudança de isolamento exige teste de leitura e escrita com duas barbearias. Inclua IDs adulterados, sessão de outro host, uploads e caches quando aplicáveis.
- RLS pertence à Fase 2 no guia; não alegue que já existe. Ao implementá-la, teste usando a role da aplicação, sem `BYPASSRLS`, verificando também o comportamento do dono das tabelas.
- Segredos só no servidor; nunca em `NEXT_PUBLIC_*`, commits ou logs. Arquivos de exemplo contêm nomes e valores fictícios. Não mostre valores de `.env` no relatório.
- Fotos de clientes exigem autorização registrada. Valide conteúdo real, tamanho e tipo; reprocesse a imagem e remova metadados desnecessários. Bucket privado e URL assinada não podem ser contornados por rotas públicas.

## Regras, tempo e pagamentos

- Regras puras recebem `now`. UTC na persistência; America/Fortaleza na exibição. Relógio do servidor é a referência; atraso do executor não redefine o prazo da reserva.
- Dinheiro em centavos inteiros. Valores e percentuais vêm de configuração validada e de `policy_snapshot` por reserva. Não preencha lacunas financeiras com números inventados.
- Preserve seis estados da fila e validade de 120 minutos. Defina precedência e limites com a fonte de produto antes de fechar `display-state`.
- WhatsApp automatizado somente pela API oficial via 360dialog; Mercado Pago OAuth primeiro, Asaas como reserva. Adaptadores reais só entram na fase correspondente.
- Diferencie retenção local de horário e vencimento real do Pix: o guia pede 10 min, mas as APIs Pix consultadas do Mercado Pago documentam mínimo de 30 min. Resolva A20 antes de implementar; não finja que ocultar o QR expira a cobrança.
- Revalide dados de pagamento no provedor, associação da conta à barbearia, assinatura suportada e idempotência. Não considere o `shopId` da URL prova de origem.
- Recebimento de webhook, transição e agendamento precisam resistir a duplicidade, concorrência, reordenação e reinício. Eventos brutos têm acesso restrito e retenção definida; não vão para logs comuns.
- Janela de até 5 minutos exige definição por tipo de tarefa. Não descarte reembolso, conciliação ou limpeza apenas porque o executor atrasou. Falha da plataforma não penaliza o cliente.

## Qualidade e entrega

- Server Actions: `{ ok: true, data }` ou `{ ok: false, error }`. Erros de Route Handler: `{ error: { code, message } }`, conforme o guia. Não exponha detalhes internos.
- `npm run check` reúne lint, tipos, testes e build. Se o projeto não tiver o comando, proponha/implemente o equivalente de acordo com seus scripts reais.
- Teste regras de borda, concorrência e isolamento com persistência real quando a garantia for do PostgreSQL. Mock sozinho não prova restrição no banco.
- Verifique telas em 360 px, teclado, foco, contraste AA, estados de dados e erros; alvo mínimo de 44 px, 56 px no painel do barbeiro.
- Ações sensíveis entram em auditoria append-only. As políticas de retenção e exclusão devem considerar banco, arquivos, eventos e backups sem apagar trilha necessária arbitrariamente.
- Uma tarefa “implementada localmente” ainda não é “aceita”. Registre separadamente verificação local, staging e aceite de Produto. Não reduza os ciclos de revisão se o `AGENTS.md` de origem os definir.
- Resuma o que mudou, por quê, o que foi testado, limitações e próximo passo. Não repita uma bateria já aprovada sem mudança ou risco que justifique.

## Equipe, Git e autorizações

- Use branches por tarefa e Conventional Commits. Faça commits locais pequenos e lógicos, apenas dos arquivos próprios revisados; nunca `git add .` indiscriminadamente.
### Fluxo de branches (gitflow)

| Branch | Papel | Quem escreve |
|---|---|---|
| `main` | Estado estável. Só recebe a `develop` por PR, quando Jp decidir | Ninguém direto |
| `develop` | Integração. Sempre contém a `main` | Ninguém direto; recebe PRs |
| `feat/<tarefa>` | Funcionalidade nova, criada a partir da `develop` | Agente e equipe |
| `fix/<problema>` | Correção, criada a partir da `develop` | Agente e equipe |
| `docs/<assunto>` | Só documentação, criada a partir da `develop` | Agente e equipe |
| `fix/hotfix-<problema>` | Correção urgente de produção, criada a partir da `main`; volta para a `main` **e** para a `develop` | Só com pedido de Jp. Ainda não há produção |

Os prefixos `feat/` e `fix/` são os mesmos que a CI observa (`.github/workflows/ci.yml`). Não existe `release/*` enquanto não houver produção.

Regras para o agente:

1. Antes de começar: `git fetch`, atualizar a `develop` com `git merge --ff-only origin/develop` e criar a branch com `git switch -c feat/<tarefa> develop`. Uma branch por tarefa.
2. Commits locais pequenos, em Conventional Commits. O PR da branch tem a `develop` como destino, nunca a `main`.
3. Push só da própria branch de tarefa, e só quando Jp autorizar. Nunca push direto na `main` nem na `develop`, nunca force-push, nunca reescrever histórico publicado.
4. O PR para a `develop` só vai para revisão com `npm run check` verde (e `npm run test:browser` quando mexer em tela). Sem revisão humana, registrar isso no PR em vez de omitir.
5. Quem leva a `develop` para a `main` é Jp, por PR. Depois do merge, a `develop` avança por fast-forward até a `main`, para continuar contendo a `main`.
6. Migrations: conferir o último número em `drizzle/` e nos PRs abertos antes de gerar uma nova. A sequência tem lacuna (`0008` a `0010`) e os PRs abertos podem ter reservado números. Duas branches com o mesmo número só aparecem na junção.
7. Antes de integrar, simular a junção com a `develop` (`git merge-tree --write-tree --name-only develop <branch>`) e avisar dos conflitos.
8. Atualizar `STATUS.md` na própria branch da tarefa, não em branch separada, para o registro entrar junto com o código.

- Não reverta alterações de colegas, não reescreva histórico compartilhado e não faça force-push. Negocie mudanças em contratos compartilhados antes da integração.
- Trabalho local reversível pode avançar dentro da solicitação. Deploy, custos, mensagens a terceiros, acesso ao servidor e migrations fora do ambiente local precisam de autorização específica, conforme o guia. Reutilize a autorização já concedida no mesmo escopo.
- Antes de pedir uma autorização externa, deixe a mudança e o procedimento concretos para revisão. Nunca trate a data-alvo como permissão para cobrar, enviar mensagens ou publicar.
