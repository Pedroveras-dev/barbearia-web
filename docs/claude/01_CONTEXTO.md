# Contexto — Barbearia Web

## Objetivo e estágio real

Jp e sua equipe querem desenvolver um produto para começar a vender sites no nicho de barbearias. O guia descreve uma plataforma SaaS multi-tenant: um código compartilhado atende várias barbearias, cada uma com marca, conteúdo, usuários e dados separados.

O diferencial inicial é combinar presença digital, vitrine de cortes e informação confiável sobre a fila. As fases seguintes incluem agenda, mensagens, sinal via Pix, regras de falta e operação da plataforma.

Prazo pedido: **30/11/2026**. Plano elaborado em 17/11/2026. Proposta para essa data: Fase 1 vendável, condicionada ao diagnóstico e aos requisitos de operação. O produto completo continua nas fases 0 a 5; não há evidência suficiente para prometer a conclusão de todas elas nessa janela.

Fonte recebida: `docs/referencias/guia-desenvolvimento-original.md`. O código, bootstrap e documentos de origem não foram disponibilizados ao autor deste pacote. O guia afirma que `navalha_barber-final.zip` contém uma base, mas também informa que seu build não foi testado. Nenhuma funcionalidade desse ZIP pode ser considerada concluída sem inspeção.

## Pessoas e atores

| Ator | Necessidade |
|---|---|
| Visitante/cliente | Ver cortes, informações e situação da fila; futuramente reservar, pagar e gerenciar reserva |
| Barbeiro | Operar a própria fila e atendimentos; futuramente gerir disponibilidade e exceções permitidas |
| Dono | Administrar sua barbearia, conteúdo e acessos; futuramente políticas, dados e integrações |
| Operador da plataforma | Administrar o conjunto de barbearias e suporte, com acesso auditado na Fase 5 |
| Equipe de desenvolvimento | Manter uma base reutilizável, com diferenças por configuração, sem fork por cliente |

**Atualização (Jp, 18/11/2026):** Jp é, por enquanto, o **único desenvolvedor disponível**. Os demais integrantes estão em outro país, sem data de retorno registrada. A carga horária de Jp não foi informada e não deve ser presumida.

**A confirmar (20/12/2026):** de 12 a 17/12, os PRs 16 a 26 foram abertos pela conta `wallace-mht`. Falta Jp dizer quem está desenvolvendo e se a decisão acima ainda vale.

Os responsáveis do cronograma continuam sendo papéis, não pessoas. Enquanto Jp estiver sozinho, ele acumula todos os papéis, sem capacidade paralela.

## Decisões confirmadas no guia

| Área | Diretriz |
|---|---|
| Aplicação | Next.js App Router, React, TypeScript strict, Tailwind, Outfit |
| Backend | Server Components, Server Actions e Route Handlers no mesmo app; executor de tarefas quando necessário |
| Dados | PostgreSQL, Drizzle, migrations SQL revisadas; Zod compartilhado |
| Qualidade | Pino, Vitest, ESLint; `check` com lint, tipos, testes e build |
| Tenancy | `shop_id`, `tenantDb(shopId)`, tenant por host, sessão restrita ao host, cache segregado |
| WhatsApp | API oficial pelo 360dialog; sem Z-API/Evolution |
| Pix | Mercado Pago OAuth primeiro; Asaas como alternativa; recebimento pela conta da barbearia |
| Fotos | Cloudflare R2: conteúdo público separado de fotos privadas de clientes; autorização registrada |
| Produção | VPS em São Paulo, mínimo indicado de 4 vCPU/8 GB/NVMe/IP fixo; Coolify e Traefik |
| Domínios próprios | PoC com Caddy sob demanda na Fase 0; produto correspondente na Fase 5 |
| CI/CD | GitHub Actions constrói/testa; Coolify implanta imagem; staging separado |
| Recuperação | PITR e backup diário criptografado fora do servidor; RPO até 15 min e RTO até 4 h |
| Observabilidade | Monitor externo à VPS; GlitchTip auto-hospedado ou solução sem dados pessoais |
| Preview | Vercel + Neon somente para preview do piloto; validar compatibilidade do driver antes de produção |

As versões exatas não estão no guia: observar o repositório e fixar um conjunto compatível. A convenção `proxy.ts`, o ambiente de execução e bibliotecas de autenticação precisam corresponder à versão efetivamente usada.

## Escopo integral por fase

| Fase | Conteúdo do guia | Situação neste pacote |
|---|---|---|
| 0 | Servidor, HTTPS, wildcard, PoC Caddy, backup/restauração, contas de teste, bootstrap/check | Diagnóstico e provas de conceito; nada comprovado |
| 1 | Tenancy, tema, vitrine/filtros/fotos, seis estados da fila, painel protegido e página da plataforma | Proposta de entrega para 30/11 |
| 2 | Barbeiros/serviços/preços/disponibilidade, reservas sem pagamento, concorrência, fila unificada, walk-ins, WhatsApp/assistente, dados pessoais, RLS | Roadmap preservado, sem compromisso de data |
| 3 | OAuth/Pix/sinal, webhooks, política de faltas, remarcação/reembolso, tarefas, conciliação, 2FA | Roadmap preservado, sem compromisso de data |
| 4 | Planos/feature flags, avaliações, estatísticas/índice de saúde, finanças estimadas e recorrência | Roadmap preservado, sem compromisso de data |
| 5 | Contratação guiada, domínio próprio, operador/custos, número dedicado, encerramento e operação avançada | Roadmap preservado, sem compromisso de data |

**Atualização (20/12/2026):** partes das Fases 2 e 3 já estão na `main` (agenda, reservas, fila unificada, RLS parcial, Pix só em sandbox, remarcação e 2FA). Isso não conclui essas fases nem a Fase 1. Situação e pendências em `STATUS.md` e `DECISOES.md` §2.1 e §10.

Não colocar botões de recursos futuros aparentando funcionar. Contato manual pode ser proposto para a Fase 1; abrir uma conversa não confirma uma reserva nem equivale à automação oficial de WhatsApp.

## Regras de negócio que não podem se perder

| Tema | Resumo fiel ao guia | Cuidado de implementação |
|---|---|---|
| Termômetro | Sem fila, normal, cheia, pausa, fechado e desatualizado | Prioridades e limiares precisam do documento de origem |
| Validade | 120 min; aos 120 min e 1 s, desatualizado e sem minutos; lembrete aos 60 min | Separar prazo do dado, polling da interface e horário de funcionamento |
| Espera | Restante do atendimento atual + duração dos itens à frente | Agenda e fila unificada são da Fase 2 |
| Disponibilidade | Fase 2 menciona mínimo de 60 min; Pix exige `now + 10 min + 60 min ≤ T` | Confirmar distinção entre reserva sem pagamento e reserva com sinal |
| Limite | Até 2 reservas ativas por telefone | Definir por barbearia, estados contados e concorrência antes de implementar |
| Sinal | 20% a 30%; padrão 20%; preço do barbeiro; arredondamento para cima; abatimento no preço final | Valor exato no checkout e snapshot da política |
| Pix | O guia exige expiração em 10 min; webhook verificado; pagamento tardio confirma se o horário ainda está livre, senão reembolsa | Há divergência com mínimo de 30 min nas APIs Pix consultadas do Mercado Pago: resolver A20 e separar retenção local do horário de vencimento real da cobrança |
| T−55 | Aviso para confirmar ou cancelar; silêncio mantém “Não confirmado” | Registrar resultado de entrega; envio aceito não equivale a entrega |
| T−50 | Limite do reembolso integral | Definir inclusividade exata da fronteira |
| T+5 / T+10 | Alerta ao barbeiro; sem check-in, cancelamento e retenção configurada | Só aplicar automaticamente com condições válidas e tarefa no prazo |
| Cancelamento tardio | `lateCancelRetentionPercent` de 100% do sinal no resumo | Não confundir com remarcação tardia |
| No-show | `noShowRetentionPercent` de 100% do sinal no resumo; próxima reserva com sinal de 30% | Definir validade/consumo dessa condição e tratamento do perdão |
| Remarcação | Crédito integral até T−50; depois retém 50%, apenas entre T−50 e T | Falta definir transação, novo preço, crédito e limites de remarcações |
| Atraso do barbeiro | Mais de 15 min desde `max(T, arrived_at)` dá escolha: reembolso integral ou reagendamento com 10% de desconto | Não executar as duas compensações; definir base do desconto |
| Check-in | WhatsApp a partir de T−15; barbeiro pode reverter com motivo | Botão não ignora horário, autorização ou estado da reserva |
| Perdão | Barbeiro pode ser mais brando, nunca mais duro | Registrar ator, motivo, antes/depois em auditoria |
| Falha da plataforma | Nunca pune cliente; retenção deixa de ser automática se tarefa atrasar ou aviso falhar | Reembolso/recuperação não podem ser descartados pela janela de 5 min |
| Privacidade | Nome, telefone e consentimento; telefone mascarado; retenção de 12 meses após última atividade | Conciliar com eventos brutos, fotos, backups e encerramento |
| Avaliações | Atendimento concluído; uma avaliação em 14 dias; média após 5; barbearia denuncia, não apaga | Fase 4 |
| Saúde | Quatro pilares, janela de 30 dias, mínimo de 30 atendimentos; cobertura menor que 50% = dados insuficientes | Fórmula e pilares dependem da fonte |
| Financeiro | Indicadores sempre “estimados” | Não apresentar como contabilidade ou receita conciliada |
| Recorrência | Franquia de 100 reservas; excedente a custo +20%; carência de 10 dias | Definir unidade de custo, contagem e comportamento dos planos |
| Encerramento | Exportar, desconectar e apagar após 30 dias | Fase 5; esclarecer interação com outras retenções |

## Experiência e manutenção

Mobile primeiro em 360 px; toque de 44 px, 56 px no painel; teclado, foco, contraste AA, modal acessível, estados com texto/ícone e estados de carregamento, vazio, sucesso, erro e desatualização. Filtros da vitrine devem ser compartilháveis pela URL.

Regras em funções puras; UTC no banco e America/Fortaleza na apresentação; dinheiro em centavos; páginas sem regra de negócio; nomes de código em inglês e interface em pt-BR. Toda consulta de negócio preserva o tenant e toda mutação valida entrada, sessão e papel no servidor.

## Entrega confiável

DoR: história, aceite em Dado/Quando/Então, contrato Zod, layout e fase correta. DoD: checks reais, testes de isolamento/bordas, auditoria quando aplicável, revisão, experiência no navegador, staging e aceite de Produto. O guia remete a 3 a 8 ciclos de review definidos no `AGENTS.md`; o arquivo não foi recebido e o protocolo não deve ser inventado.

Reunião diária curta, definição dos contratos antes de front/back trabalharem em paralelo, revisão por pares e demonstração por fase. O registro persistente de trabalho é `STATUS.md`, e a programação está em `02_PROGRAMADO.md`.
