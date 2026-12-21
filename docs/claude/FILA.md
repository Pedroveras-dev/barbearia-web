# Termômetro e painel da fila — Barbearia Web (T07 e T08)

Documento **criado pela equipe/Claude** em 21/11/2026. Não é documento de origem. Estado: T07 e T08 **implementadas localmente**. Não foram validadas em staging, nem aceitas pela equipe ou pela barbearia piloto. Evidências em [`STATUS.md`](STATUS.md).

- **T07:** a parte **pública** do bloco 1.4 do guia (estados, validade e exibição).
- **T08:** o **painel da fila** do bloco 1.3 (dono e barbeiro atualizam a própria barbearia) e o **lembrete** do bloco 1.4, que é um aviso visual dentro do painel aberto. Detalhes na seção 7.

## 1. Regras e origem

Ordem de avaliação: o primeiro estado que se aplicar vence.

| # | Condição | Estado exibido | Minutos? | Origem |
|---|---|---|---|---|
| 1 | Fora do horário de funcionamento | Fechado | Não | Guia ("Fechado por horário") |
| 2 | Aberto, sem informação válida ou com mais de 120 min | Desatualizado | Não | Guia (120 min) |
| 3 | Informação válida com pausa | Pausa | Não | Guia (estado) |
| 4 | Espera informada = 0 | Sem fila | Não | Guia (estado) |
| 5 | Espera ≥ limite da barbearia | Fila cheia | Sim | Guia (estado) |
| 6 | 0 < espera < limite | Fila normal | Sim | Guia (estado) |

- **A ordem** é proposta de Jp (17/11/2026), ainda a validar com o piloto.
- **O limite de "fila cheia"** é configurado por barbearia, sem valor padrão no sistema. O valor de 60 min é proposta de Jp e foi aplicado só às barbearias fictícias (Jp, 21/11).
- **A espera** é a que a barbearia informou (Fase 1). Ela aparece como foi informada e **não diminui sozinha**. O cálculo automático por atendimentos é da Fase 2.

### Convenções técnicas (D-T26, reversíveis)

| Tema | Convenção |
|---|---|
| Fronteira dos 120 min | Exatamente 120:00 ainda vale; a partir de 120:00 e 1 ms, Desatualizado. Segue o guia ("120 min e 1 s" já é desatualizado). Testado em 119:59, 120:00, 120:00,001 e 120:01 |
| Horário no futuro | Até 60 s à frente do relógio do servidor é aceito (diferença de relógios). Mais que isso é inválido, ou seja, Desatualizado. A validade sempre termina em `atualização + 120 min` |
| Dado inválido | Espera fora de 0–720, não inteira, ausente sem pausa, pausa que não é booleana ou data inválida → Desatualizado ("sem informação válida") |
| Falha de banco ou de rede | "Não foi possível consultar a fila". **Nunca** Sem fila nem zero minutos |
| Sem horário ou sem limite configurados | Termômetro escondido; a home mantém o aviso "em preparação" (Jp, 21/11) |
| Horário de funcionamento | Semanal, em America/Fortaleza. Até 4 intervalos por dia (permite almoço). Abre no minuto de início e fecha no minuto de fim. Um intervalo cujo fim não é depois do início passa da meia-noite; `24:00` fecha à meia-noite |
| Feriados e datas especiais | **Pendente** (Jp, 21/11): só existe o horário semanal |
| Reabertura | Nada é zerado automaticamente. Ao abrir, a última informação continua valendo só se tiver até 120 min; senão, Desatualizado até a barbearia atualizar |

## 2. Dados

| Tabela | Conteúdo | Quem grava |
|---|---|---|
| `queue_settings` | `config` JSON validado: `{ version: 1, fullThresholdMinutes, hours: { sun…sat: [["HH:MM","HH:MM"], …] } }` | Equipe da plataforma, por comando (`npm run shop:queue-settings`), com auditoria `shop.queue_settings_updated` |
| `queue_status` | `wait_minutes` (0–720 ou nulo), `paused`, `updated_at` | **T08**, pelo painel. Hoje, só o script de desenvolvimento |

**Entram na regra:** horário semanal, limite, espera, pausa, `updated_at` e `now`, que é o relógio do servidor. **Saem:** estado; minutos, só em normal/cheia; horário da informação; e `changesAt`, o instante em que a visão deixa de valer (fim da validade ou próxima abertura/fechamento).

**O que a T08 grava (implementado, seção 6):**
- Espera inteira de 0 a 720 min, ou a pausa.
- `updated_at` com o **relógio do servidor** no momento da atualização, nunca com um valor enviado pelo navegador.
- A barbearia vinda da sessão e do host, nunca de um `shopId` do formulário.
- O banco já recusa valores fora da faixa e espera ausente sem pausa (constraints).
- O lembrete aos 60 min já tem a regra de elegibilidade pronta (`isReminderDue`), mas o acionamento e a apresentação são da T08. Nesta tarefa nenhuma notificação é enviada.

## 3. Arquivos

| Camada | Arquivo | Responsabilidade |
|---|---|---|
| Regra (pura) | `src/server/queue/opening-hours.ts` | Horário semanal: validação estrita, "está aberto?", próxima mudança |
| Regra (pura) | `src/server/queue/display-state.ts` | Seis estados, validade, dados inválidos, `changesAt`, elegibilidade do lembrete |
| Dados | `src/server/db/schema.ts`, `drizzle/0004_termometro_fila.sql` | Tabelas `queue_settings` e `queue_status` |
| Dados | `src/server/db/tenant.ts` (`queue`) | Leitura e gravação presas à barbearia (`tenantDb`); ler nunca grava |
| Plataforma | `src/server/platform/queue-settings.ts`, `scripts/set-queue-settings.ts` | Configuração por comando, estrita e auditada |
| Leitura pública | `src/features/queue/server/public-queue.ts` | Junta configuração, informação e `now`; trata falha como "indisponível" |
| Rota | `src/app/(tenant)/[domain]/api/fila/route.ts` | `GET /api/fila`: barbearia pelo `Host`, só campos públicos, `private, no-store` |
| Interface | `src/features/queue/components/queue-thermometer.tsx` | Mostra o estado em texto e ícone; esconde os minutos em `changesAt`; revalida ao voltar para a aba, ao reconectar, ao restaurar a página e a cada 60 s com a aba visível |
| Interface | `src/features/queue/deadline.ts`, `format.ts` | Tempo ancorado no servidor (não confia no relógio do aparelho); horário em Fortaleza; seleção explícita dos campos públicos |
| Página | `src/app/(tenant)/[domain]/page.tsx` | Coloca o termômetro na home |

## 4. Configurar uma barbearia

1. Copie `scripts/queue/comercial.json` e ajuste os horários e o limite.
2. Rode: `npm run shop:queue-settings -- --shop <slug> --file horario.json --operator "Seu nome"`.
3. Se for recusado, o comando lista os problemas (formato, sobreposição, intervalo que invade o dia seguinte, limite fora de 1–720) e nada é gravado.

## 5. Demonstração local

Serve para simular estados e o envelhecimento da informação sem esperar horas. O caminho normal agora é o painel (seção 6). Só para as barbearias fictícias (`scripts/dev-shops.ts`) e o banco local. Não há rota pública de depuração e o relógio não pode ser alterado por parâmetro.

```bash
npm run dev:fila -- --shop barbearia-c --wait 25                    # Fila normal agora
npm run dev:fila -- --shop barbearia-c --wait 90                    # Fila cheia (limite 60)
npm run dev:fila -- --shop barbearia-c --wait 0                     # Sem fila
npm run dev:fila -- --shop barbearia-c --paused                     # Pausa
npm run dev:fila -- --shop barbearia-c --wait 25 --minutes-ago 121  # Desatualizado
npm run dev:fila -- --shop barbearia-c --wait 25 --minutes-ago 119.5 # vence em ~30 s com a página aberta
npm run dev:fila -- --shop barbearia-c --clear                      # nunca informada
npm run dev:fila -- --shop barbearia-c --hours fechada              # Fechado sempre
npm run dev:fila -- --shop barbearia-c --hours comercial            # volta ao horário fictício da C
```

**Efeitos:**
- Grava só em `queue_status` e `queue_settings` da barbearia fictícia indicada, no banco local.
- `--hours` gera uma entrada de auditoria.

**Para restaurar:**
- C usa `--hours comercial`; A e B usam `--hours sempre-aberta`.
- `--clear` apaga a informação.

## 6. Painel da fila (T08)

### Fluxo

O formulário vai para a validação e a autorização, depois para a gravação e a auditoria, depois para a leitura pública e por fim para o termômetro.

| Etapa | Arquivo | O que garante |
|---|---|---|
| Formulário | `src/features/queue/components/queue-panel.tsx` | Só três ações: **salvar espera** (também retoma uma pausa), **Sem fila agora** (espera 0) e **pausar**. Normal/cheia, desatualizado e fechado são derivados pela regra da T07 e não podem ser escolhidos |
| Contrato | `src/features/queue/contracts.ts` (`parseQueueForm`) | Zod: ação, espera inteira e `revisao`. Qualquer outro campo (`shopId`, papel, usuário, horário) é descartado |
| Ação | `src/features/queue/actions.ts` (`reportQueueAction`) | Mesma origem (CSRF), barbearia pelo Host e sessão válida dessa barbearia (`requireActionSession`); o instante é o relógio do servidor |
| Gravação | `src/server/queue/report.ts` (`reportQueue`) | Numa só transação: trava a barbearia, relê papel e ativo (`queue.operate`), exige configuração, grava **só se a `revision` ainda for a que a pessoa viu** e acrescenta a auditoria `queue.updated` (`reason`: "espera 25 min" ou "pausa") |
| Dados | `src/server/db/tenant.ts` (`saveStatusIfRevision`), migration `0005` | Gravação condicionada e atômica; a `revision` sobe a cada gravação |
| Leitura privada | `GET /api/painel/fila` (`src/app/(tenant)/[domain]/api/painel/fila/route.ts`) | Dado salvo, `revision` e lembrete para o dono ou barbeiro da barbearia. Fica **fora** do portão `/painel` do proxy e lê a sessão sem registrar atividade, então a consulta automática não mantém a sessão viva |
| Leitura pública | `GET /api/fila` e a home | Sem mudança: o termômetro consulta a cada 60 s com a aba visível, e também ao voltar para a aba e ao reconectar. **Uma página pública aberta pode levar até cerca de 60 s** para mostrar a atualização; ao recarregar, aparece na hora |

### Espera calculada pela agenda (D-J18, ajuste de 20/12/2026)

- **Uma regra só para o site e o painel:** `src/server/queue/effective-report.ts`. Pausa salva no painel vence; senão vale a espera calculada pela fila unificada (a menor entre os profissionais que trabalham agora); sem cálculo, vale a espera digitada.
- **Corrigido em 20/12:** até então o painel mostrava como "No site agora" só o valor digitado. Com a agenda em uso, podia dizer "Fila normal, cerca de 25 min" enquanto o site dizia "Sem fila".
- Com o cálculo em uso:
  - o painel recolhe a espera digitada em "Informar a espera à mão" e deixa à vista só "Pausar atendimento";
  - o lembrete de 60 min não aparece, porque renovar o valor digitado não mudaria o site. Ele volta durante uma pausa.
- `GET /api/fila` ganhou o campo público `view.calculated` (só quando verdadeiro). Com ele, o termômetro diz "Calculado" e não "Informado pela barbearia".
- Em `/reservar`, o termômetro aparece numa linha só (`compact`).

### Regras do painel (D-T29 a D-T32)

- **Só uma gravação explícita, autorizada e persistida renova a informação.** Abrir o painel, digitar, a consulta automática, o lembrete ou dispensar um aviso não renovam nada (testado).
- **Retomar uma pausa exige informar a espera de agora:** o campo começa vazio. Com a informação **vencida**, o campo também começa vazio. Assim uma estimativa antiga nunca é republicada sem ser digitada de novo. Repetir o mesmo valor é permitido quando a pessoa realmente o confirmou.
- **Outra aba ou outra pessoa salvou antes:** nada é gravado, o painel mostra a situação atual e mantém o que foi digitado. Para salvar, a pessoa confirma de novo.
- **Clique repetido:** os botões ficam desativados enquanto salva, e o servidor também recusa uma segunda gravação com a mesma revisão.
- **Sem resposta do servidor:** o painel avisa que não sabe se salvou, consulta o estado salvo e **não reenvia nada sozinho**. Não existe fila de envios offline.
- **Sessão expirada:** nada é salvo, e o valor digitado fica guardado só naquela aba (`sessionStorage`, até 2 h). Ao entrar de novo, ele volta ao campo **sem ser salvo**.
- **Sem horário ou limite configurados:** o painel explica a pendência, e o servidor recusa a gravação.

### Lembrete aos 60 min (canal desta entrega)

- **Visual e persistente** dentro do painel autenticado aberto: "Confira a fila e atualize a informação".
- A elegibilidade é a da T07 (`isReminderDue`): de 60:00 a 120:00 desde a última informação, com a barbearia aberta.
- Some só depois de uma confirmação salva. Aos 120 min e 1 ms vira "A informação venceu", e o site mostra Desatualizado.
- O painel reavalia na hora exata do lembrete e do vencimento, ao voltar para a aba, ao reconectar e a cada 60 s.
- **Não há** aviso com o navegador fechado, nem WhatsApp, e-mail, push ou som. Fica como ponto a validar no piloto.

### Log

`src/lib/logger.ts` (Pino 10.4.0) gera JSON em stdout e oculta caminhos de segredos (senha, token, código, cookie, authorization). As falhas de leitura e gravação da fila registram só a área e o nome do erro. O nível vem de `LOG_LEVEL` (padrão `info`; `silent` nos testes).

## 7. Pendências

- Lembrete fora do navegador (canal oficial de WhatsApp é Fase 2): validar no piloto se o aviso visual basta.
- Validar com a barbearia piloto a ordem dos estados, o limite e se a informação ajuda na rotina real (observar com o barbeiro).
- Feriados e datas especiais.
- Decisão visual pendente (A01): se a base minimalista aceita temas escuros. O termômetro funciona nos temas atuais de A, B e C.
- Leitor de tela real: não testado.
