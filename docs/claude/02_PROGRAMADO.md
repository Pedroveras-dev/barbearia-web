# Programado — entrega até 30/11/2026

Data do plano: 17/11/2026. Fuso: America/Fortaleza. Estado: **proposta para validação após o diagnóstico**.

## 1. Compromisso proposto

Entregar uma **primeira versão vendável da Fase 1**: sites por barbearia na mesma aplicação, identidade configurável, vitrine de cortes e fotos, termômetro confiável, painel protegido, criação manual de barbearias e operação mínima comprovada.

“Vendável” significa que a equipe consegue demonstrar, cadastrar e operar uma barbearia piloto com a funcionalidade prometida. Não significa contratação automática, domínio próprio, agenda, WhatsApp automático, Pix ou mensalidade cobrada pelo sistema. Esses recursos continuam nas fases 2 a 5.

O guia original condiciona datas ao encerramento da Fase 0. Este plano atende ao prazo solicitado por Jp usando datas **condicionais**, com uma revisão até 18/11. Não afirma que as PoCs já foram concluídas.

**Ajuste proposto que precisa ficar registrado:** separar o que bloqueia o piloto da Fase 1 das PoCs voltadas a recursos posteriores. VPS, isolamento dos ambientes, HTTPS/wildcard, restauração e baseline técnica são essenciais ao piloto. Caddy para domínio próprio e contas de teste de Pix/360dialog podem seguir em paralelo se a equipe aceitar esse recorte. Nesse caso, a Fase 0 original permanece parcialmente pendente; não será marcada como concluída por conveniência.

## 2. Capacidade e responsáveis

Premissa de planejamento, não fato conhecido: três frentes ativas, com disponibilidade combinada diariamente. Não há nomes, horas ou nível de experiência confirmados. A tabela usa dias corridos e só funciona com disponibilidade explicitamente acordada; não pressupõe trabalho nos fins de semana ou em dias indisponíveis.

| Papel | Responsabilidade | Pessoa |
|---|---|---|
| Produto/coordenação | Fixar recorte, prioridades, conteúdo, critérios e aceite do piloto | A definir pela equipe |
| Backend/dados | Tenancy, autenticação, regras, contratos, migrations e testes de integração | A definir |
| Frontend/experiência | Design, mobile, estados, acessibilidade, vitrine e painel | A definir |
| Infra/qualidade | CI, ambientes, armazenamento, monitoramento, recuperação e revisão | A definir |

Uma pessoa pode acumular papéis; isso reduz a capacidade paralela. Jp é o solicitante e ponto de alinhamento, sem pressupor que ele execute todos os papéis. A paralelização deste plano é entre integrantes da equipe; não exige subagentes de IA.

Até 18/11, registrar disponibilidade, tarefas já existentes, acesso às contas e estimativas relativas P/M/G. Se só uma pessoa tiver poucas horas por dia ou não houver base utilizável, sinalizar risco de prazo imediatamente e propor um recorte explícito. Não compensar falta de capacidade removendo isolamento, autenticação ou recuperação.

### 2.1 Atualização de 18/11/2026: um desenvolvedor

**Fato (Jp, 18/11):** Jp é o único desenvolvedor disponível. Os outros integrantes estão em outro país. As horas por dia de Jp **não foram informadas**. O calendário da seção 3, pensado para três frentes em paralelo, deixa de ser executável como está. Ele fica como referência de ordem, não de datas.

**Avaliação (proposta, não compromisso):**

| Situação em 18/11 | Consequência |
|---|---|
| T00, T01, T04, T05 e T06 implementadas e testadas localmente; CI verde na `main` | Base técnica sólida; a parte de isolamento e login, que é a mais arriscada, já foi feita |
| Faltam T07–T11 (fila, painel da fila, vitrine, fotos, página da plataforma) | Em série, uma pessoa: tamanho relativo M, M, M, G e P. As datas dependem das horas disponíveis |
| Faltam T12–T14 e a Fase 0 (servidor, domínio, HTTPS, backup, R2) | Dependem de **acessos, custos e autorizações** que o código não resolve. É o maior risco para "vendável em 30/11" |
| Tempo de aprendizado | Entender o que já existe faz parte do trabalho e compete com tarefas novas. Não foi estimado |
| Sem revisão por pares | A revisão de outro integrante (§8) fica **pendente** até a equipe voltar. Enquanto isso: `npm run check`, CI, `/code-review` e, nas mudanças de isolamento, autenticação ou upload, `/security-review`, além da conferência pessoal de Jp no navegador. Nada disso substitui a revisão humana |

30/11 continua sendo a **meta** (D-J03). Não é possível afirmar que ela é viável sem conhecer a disponibilidade de Jp. Proposta de níveis de resultado, do mais provável ao mais exigente:

1. **Demonstração local da Fase 1:** fila (T07/T08), vitrine sem fotos de clientes (T09) e página da plataforma (T11) com duas barbearias fictícias.
2. **Release candidata em staging:** exige T12 e Fase 0 desbloqueadas (servidor, domínio, R2) e autorizações de deploy e de custo.
3. **Fase 1 vendável em produção** com piloto: exige também backup e restauração medidos, fotos autorizadas (T10), aceite do piloto e os itens PILOTO de `DECISOES.md` §10.

Próximo passo de planejamento: Jp informa as horas por dia e os dias disponíveis até 30/11. Com isso, recalcular as datas e escolher o nível-alvo. Até lá, seguir T07 → T08 → T09, que não dependem de acessos externos. Não cortar isolamento, autenticação, recuperação ou testes para caber na data.

## 3. Calendário de execução

| Data | Backend e dados | Frontend e conteúdo | Infra, qualidade e saída do dia |
|---|---|---|---|
| 17/11 | Inventariar código, docs, schema, scripts e bootstrap; rodar baseline | Inventariar telas/tokens e lacunas de design | Levantar acessos, equipe e bloqueios; registrar diagnóstico T00 |
| 18/11 | Corrigir baseline; acordar contratos e decisões P0 | Aprovar estrutura das telas e estados da Fase 1 | Confirmar capacidade e recorte; preparar CI e plano de ambientes |
| 19/11 | Schema mínimo, `tenantDb`, seed de A/B e criação manual | Componentes base, tema e estados de dados | Validar PostgreSQL/driver alvo e HTTPS/wildcard em destino autorizado |
| 20/11 | Host confiável, cache por tenant e autenticação | Layout público e entrada do painel | Provar acesso ao R2; testar separação inicial entre A/B |
| 21/11 | Sessões, papéis, revogação e limites de login | Painel base e fluxo de autenticação | Revisão das mutações, permissões e recuperação de acesso |
| 22/11 | `display-state`: seis estados, relógio, horários e validade | Termômetro com estado textual e informações de atualização | Testes de 60/120 min, fechado, pausa e falha de rede |
| 23/11 | Operações da fila e contrato `/api/fila` | Painel da fila, lembrete e atualização visível | Demonstração ponta a ponta: painel altera apenas sua barbearia |
| 24/11 | Consultas e mutações da vitrine com filtros | Vitrine, detalhe/modal e URL compartilhável | Testar filtros, teclado, vazios e erros |
| 25/11 | Upload/reprocessamento, autorização e acesso às imagens | Gestão de fotos/cortes e conteúdo do piloto | Revisar R2, referências privadas, remoção e tratamento de erros |
| 26/11 | Corrigir integrações entre as fatias; script de onboarding | Página da plataforma, identidade, contatos e SEO essencial | Congelar funcionalidades ao fim do dia; release candidata |
| 27/11 | Corrigir falhas de isolamento, sessão e consistência | Revisão mobile, foco, contraste e desempenho | `check`, testes com A/B e smoke em staging autorizado |
| 28/11 | Validar migrations e compatibilidade de rollback | Ajustes resultantes da revisão | Restaurar backup em ambiente isolado, medir RPO/RTO e validar alertas |
| 29/11 | Correções finais e cadastro técnico do piloto | Demonstração com conteúdo autorizado e teste pelo barbeiro | Aceite de Produto, manual curto, pendências classificadas |
| 30/11 | Release identificada e conferência dos dados | Conferência final das páginas e painel | Publicação autorizada, smoke e entrega; ou registrar o bloqueio real |

Se a execução começar depois de 17/11, usar a data real e recalcular os dias restantes. Não marcar etapas retroativamente como cumpridas. Infraestrutura e contas devem ser desbloqueadas desde os primeiros dias, mesmo quando o teste final está programado para depois.

## 4. Backlog pronto para refinamento

Cada item precisa de responsável nominal, critérios finais, esforço e dependências confirmadas antes de entrar em “em andamento”. Os critérios abaixo são base de refinamento, sem substituir os documentos de origem.

| ID | História/resultado | Dependências | Critério de aceite observável |
|---|---|---|---|
| T00 | Como equipe, quero conhecer o estado real para planejar a entrega | Arquivos disponíveis | Inventário distingue recebido/ausente; comandos executados têm saída; riscos e recorte registrados |
| T01 | Como desenvolvedor, quero uma base reproduzível | T00 | Instalação pelo lockfile, ambiente exemplo sem segredos e `check` reproduzível; bloqueios externos explícitos |
| T02 | Como produto, quero contratos e regras definidos | T00 + decisões A01–A05 da avaliação | Papéis, fila, layout, dados e fase acordados; nenhuma constante de negócio inventada |
| T03 | Como plataforma, quero criar e separar barbearias | T01/T02 | Dado A e B, quando A consulta/altera um recurso de B, então nenhum dado de B é lido ou modificado |
| T04 | Como visitante, quero acessar o site correto pelo host | T03 | Host desconhecido falha de modo seguro; rota interna, cache, headers e troca de host não expõem outro tenant |
| T05 | Como dono/barbeiro, quero operar somente com minhas permissões | T03/T04 | Sem sessão não há mutação; papel inadequado é negado; logout/revogação encerram acesso conforme contrato |
| T06 | Como barbearia, quero minha identidade sem um fork de código | T02/T04 | A e B exibem temas/conteúdos diferentes na mesma build; cores mantêm contraste adequado |
| T07 | Como cliente, quero saber se a fila está atualizada | T02/T05/T06 | Os seis estados são reproduzíveis; com 120 min e 1 s sem atualização não há minutos de espera apresentados como atuais |
| T08 | Como barbeiro, quero manter a fila pelo celular | T05/T07 | Mutação válida persiste; erro não exibe sucesso; atualização só afeta o próprio site; lembrete aos 60 min pelo canal aprovado |
| T09 | Como cliente, quero explorar e compartilhar cortes | T03/T06 | Filtro na URL reproduz a lista; modal funciona por teclado; carregar/vazio/erro têm saída utilizável |
| T10 | Como dono, quero publicar fotos autorizadas com segurança | T05/T09 + R2 | Upload valida e reprocesse conteúdo; foto sem autorização não publica; A não acessa arquivo privado de B |
| T11 | Como equipe, quero uma página de apresentação e sites encontráveis | T06/T09 | Dados reais de contato/horários são conferidos; metadados por tenant; staging não indexável; sem promessas de recurso futuro |
| T12 | Como operador técnico, quero uma publicação recuperável | T01 + acessos autorizados | CI gera imagem identificada; staging separado; backup externo/PITR e restore medidos; rollback documentado |
| T13 | Como equipe, quero comprovar que o MVP funciona | T03–T12 | `check` passa; testes reais de A/B e smoke passam; riscos de produção classificados; revisão documentada |
| T14 | Como barbearia piloto, quero usar o produto e receber orientação | T13 + aceite | Cadastro manual funciona, painel é demonstrado, responsável sabe atualizar fila/conteúdo; release e pendências entregues |

SEO essencial é uma **complementação proposta** para a finalidade de vender sites: título/descrição/canonical corretos por host, indexação controlada e informações locais coerentes. Não é uma nova frente de marketing ou um projeto de analytics.

## 5. Contratos e decisões que liberam trabalho

- **Até 18/11:** localizar fontes/bootstrap; confirmar recorte; nomear responsáveis; definir disponibilidade; escolher autenticação compatível; resolver matriz de permissões e semântica da fila.
- **Até 20/11:** comprovar acessos de infraestrutura/R2; acordar domínios, origem confiável do host e política de cache; definir fluxo de autorização das fotos.
- **Até 23/11:** ter uma fatia ponta a ponta demonstrável em duas barbearias, com login, fila e home.
- **Até 26/11:** concluir features da versão; qualquer novo pedido entra em backlog ou substitui explicitamente outro item.
- **Até 29/11:** concluir revisão, restauração e aceite. Pendência crítica é impeditiva de produção, mesmo com a data próxima.

A interface usa o mesmo contrato Zod do servidor. Frontend pode trabalhar com fixtures locais claramente identificadas; a feature só é concluída quando integrada à persistência real. Dados fictícios nunca são apresentados como uso real de cliente.

## 6. Critério de entrega em 30/11

- [ ] Há release/commit identificável e documentação de execução atualizada.
- [ ] Pelo menos duas barbearias de teste comprovam isolamento de dados, host, sessão, cache e arquivos.
- [ ] A barbearia piloto tem tema, conteúdo autorizado, vitrine, horários e termômetro utilizáveis.
- [ ] Dono/barbeiro acessam o painel com permissões definidas; recuperação e revogação têm procedimento.
- [ ] Os seis estados da fila e a validade são demonstrados, inclusive falhas de atualização.
- [ ] Uploads e fotos respeitam os contratos de visibilidade, autorização e remoção.
- [ ] `check` passa; revisão e verificação no navegador têm evidência.
- [ ] Staging e produção têm separação de dados/segredos; produção usa HTTPS e banco não exposto.
- [ ] Backup, PITR, restauração, monitor externo e rollback foram verificados no escopo da release.
- [ ] Produto aceita os critérios e conhece os recursos que ainda não existem.
- [ ] Deploy tem autorização registrada; após publicação, smoke confirma o ambiente correto.

Sem esses itens, registrar exatamente “demonstração”, “release candidata” ou “bloqueada para produção”, conforme a realidade. Não declarar o SaaS completo nem a Fase 0 inteira encerrados sem evidência.

## 7. Se houver atraso

| Situação | Resposta |
|---|---|
| Baseline quebrada ou bootstrap ausente em 18/11 | Medir correções; comparar recuperação com base mínima nova; registrar mudança de estimativa |
| Acessos externos não disponíveis até 20/11 | Continuar desenvolvimento/testes locais; demonstrar limitações; não inventar produção ou integrar conta pessoal por improviso |
| Fila ponta a ponta não demonstrável em 23/11 | Suspender melhorias visuais opcionais e recursos novos; concentrar na fatia crítica |
| Feature incompleta em 26/11 | Negociar recorte explicitamente; não transferir trabalho para os dias de recuperação/aceite sem replanejar |
| Isolamento, autenticação ou restore falham | Bloquear publicação real até correção; entregar candidato com pendências claras |
| Equipe quer fases 2/3 também até 30/11 | Auditar maturidade e dependências primeiro; novo escopo precisa de capacidade comprovada e dos mesmos critérios de qualidade |

Ordem sugerida para retirar extras: animações sofisticadas, variações adicionais de layout, conteúdo secundário e conveniências de administração. Agenda, Pix e WhatsApp automático já estão fora do recorte proposto. Não cortar testes de isolamento, validações, fotos autorizadas ou recuperação para caber na data.

## 8. Rotina, commits e sequência posterior

Daily de até 15 minutos: feito com evidência, próximo resultado e impedimento. Contrato compartilhado tem um responsável por vez. Branch curta por tarefa e revisão de outro integrante antes de integrar. Um commit deve representar uma mudança compreensível; não gerar commits vazios para simular andamento.

Exemplos de assuntos, somente quando houver o trabalho correspondente: `docs: register project baseline`, `fix: restore reproducible build`, `feat: enforce shop isolation`, `feat: add scoped sessions`, `feat: show queue freshness`, `feat: manage haircut gallery`, `test: verify tenant boundaries`, `chore: prepare staging release`.

Depois da entrega: Fase 2 (agenda/WhatsApp/RLS) → Fase 3 (Pix/política/2FA/conciliação) → Fase 4 (planos/dados/recorrência) → Fase 5 (contratação/operação/domínios). Estimar cada fase após validar a anterior e as pendências do guia. Não há datas prometidas para essas fases neste pacote.
