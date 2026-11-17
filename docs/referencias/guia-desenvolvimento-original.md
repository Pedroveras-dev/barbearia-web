# Guia de desenvolvimento — Barbearia Web

> Guia para a equipe que vai construir o produto. Só desenvolvimento: jurídico, comercial e administrativo ficam fora. Tudo aqui vem do que foi validado em `PRODUCT.md`, `docs/business-rules.md`, `docs/architecture.md`, `docs/roadmap.md`, `docs/design.md` e `AGENTS.md`. Em conflito, vale o documento de origem.
> Sem prazos até a Fase 0 terminar. Esforço em P, M e G (relativo).

## Ajustes sobre a proposta inicial

Estes pontos da proposta conflitam com decisões já validadas e foram corrigidos neste guia:

| Proposta | O que vale | Motivo |
|---|---|---|
| WhatsApp via Z-API, Evolution ou provedor oficial | **Só a API oficial, pelo 360dialog** | APIs não oficiais arriscam banir o número; `AGENTS.md` proíbe |
| Gateway Pix: Mercado Pago, Asaas ou EFI | **Mercado Pago primeiro (conexão OAuth), Asaas de reserva** | Decisão 33; EFI não foi avaliada |
| Back-end em Node separado | **Back-end dentro do mesmo app Next.js** (Server Actions e Route Handlers) mais um executor de tarefas no servidor | Arquitetura D1 a D16 |
| `tenant_id` | **`shop_id`**, com `tenantDb(shopId)` | Nome já usado em todos os documentos |
| Monitoramento Uptime Kuma e Sentry | **Monitoramento externo ao servidor** e **ferramenta de erros auto-hospedada (GlitchTip) ou sem dados pessoais** | Um monitor no mesmo servidor cai junto; telefone não pode ir para ferramenta externa |
| Contrato em OpenAPI e Figma | **Esquemas Zod compartilhados** e `docs/design.md` com `docs/design-reference.html` | Quase não há API REST; o design já está em tokens |
| 5 estados do termômetro | **6**: sem fila, fila normal, fila cheia, pausa, fechado e desatualizado | `docs/business-rules.md` e seção 8 do planejamento |

---

# PARTE 1 — Guia tecnológico

## 1. Stack oficial

| Camada | Tecnologia | Observação |
|---|---|---|
| Front-end | Next.js (App Router), React, TypeScript `strict`, Tailwind CSS | Tokens de `docs/design.md`; fonte Outfit via `next/font` |
| Back-end | Next.js no servidor: Server Components, Server Actions (mutações), Route Handlers (endpoints públicos) | Sem serviço separado |
| Banco | PostgreSQL com Drizzle ORM | Migrations SQL revisadas; restrição de exclusão para reserva dupla (D14) |
| Validação e qualidade | Zod, Pino, Vitest, ESLint | `npm run check` = lint + tipos + testes + build |
| Integrações | WhatsApp oficial via 360dialog; Pix via Mercado Pago (Asaas de reserva) | Cada uma atrás de uma porta própria, com um adaptador |
| Armazenamento | Cloudflare R2 | Bucket público (cortes, barbeiros) e privado (fotos de clientes, URL assinada) |
| Infraestrutura | Servidor VPS em São Paulo com Coolify; Traefik (subdomínios, certificado curinga); prova de conceito de Caddy sob demanda (domínio próprio) | Mínimo 4 vCPU, 8 GB, NVMe, IP fixo, snapshots (D32) |
| CI/CD | GitHub Actions | Build e testes na CI; o Coolify só implanta a imagem (D27) |
| Ambientes | Produção e **staging separado** com sandbox do Pix e número de teste do WhatsApp | |
| Operação | Backup contínuo (PITR) e diário criptografado fora do servidor; monitoramento externo; GlitchTip | Metas: perda de até 15 min, retorno em até 4 h |

**Demonstração:** Vercel com Neon serve só para preview do piloto. Em produção, o servidor próprio usa o driver de PostgreSQL comum, e a troca do driver acontece na entrada em produção (D20).

## 2. Manual de arquitetura e padronização

### 2.1 Estrutura de pastas

```
src/
├── proxy.ts                 host → rota da barbearia ou da plataforma
├── app/                     só roteia e compõe (páginas finas, sem regra de negócio)
│   ├── (tenant)/[domain]/   home, cortes, painel, reservar, reserva
│   ├── (platform)/          página da plataforma; operador (F5)
│   └── api/                 fila, webhooks, cron
├── features/<nome>/         components/, server/, schemas.ts, types.ts, index.ts
│   (shops, haircuts, queue, auth, barbers, booking, payments, notifications, reviews, analytics)
├── components/ui/           UI genérica, sem regra de negócio
├── server/                  db/ (client, tenant, schema), tenant/resolve, crypto, jobs
└── lib/                     env, logger, money, time, cn
tests/  scripts/  drizzle/  docs/
```

Regras: `app → features → server, lib, components/ui`. Features conversam só pelo `index.ts`. Componentes de UI nunca importam o banco. **Não crie pastas de fases futuras** nem deixe stubs.

### 2.2 Nomenclatura

| Item | Padrão |
|---|---|
| Código (variáveis, tipos, tabelas, colunas) | Inglês; colunas em `snake_case`; dinheiro em `*_cents` |
| Texto de interface e URLs públicas | pt-BR (`/cortes`, `/painel`, `/reservar`) |
| Arquivos de componente | `kebab-case.tsx`; um componente exportado por arquivo, em `PascalCase` |
| Imports | Ordem: externos, `@/`, relativos; alias `@/` aponta para `src/` |
| Tamanho | Máximo de 350 linhas por arquivo |
| Tipos | `strict`, sem `any`; usar `z.infer` e tipos do Drizzle |
| Commits | Conventional Commits (`feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`) |

### 2.3 Erros e respostas

- **Server Actions** retornam `{ ok: true, data }` ou `{ ok: false, error }`. Exceção só para falha inesperada.
- **Route Handlers** respondem sempre `{ error: { code, message } }` em caso de erro. Códigos:

| Status | Quando |
|---|---|
| 200 | Sucesso, ou webhook duplicado já processado |
| 400 | Entrada inválida (Zod) |
| 401 | Sem sessão, ou assinatura de webhook inválida |
| 403 | Papel sem permissão, ou plano sem o recurso |
| 404 | Barbearia ou recurso inexistente |
| 409 | Conflito (horário já ocupado) |
| 429 | Limite de uso excedido |
| 500 | Falha inesperada (registrada, sem dados pessoais) |

- Erros esperados do domínio viram resultado tipado, não exceção.
- Logs com Pino, sem segredos nem telefone completo (mascarado).

### 2.4 Protocolo de multitenancy

1. **Toda tabela de negócio tem `shop_id`.**
2. **Toda consulta passa por `tenantDb(shopId)`**; consulta sem `shop_id` não existe no código de features.
3. O host define a barbearia (`getShopByHost`); leitura nunca grava.
4. Cookie de sessão restrito ao host (sem `Domain` amplo); a sessão guarda `shopId` e toda mutação revalida sessão, papel e barbearia (D28).
5. Chave de cache sempre inclui `shopId`; respostas públicas com `Vary: Host` (D29).
6. Slugs reservados (`www`, `api`, `painel`, `admin`, `app`, `status` e semelhantes); Postgres só na rede interna (D30).
7. Webhooks não têm host de tenant: o `shopId` vai na rota e o segredo é por barbearia.
8. Na Fase 2, Row Level Security como defesa em profundidade.
9. **Todo código que toca isolamento exige teste com duas barbearias.**

### 2.5 Tempo e dinheiro

- Regras em **funções puras** (`policy`, `state-machine`, `availability`, `wait-estimate`, `display-state`) que recebem `now` como parâmetro; nunca `new Date()` solto.
- Datas em UTC, exibição em `America/Fortaleza`; dinheiro em centavos inteiros (`lib/money.ts`).
- A política vigente é gravada com cada reserva (`policy_snapshot`); nunca recalcular reserva antiga.
- Parâmetros (percentuais, prazos) vêm da configuração; **não invente valor no código**.

## 3. Checklist de execução por camada

**Front-end**
- [ ] Telas públicas: home (termômetro e vitrine), detalhe do corte, página da plataforma.
- [ ] Painel do barbeiro: fila, iniciar, finalizar, cheguei, ajustar espera, alertas.
- [ ] Reserva: escolha de serviço, barbeiro e horário; dados; checkout Pix; página da reserva (cancelar, remarcar, compensação).
- [ ] Dashboard do dono: estatísticas, índice de saúde, indicadores "estimados".
- [ ] Os **estados de tela** em toda tela de dados: carregando, vazio, sucesso, erro e desatualizado.
- [ ] Acessibilidade: teclado, foco, modal com foco preso, contraste AA, `aria-live` nos filtros, estados com texto e ícone.
- [ ] Mobile primeiro (360 px), alvos de toque de 44 px (56 px no painel do barbeiro).

**Back-end**
- [ ] Modelagem do banco e migrations revisadas, incluindo a restrição de exclusão de reservas.
- [ ] Autenticação por barbearia, papéis (dono e barbeiro), senha com hash forte, sessão `httpOnly`.
- [ ] Cálculo de horários livres e da espera da fila.
- [ ] Motor de faltas e sinal (funções puras com testes de borda).
- [ ] Tarefas agendadas com precisão de minutos, idempotentes, que reagendam se a reserva muda; executam só até 5 min depois do prazo (D33).
- [ ] `audit_log` **append-only** para ações sensíveis (perdão, reversão de check-in, reembolso, mudança de política, acesso do operador).
- [ ] Retenção e exclusão de dados (12 meses após a última atividade).

**Integrações**
- [ ] Adaptador do Pix: cobrança, expiração de 10 min, reembolso total e parcial.
- [ ] Adaptador do WhatsApp: mensagens de utilidade, botões com identificador da reserva, opt-out.
- [ ] Webhooks: verificar a assinatura, deduplicar por ID do evento, **confirmar no gateway**, guardar o evento bruto.
- [ ] Limites de uso (por barbearia e por telefone) e novas tentativas com fila de retry.
- [ ] Assistente restrito: só classifica a intenção em lista fechada; o resto vai para uma pessoa.
- [ ] Rotina diária de conciliação entre pagamentos e reservas.

**Infra e DevOps**
- [ ] Pipeline: testes e build na CI, imagem implantada pelo Coolify em staging e produção.
- [ ] Certificado curinga para subdomínios; prova de conceito de domínio próprio com endpoint de verificação.
- [ ] Backup contínuo e diário, restauração testada, roteiro escrito.
- [ ] Monitoramento externo, alertas de backup, reembolso falho, webhook com erro, certificado perto de vencer e tarefa atrasada.
- [ ] Executor de tarefas e `CRON_SECRET` nas rotas de cron.

## 4. Matriz de funcionalidades por fase

| Fase | Funcionalidades | Peças técnicas |
|---|---|---|
| **0** | Provas de conceito, acessos de teste | Servidor e Coolify, Traefik e Caddy, backup e restauração, conta de teste do 360dialog e sandbox do Pix |
| **1** | Base multi-tenant, tema, vitrine, termômetro, painel da fila, cortes e fotos, página da plataforma | Esquema do banco, `tenantDb`, `proxy`, auth, R2, `display-state`, rota `/api/fila`, tokens de design |
| **2** | Barbeiros, agenda, reserva sem pagamento, fila unificada, WhatsApp, walk-ins | `availability`, `wait-estimate`, restrição de exclusão, RLS, adaptador do WhatsApp, webhook do WhatsApp, executor de tarefas, `audit_log` |
| **3** | Pix, sinal, política T−55 a T+10, reembolso, remarcação, conciliação | `policy`, `state-machine`, adaptador do Pix, webhook do Pix, fila de retry, `crypto`, 2FA do dono |
| **4** | Planos, avaliações, índice de saúde, indicadores, cobrança recorrente | Feature flags no servidor, `analytics`, `reviews`, cobrança recorrente |
| **5** | Painel do operador, contratação guiada, domínio próprio, número dedicado, encerramento | `(platform)`, provisionamento, Caddy sob demanda, painel do Coolify em servidor separado |

---

# PARTE 2 — Plano de desenvolvimento com regras da aplicação

## 5. Como o trabalho flui

### 5.1 Pronto para começar (DoR)

Uma funcionalidade só entra em construção se tiver:
- [ ] **História de usuário:** "Como [ator], quero [ação] para [resultado]".
- [ ] **Critérios de aceite** em Dado/Quando/Então, com os casos de borda das regras (tempo e dinheiro).
- [ ] **Contrato de dados** acordado entre front e back: esquemas Zod e, quando houver endpoint, caminho, entrada, saída e status.
- [ ] **Layout aprovado** (`docs/design.md`), com os estados de tela previstos.
- [ ] **Fase correta:** a funcionalidade pertence à fase atual do `docs/roadmap.md`.

### 5.2 Pronto (DoD)

Uma funcionalidade só está pronta se:
- [ ] `npm run check` passa (lint, tipos, testes, build).
- [ ] Consultas passam por `tenantDb`, e o **teste com duas barbearias** passa quando a mudança toca dados.
- [ ] Regras de tempo e dinheiro são funções puras com **testes de borda**.
- [ ] Mutações validam sessão, papel e entrada no servidor.
- [ ] Ações sensíveis gravam no `audit_log`.
- [ ] Estados de tela e acessibilidade conferidos no navegador (teclado, foco, console).
- [ ] Implantada e testada em **staging**.
- [ ] **Revisão** feita (ciclos de review de `AGENTS.md`; 3 a 8 conforme o risco).
- [ ] Aceite de Produto nos critérios.
- [ ] Documento responsável atualizado (`PRODUCT.md`, `docs/business-rules.md`, `docs/roadmap.md`, `docs/architecture.md` ou `docs/design.md`).

### 5.3 Ordem de uma funcionalidade

1. Back-end: contrato e esquema de dados. 2. Front-end: telas. 3. Testes. 4. Revisão (isolamento, segurança, acessibilidade). 5. Staging. 6. Aceite.
Back-end e Front-end trabalham em paralelo assim que o contrato de dados é acordado.

## 6. Passo a passo por fase

### Fase 0 — Provas de conceito (P)

| # | Passo | Dono | Aceite |
|---|---|---|---|
| 0.1 | Servidor com Coolify no ar (staging e produção) | Infra | Dado o servidor, quando um deploy de teste roda, então o app abre por HTTPS |
| 0.2 | Subdomínio padrão com certificado curinga | Infra | Dado um subdomínio novo, quando acessado, então responde com certificado válido sem ajuste manual |
| 0.3 | Domínio próprio com Caddy sob demanda e endpoint de verificação | Infra e Back | Dado um domínio não cadastrado, quando apontado ao servidor, então **não** recebe certificado |
| 0.4 | Backup contínuo e diário, com restauração | Infra | Dado um banco de teste, quando restauro o backup, então os dados voltam e a perda é de até 15 min |
| 0.5 | Acessos de teste: número do 360dialog e sandbox do Pix | Integrações | Mensagem e cobrança de teste chegam ao ambiente de staging |
| 0.6 | Projeto criado a partir do bootstrap; `npm run check` verde | Todos | O comando termina sem erro |

### Fase 1 — MVP vendável (G)

| # | Passo | Dono | Regra da aplicação | Aceite |
|---|---|---|---|---|
| 1.1 | Base multi-tenant: esquema, `tenantDb`, resolução por host, tema por variáveis, `scripts/create-shop.ts` | Back | `shop_id` em tudo; leitura nunca grava | Dado o tenant A, quando consulta, então nunca vê dados do B |
| 1.2 | Tokens de design e componentes base | Front | Seção 6 de `docs/design.md`; contraste AA | Dado um acento com baixo contraste, quando aplicado, então o sistema o ajusta |
| 1.3 | Autenticação, papéis e painel da fila | Back e Front | Só usuário da própria barbearia altera a fila | Dado um barbeiro de outra barbearia, quando tenta alterar a fila, então recebe 403 |
| 1.4 | Termômetro: estados, validade, horário de funcionamento, lembrete | Back e Front | Status velho nunca aparece como atual (120 min); "Fechado" por horário | Dado 120 min e 1 s sem atualização, quando abre a home, então mostra "Desatualizado" sem minutos |
| 1.5 | Vitrine: lista, filtros na URL, modal com antes/depois, gestão de cortes e fotos (R2) | Front e Back | Foto de cliente só com autorização registrada; imagem reprocessada no envio | Dado um filtro na URL, quando compartilho o link, então a lista é a mesma |
| 1.6 | Página da plataforma e deploy | Front e Infra | Build na CI, imagem implantada | Dado um commit em `main`, quando a CI passa, então o staging atualiza |

### Fase 2 — Agenda e WhatsApp (G)

| # | Passo | Dono | Regra da aplicação | Aceite |
|---|---|---|---|---|
| 2.1 | Barbeiros, serviços, preços, disponibilidade e folgas | Back e Front | Preço e duração por barbeiro; margem por serviço | Dado uma folga, quando consulto horários, então esse dia não aparece |
| 2.2 | Cálculo de horários livres | Back | Só horários com antecedência de pelo menos 60 min | Dado um horário em menos de 60 min, quando consulto, então não é oferecido |
| 2.3 | Reserva sem pagamento, restrição de exclusão, proteção contra abuso | Back | Um horário, uma reserva ativa; até 2 reservas ativas por telefone | Dado duas requisições no mesmo horário, quando enviadas juntas, então uma recebe 409 |
| 2.4 | Fila unificada e espera calculada | Back e Front | Seção 8 do `docs/planejamento-funcionalidades.md` | Dado 10 min restantes e itens de 30 e 20 min à frente, então a espera é 60 min |
| 2.5 | Clientes sem reserva: "contar atendimento" e "identificar cliente" | Front e Back | Walk-in entra na fila de quem o registra; cobertura de dados visível | Dado um registro anônimo, quando salvo, então não guarda nome nem telefone |
| 2.6 | WhatsApp: adaptador, confirmação, aviso de T−55 com botões "vou", "não vou", "cheguei" | Integrações | Só modelos de utilidade; cita a barbearia; respeita "parar" | Dado o clique em "cheguei", quando o webhook chega, então a reserva vira `arrived` |
| 2.7 | Assistente restrito | Integrações | Só classifica a intenção em lista fechada | Dado um pedido fora do escopo, quando recebido, então encaminha a uma pessoa |
| 2.8 | Dados pessoais: consentimento, retenção de 12 meses, exclusão, telefone mascarado, RLS | Back | Só nome, telefone e consentimento | Dado um pedido de exclusão, quando confirmado pelo WhatsApp, então os dados individuais somem |
| 2.9 | Revisão de segurança da fase | Qualidade | Isolamento, validação, segredos | Relatório sem pendência crítica |

### Fase 3 — Pix e política de falta (G)

| # | Passo | Dono | Regra da aplicação | Aceite |
|---|---|---|---|---|
| 3.1 | Conexão do Pix por barbearia (OAuth) e credenciais protegidas | Integrações e Back | A plataforma nunca retém valores | Dado uma credencial, quando salva, então fica criptografada e nunca vai ao cliente |
| 3.2 | Cobrança Pix, expiração em 10 min, confirmação por webhook | Integrações e Back | Sinal de 20% a 30% do preço do barbeiro, exato no checkout; horário só oferecido se `agora + 10 + 60 ≤ T` | Dado um Pix não pago em 10 min, então a reserva expira e o horário volta |
| 3.3 | Webhook: assinatura, deduplicação, consulta ao gateway, conciliação diária | Integrações | Nunca confiar no corpo recebido | Dado o mesmo evento duas vezes, então processa uma só |
| 3.4 | Pagamento tardio | Back | Confirma se o horário está livre; senão reembolsa | Dado um Pix após a expiração com horário ocupado, então reembolso integral e aviso |
| 3.5 | Linha do tempo T−55, T−50, T, T+5, T+10 (tarefas minutadas) | Back e Infra | Cancelamento automático só sem check-in; executa até 5 min após o prazo | Dado T+10 sem check-in, quando a tarefa roda no prazo, então cancela e retém o sinal |
| 3.6 | Retenção, reembolso, remarcação e sinal reforçado | Back | `noShowRetentionPercent` (100%), crédito total até T−50, 50% depois, sinal de 30% após no-show | Dado cancelamento em T−49, então retém `lateCancelRetentionPercent` do sinal |
| 3.7 | Atraso do barbeiro (15 min) | Back e Front | Medido a partir do maior entre T e `arrived_at`; o cliente escolhe | Dado atraso de 16 min, então o cliente recebe reembolso ou reagendamento com desconto |
| 3.8 | Falha da plataforma não pune o cliente | Back | Tarefa atrasada ou aviso não entregue: a retenção vira decisão do barbeiro | Dado aviso de T−55 com falha de entrega, quando chega T+10, então não retém sozinho |
| 3.9 | Alertas e ações do barbeiro | Front e Back | O barbeiro só é mais brando; tudo no `audit_log` | Dado um perdão, então fica registrado quem e quando |
| 3.10 | Reembolso com 3 novas tentativas, alerta se falhar; pacote de evidência; 2FA do dono | Back e Integrações | `refund_status` nunca silencioso | Dado conta sem saldo, então o status vira `failed` e o dono é avisado |
| 3.11 | Backup restaurado em produção antes de entrar dinheiro; revisão de segurança | Infra e Qualidade | Teste de borda de tempo e valor | Dado o teste, então os dados voltam e os casos de borda passam |

### Fase 4 — Planos e dados (M)

| # | Passo | Dono | Regra da aplicação | Aceite |
|---|---|---|---|---|
| 4.1 | Feature flags por plano, **aplicadas no servidor** | Back | Recursos do Premium bloqueados no Base com 403 | Dado o plano Base, quando chama o recurso do Premium, então recebe 403 |
| 4.2 | Avaliações verificadas e moderação | Back e Front | Só quem concluiu avalia, uma vez, em 14 dias; média após 5 avaliações; a barbearia denuncia, não apaga | Dado atendimento não concluído, então não permite avaliar |
| 4.3 | Estatísticas e índice de saúde | Back e Front | Quatro pilares; janela de 30 dias; mínimo de 30 atendimentos; abaixo de 50% de cobertura mostra "dados insuficientes" | Dado cobertura de 40%, então mostra "dados insuficientes" |
| 4.4 | Indicadores financeiros | Back e Front | Sempre rotulados como "estimados" | Dado o painel, então todo valor traz o rótulo |
| 4.5 | Cobrança recorrente e franquia de 100 reservas | Integrações e Back | Excedente a custo mais 20%; carência de 10 dias | Dado a reserva 101 do mês, então entra como excedente |

### Fase 5 — Operação (M)

| # | Passo | Dono | Aceite |
|---|---|---|---|
| 5.1 | Contratação guiada e criação automática da barbearia | Back e Front | Dado um cadastro novo, então a barbearia abre sem intervenção da equipe |
| 5.2 | Provisionamento do domínio próprio (Caddy sob demanda) | Infra e Back | Dado um domínio cadastrado e validado, então recebe certificado; os demais, não |
| 5.3 | Painel do operador: barbearias, custos, integrações | Front e Back | Mostra o custo por barbearia |
| 5.4 | Número dedicado (adicional) | Integrações | Número cadastrado e funcionando por barbearia |
| 5.5 | Encerramento: exportar, desconectar, apagar após 30 dias | Back e Infra | Dado o encerramento, então os dados saem e o domínio é removido |
| 5.6 | Painel do Coolify em servidor separado; teste de restauração recorrente | Infra | Restauração mensal documentada |

## 7. Regras da aplicação (resumo para quem codifica)

Tudo em `docs/business-rules.md`; valores vêm da configuração por barbearia.

| Regra | Valor |
|---|---|
| Sinal | 20% a 30% do preço do barbeiro, abatido do preço; padrão 20%; exato no checkout |
| Antecedência | Só horários com `agora + 10 min de retenção + 60 min ≤ T` |
| T−55 | Aviso: confirmar ou cancelar; silêncio mantém a reserva como "Não confirmado" |
| T−50 | Fim do reembolso integral |
| T+5 | Alerta ao barbeiro (painel e notificação) |
| T+10 | Sem check-in: cancelamento automático; retém `noShowRetentionPercent` (100%) e estorna o restante |
| Cancelar depois de T−50 | Retém `lateCancelRetentionPercent` (100%) |
| Remarcar | Crédito total até T−50; depois retém 50%; entre T−50 e T apenas |
| Após no-show | Próxima reserva com sinal reforçado de 30%, abatido |
| Atraso do barbeiro | Acima de 15 min: reembolso integral ou reagendamento com 10% de desconto |
| Perdão e encaixe | O barbeiro só é mais brando, nunca mais duro; tudo registrado |
| Falha nossa | Nunca pune o cliente |
| Check-in por WhatsApp | Vale a partir de T−15; o barbeiro pode reverter com motivo |
| Fila | Estado válido por 120 min; "Fechado" por horário; lembrete aos 60 min; espera = restante do atual + itens à frente |
| "Multa" | Só a retenção do sinal; nunca aparece na interface |

## 8. Qualidade e ambientes

- **Testes de borda obrigatórios:** T−55, T−50, T, T+5, T+10, 120 min e 1 s de validade, 15 min de atraso do barbeiro, valores do sinal arredondados para cima, pagamento tardio, relógio adiantado.
- **Isolamento:** teste que tenta ler e escrever entre duas barbearias (deve falhar), incluindo cache e cookie.
- **Concorrência:** dois pedidos para o mesmo horário.
- **Ambientes:** local, staging (sandbox do Pix e número de teste) e produção. Nada de dinheiro real fora de produção.
- **Comandos:** `npm install`, `npm run dev`, `npm run lint`, `npm run typecheck`, `npm run test`, `npm run build`, `npm run check`, `npm run db:generate`, `npm run db:migrate` (só em destino autorizado; nunca no build nem por requisição).
- **Autorização explícita** para deploy, custos, mensagens a terceiros e acesso ao servidor.

## 9. Rotina da equipe

- **Daily (15 min):** o que fiz, o que farei, impedimentos.
- **Planejamento de cada fase:** conversa curta, divisão dos passos (seção 6), meta e critérios. Sem datas até a Fase 0 acabar.
- **Refinamento no meio da fase:** acordar contratos de dados dos próximos passos.
- **Revisão e retrospectiva no fim da fase:** demonstração em staging, conferência dos critérios, melhoria do processo.
- Cada fase só fecha com `npm run check` verde, critérios de aceite cumpridos e documentos atualizados; nas fases 2 e 3, com revisão de segurança.

## 10. Ponto de partida do código

O pacote `navalha_barber-final.zip` já traz, **sem build testado**:
- leitura validada das variáveis de ambiente e conexão ao banco sob demanda;
- `tenantDb` para cortes e fila, `getShopByHost` sem escrita em leitura;
- regra de validade da fila como função pura, com testes de borda de 120 min;
- página inicial com termômetro e lista de cortes, `scripts/seed.sql`, tokens de design no Tailwind.

Próximo passo: `npm install` e `npm run check`; se passar, seguir o passo 1.1 (isolamento com duas barbearias) e a Fase 0.
