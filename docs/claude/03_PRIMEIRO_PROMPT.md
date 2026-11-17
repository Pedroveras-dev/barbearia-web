# Primeiro prompt para o Claude Code

Abra o Claude Code na raiz do repositório, depois de adicionar/mesclar este pacote. Copie o bloco abaixo. Se houver um `CLAUDE.md` preexistente, preserve e concilie suas instruções antes de substituir qualquer arquivo.

```text
Vamos começar o Barbearia Web. Sou Jp e estou desenvolvendo com minha equipe uma base reutilizável para vender sites a barbearias. Quero uma entrega até 30/11/2026, no fuso America/Fortaleza.

Leia o CLAUDE.md e as instruções existentes no repositório. Depois leia:
- docs/claude/01_CONTEXTO.md
- docs/claude/02_PROGRAMADO.md
- docs/claude/04_AVALIACAO.md
- docs/claude/STATUS.md
- docs/referencias/guia-desenvolvimento-original.md

O pacote propõe a Fase 1 vendável como entrega para o dia 30. O objetivo completo das fases 0 a 5 continua válido. Verifique essa proposta contra o estado real do projeto; não prometa todas as fases, não altere silenciosamente as decisões de produto e não confunda o guia com código já validado.

Faça nesta primeira rodada:

1. Diagnóstico do que existe.
Inspecione git status, estrutura, package.json, scripts, lockfile, versões, schema, migrations, testes, configuração de ambientes e instruções locais. Não imprima segredos. Procure os documentos de origem citados no guia e o bootstrap navalha_barber-final.zip, apenas nos caminhos disponíveis do projeto. Diga quais encontrou e quais faltam. Não substitua o projeto por um boilerplate antes dessa verificação.

2. Baseline verificável.
Instale pelo lockfile e pelo gerenciador existente, sem atualizar versões em massa. Execute os checks disponíveis e o npm run check, se existir. Registre o que passou, falhou, está ausente ou depende de credenciais. Se o comando não existe, identifique os scripts equivalentes. Não diga que testou o que não executou.

3. Escopo e sequência realistas.
Compare o diagnóstico com o plano até 30/11. Separe fatos confirmados, propostas e decisões pendentes. Mostre o mínimo que libera a Fase 1, as PoCs ainda necessárias, riscos do prazo e tarefas paralelas para a equipe. Não invente nomes ou disponibilidade. Se uma regra de negócio estiver incompleta, sinalize a pergunta específica e avance nas partes independentes.

4. Primeira entrega concreta.
Depois do diagnóstico, corrija impedimentos locais pequenos que estejam comprovados e estabeleça uma baseline reproduzível. Se ela já estiver saudável, implemente uma fatia mínima de isolamento com duas barbearias fictícias, A e B, verificando leitura e escrita pelo tenantDb. Use PostgreSQL real quando o teste depender do comportamento do banco. Preserve a arquitetura e os contratos encontrados.

Se não existir código nem bootstrap disponível, registre isso e inicie apenas a fundação local da Fase 1 com a stack do guia, configuração validada, scripts de qualidade e duas barbearias de teste. Não crie pastas de fases futuras, não invente o design aprovado e não implemente Pix, agenda ou WhatsApp nesta primeira rodada.

5. Histórico e continuidade.
Autorizo alterações locais reversíveis, verificações locais e commits locais pequenos apenas do trabalho produzido e revisado nesta tarefa. Preserve alterações de colegas. Não faça push, merge, deploy, acesso a servidor, mensagens externas, contratação ou cobrança sem autorização específica para a ação; reutilize autorizações já concedidas no mesmo escopo. Migrações locais só podem usar banco de desenvolvimento identificado e descartável, sem resetar dados preexistentes por suposição.

Atualize docs/claude/STATUS.md com o diagnóstico, decisões, evidências, commits, testes, bloqueios e próximo passo. Caso a primeira fatia esteja bloqueada, entregue as correções/documentação independentes e explique exatamente o que falta.

No fim, responda em pt-BR com: estado real do projeto; arquivos alterados e motivo; comandos executados e resultado; recorte proposto para 30/11; pendências que exigem decisão; próxima tarefa executável. Explique as decisões para eu acompanhar o desenvolvimento com minha equipe.

Comece agora pelo diagnóstico e avance até a primeira entrega local verificável. Não pare apenas em um plano e não tente construir o produto inteiro de uma vez.
```

## Prompt curto para retomar em outra sessão

```text
Retome o Barbearia Web. Leia CLAUDE.md e docs/claude/STATUS.md, confira git status e confirme a data real. Consulte a tarefa atual em docs/claude/02_PROGRAMADO.md e as fontes correspondentes. Continue a próxima entrega independente e autorizada, preservando mudanças dos colegas e o recorte registrado para 30/11/2026. Verifique o resultado, faça um commit local lógico se aplicável e atualize STATUS.md com evidências e próximo passo. Não trate o status antigo como prova de que o ambiente atual está íntegro.
```
