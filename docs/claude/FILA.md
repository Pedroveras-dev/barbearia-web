# Termômetro da fila — Barbearia Web (T07)

Documento **criado pela equipe/Claude** em 21/11/2026. Não é documento de origem. Estado: **implementado localmente**. Não foi validado em staging, nem aceito pela equipe ou pela barbearia piloto. Evidências em [`STATUS.md`](STATUS.md).

A T07 cobre a parte **pública** do bloco 1.4 do guia: estados, validade e exibição. O painel para o barbeiro atualizar a fila e o lembrete operacional ficam na **T08**, então o bloco 1.4 ainda não está concluído.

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

**O que a T08 precisa gravar:**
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

## 5. Demonstração local (antes da T08)

Só para as barbearias fictícias (`scripts/dev-shops.ts`) e o banco local. Não há rota pública de depuração e o relógio não pode ser alterado por parâmetro.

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

## 6. Pendências

- **T08:** painel para atualizar a espera e a pausa; lembrete aos 60 min; permissões (dono e barbeiro operam a fila; matriz em `DECISOES.md` §3).
- Validar com a barbearia piloto a ordem dos estados, o limite e se a informação ajuda na rotina real (observar com o barbeiro).
- Feriados e datas especiais.
- Decisão visual pendente (A01): se a base minimalista aceita temas escuros. O termômetro funciona nos temas atuais de A, B e C.
- Log estruturado (Pino, guia): por enquanto, falha de leitura gera só uma linha mínima no console do servidor (P-T04).
- Leitor de tela real: não testado.
