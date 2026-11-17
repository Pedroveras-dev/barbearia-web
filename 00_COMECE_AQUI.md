# Ambiente de desenvolvimento — Barbearia Web

Preparado em 17/11/2026 para Jp e equipe. Meta solicitada: 30/11/2026, no fuso America/Fortaleza.

## O que este pacote entrega

Um ambiente documental para começar no Claude Code: contexto do produto, instruções persistentes, programação do trabalho, primeiro prompt e avaliação crítica do guia. Não contém a aplicação, infraestrutura provisionada nem uma certificação de que o bootstrap funciona.

Interpretei “programado” como **cronograma, backlog e acompanhamento da execução**. Nenhum lembrete, automação agendada ou tarefa externa foi criado.

| Necessidade | Arquivo | Como usar |
|---|---|---|
| Instruções | [CLAUDE.md](CLAUDE.md) | Colocar na raiz do repositório; conciliar com instruções existentes |
| Contexto | [01_CONTEXTO.md](docs/claude/01_CONTEXTO.md) | Visão do produto, stack, fases e regras do guia |
| Programado | [02_PROGRAMADO.md](docs/claude/02_PROGRAMADO.md) | Cronograma de 17 a 30/11, responsabilidades, backlog e marcos |
| Primeiro prompt | [03_PRIMEIRO_PROMPT.md](docs/claude/03_PRIMEIRO_PROMPT.md) | Copiar o bloco indicado para a primeira conversa no projeto |
| Avaliação | [04_AVALIACAO.md](docs/claude/04_AVALIACAO.md) | Nota, lacunas, conflitos aparentes e decisões pendentes |
| Continuidade | [STATUS.md](docs/claude/STATUS.md) | Atualizar ao final de cada entrega; não presumir trabalho concluído |
| Fonte recebida | [guia-desenvolvimento-original.md](docs/referencias/guia-desenvolvimento-original.md) | Cópia integral, sem alterações, do guia fornecido |

## Instalação no projeto

1. Extraia o ZIP em uma pasta de apoio, fora do repositório existente.
2. Se já existe projeto, abra o Claude Code na raiz dele. Compare os arquivos antes de copiar: preserve `AGENTS.md`, `CLAUDE.md`, código e documentação da equipe. Mescle as instruções deste pacote se já houver um `CLAUDE.md`.
3. Copie a pasta `docs/claude/` e a referência original para os caminhos indicados. Se os mesmos caminhos já existem, faça uma comparação e preserve o histórico; não sobrescreva automaticamente.
4. Se ainda não existe projeto, use uma pasta nova e coloque nela o conteúdo deste pacote. O primeiro prompt manda verificar o bootstrap antes de iniciar uma base mínima.
5. Disponibilize no projeto o `navalha_barber-final.zip` e os documentos de origem, **se você os tiver**. Eles são citados pelo guia, mas não foram recebidos nesta análise. Não é preciso paralisar tarefas independentes enquanto faltarem arquivos.
6. Abra o Claude Code na raiz e envie o conteúdo de `03_PRIMEIRO_PROMPT.md`. Para conferir as instruções carregadas, consulte `/memory`; a documentação atual também descreve `/context all`.
7. A equipe revisa o diagnóstico inicial, atribui pessoas às frentes e registra o recorte de entrega no `STATUS.md`.

O `CLAUDE.md` importa somente o contexto resumido e o status. Cronograma, avaliação e guia completo são lidos conforme a tarefa, evitando carregar a mesma documentação inteira em toda sessão. Os arquivos são versionáveis e compartilháveis com a equipe. Não coloque senhas, tokens ou dados de clientes neles.

## O que significa terminar até 30/11

**Proposta de entrega:** primeira versão vendável da Fase 1, com site por barbearia, tema, vitrine, termômetro, painel protegido, fotos, cadastro técnico manual e operação mínima validada.

O objetivo completo das fases 0 a 5 permanece no contexto. Agenda, WhatsApp automatizado, Pix, cobrança recorrente e contratação automática continuam no roadmap. Esta proposta não declara que todo o SaaS ficará pronto em duas semanas nem altera silenciosamente o roadmap da equipe.

Há 14 dias corridos entre 17 e 30/11, inclusive. A viabilidade depende do código existente, da disponibilidade real das pessoas e dos acessos. A confirmação do compromisso vem após o diagnóstico e as provas de conceito iniciais. Se Jp exigir todas as fases nessa data, o Claude deve mostrar dependências, capacidade e alternativas, sem simplesmente retirar requisitos ou prometer tudo.

## Autorização e uso diário

O primeiro prompt autoriza diagnóstico, implementação local, verificações locais e commits pequenos do trabalho próprio. Custos, acesso a servidor, deploy e mensagens a terceiros seguem as autorizações específicas do guia. Quando uma autorização já estiver registrada para um ambiente e ação, o Claude deve reutilizá-la dentro daquele escopo.

Não ative um fluxo em que qualquer push publique produção por acidente. O guia prevê staging após CI em `main`; prepare esse fluxo e habilite-o somente com o destino e a autorização definidos. Cada pessoa trabalha em uma branch, integra por revisão e evita editar o mesmo contrato simultaneamente.

## Limite desta análise

Foi lido integralmente apenas o guia anexado, com todas as seções e fases. Não foi fornecido repositório, pacote de código, documento de design ou documentação de origem. Portanto, referências como D14, D20, D27 a D33 e “ciclos de revisão de 3 a 8” não foram auditadas contra suas fontes. As lacunas apontadas podem já estar resolvidas nesses documentos.

Referência de configuração: [memória e instruções do Claude Code](https://code.claude.com/docs/en/memory), consultada em 17/11/2026. A estrutura do pacote e o plano de entrega são recomendações para este projeto.
