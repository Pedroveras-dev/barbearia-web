# Avaliação do guia — Barbearia Web

Análise em 17/11/2026, baseada na leitura integral do arquivo recebido. Os documentos de origem e o bootstrap citados não foram recebidos. Quando digo “falta”, refiro-me ao material disponível: a decisão pode já existir em outro documento do projeto.

## Nota: 8,5/10

É um guia forte para orientar desenvolvimento em equipe: define uma arquitetura coerente, regras importantes, fases, responsabilidades técnicas e critérios de aceite. A preocupação com isolamento entre barbearias, tempo, concorrência, reembolso e recuperação está acima do que normalmente aparece em um roteiro inicial.

A nota é um julgamento qualitativo da utilidade do documento, não uma medição do código nem uma aprovação para produção. O que impede uma nota maior é a dependência de fontes não anexadas, várias decisões operacionais ainda pouco especificadas no resumo e a ausência de evidência de execução da base. O prazo pedido agora também exige um recorte que o guia original ainda não faz.

| Dimensão | O que está bem resolvido | O que precisa de fechamento |
|---|---|---|
| Arquitetura | Monólito modular Next.js, contratos Zod e separação entre UI/regras/dados | Versões, contratos concretos, modelo e fronteiras de confiança |
| Isolamento | `shop_id`, wrapper de acesso, cookie por host e teste com duas barbearias | Relacionamentos, arquivos, rotas internas, caches e role de banco |
| Produto | Seis fases e uma Fase 1 vendável claramente identificada | Pacote vendável do dia 30, precedências da fila e detalhes de políticas |
| Qualidade | DoR/DoD, bordas, concorrência, staging, acessibilidade | Critérios executáveis e evidências do bootstrap; protocolo de review original |
| Operação | PITR, backup externo, monitor externo, objetivos de recuperação | Procedimentos testados, responsável por incidente, rollback e escopo dos backups |
| Equipe | Papéis, contratos e revisão antes de aceite | Pessoas, disponibilidade, dependências, estimativa após PoC e limite de trabalho em andamento |

## 1. O principal ajuste de expectativa

O guia descreve uma **plataforma SaaS para barbearias**, não apenas a fabricação de páginas institucionais. Além de criar sites, a equipe assumirá autenticação, dados compartilhados entre clientes, armazenamento, disponibilidade, suporte e, nas fases posteriores, pagamentos e mensageria.

Isso pode gerar um produto reutilizável e mais valioso. Também aumenta bastante o trabalho e a responsabilidade de operação. Para começar a vender, o próprio guia oferece uma boa fronteira: a Fase 1.

Minha recomendação para 30/11 é entregar essa versão com onboarding técnico manual e piloto comprovado. Não há base para prometer todas as fases em 14 dias corridos sem conhecer o código e a capacidade da equipe. Isso é uma recomendação de escopo, não uma decisão já aprovada por Jp.

## 2. Pendências priorizadas

**P0:** resolver antes do piloto da Fase 1. **P1:** resolver antes da fase indicada. **P2:** melhoria posterior, sem antecipar implementação. Os IDs abaixo podem ser usados no STATUS e nas discussões da equipe.

| ID | Prioridade | Lacuna ou risco no material recebido | Resultado que fecha a pendência |
|---|---|---|---|
| A01 | P0 | Guia depende de `PRODUCT.md`, regras, arquitetura, roadmap, design, planejamento e `AGENTS.md` não recebidos | Índice das fontes, revisão vigente e registro explícito do que continua sem fonte |
| A02 | P0 | Bootstrap citado como não testado; versões e estado do repositório desconhecidos | Instalação reproduzível, lockfile, scripts reais e relatório de checks sem esconder falhas |
| A03 | P0 | Prazo de 30/11 sem capacidade confirmada e sem recorte do roadmap | Pessoas, disponibilidade, dependências e aceite explícito da release alvo |
| A04 | P0 | Autenticação e dois papéis são citados, mas falta matriz detalhada | Definir quem edita conteúdo/horários/fila, cria usuários e revoga acesso; recuperação de senha e proteção contra abuso |
| A05 | P0 | Seis estados da fila sem tabela completa de prioridade/limiares | Tabela de decisão e testes de fechado, pausa, velho, normal, cheia, vazio, troca de dia e relógio futuro |
| A06 | P0 | Fotos de cortes são públicas, fotos de clientes privadas; a transição não é definida | Separar original privado de material autorizado para publicação, escopo da autorização, remoção e invalidação de cache |
| A07 | P0 | Host/cache mencionados, mas não há contrato completo de isolamento | Mapa de confiança do proxy, host normalizado, domínio válido, rota interna protegida, cache/invalidação e testes A/B |
| A08 | P0 | Backup/RPO/RTO são objetivos, não evidência operacional | Restore isolado com medidas, cobertura de banco/arquivos/configuração/chaves e roteiro de recuperação |
| A09 | P0 | Forma de vender a Fase 1 não tem pacote técnico de entrega | Onboarding manual reproduzível, conteúdo/identidade/contato, manual do painel e limites do piloto |
| A10 | P1/F2 | Agenda/fila unificada não têm modelo e estados completos no resumo | Estados/transições, intervalos e buffers, prioridades, folgas e concorrência demonstrados no PostgreSQL |
| A11 | P1/F2 | WhatsApp não detalha roteamento quando número é compartilhado nem autorização de botões | Conta/número associado ao tenant, vínculo cliente/reserva, mensagens duplicadas e botões expirados testados |
| A12 | P1/F2–F3 | Executor tem janela de 5 min sem distinguir classe de tarefa | Persistência, locks/leases, idempotência, reprocessamento, versão da reserva, alertas e política de atraso por tarefa |
| A13 | P1/F3 | Fluxo Pix/OAuth depende de detalhes reais dos provedores | PoC de conexão/renovação/revogação, cobrança, assinatura, associação da conta e reembolso total/parcial |
| A14 | P1/F3 | Políticas financeiras têm fronteiras e exceções incompletas | Máquina de estados e tabela de exemplos em centavos para cancelamento, remarcação, no-show e compensação |
| A15 | P1/por fase | Retenção, exclusão, eventos brutos e auditoria não estão conciliados | Matriz por classe de dado, finalidade, prazo, acesso, exclusão/anonimização e tratamento após restore |
| A16 | P1/F2 | Ativar RLS não prova que o app está sujeito às políticas | Role e contexto transacional corretos, `USING`/`WITH CHECK` e testes reais de leitura/escrita entre tenants |
| A17 | P1/F4 | Pilares/fórmula do índice, planos e custo do excedente não aparecem completos | Fórmulas, entitlements, unidade de contagem, downgrade/carência e métricas testáveis |
| A18 | P1/F5 | Caddy + Traefik e remoção de domínio exigem contrato operacional | PoC de propriedade do domínio, roteamento/TLS, autorização de certificado, remoção e observação de falhas |
| A19 | P2 | Capacidade/performance e custos por tenant sem orçamento operacional medido | Medir carga típica, tamanho de imagens, banco, jobs e consumo dos provedores; só então dimensionar |
| A20 | P1/F3 | Guia exige Pix em 10 min; APIs Pix consultadas do Mercado Pago documentam vencimento mínimo de 30 min | PoC do produto/API escolhido; separar retenção local do horário da validade do pagamento e aprovar tratamento de pagamento tardio |

As pendências de fases futuras devem ser refinadas antes dessas fases, não implementadas dentro da primeira sprint. Para a primeira versão, A01 a A09 concentram a atenção.

## 3. Pontos que parecem conflito e precisam de decisão precisa

### Dez minutos de reserva não garantem Pix vencido em dez minutos

Esta é uma divergência concreta com a integração proposta. As documentações consultadas de Pix via Payments API e Orders API do Mercado Pago indicam vencimento entre **30 minutos e 30 dias**. O guia pede dez minutos.

Uma saída a avaliar é reservar o horário localmente por dez minutos, enquanto o pagamento segue o vencimento permitido pelo provedor, com tratamento explícito de pagamento tardio. Outra é verificar se a API escolhida permite cancelar de fato a cobrança pendente no fim da retenção. Ambas exigem PoC e decisão de produto; esconder o QR na tela não invalida o código já copiado pelo cliente. Não trocar de gateway nem alongar a retenção automaticamente.

Também é necessário confrontar a política de “só nome, telefone e consentimento” com os campos obrigatórios do checkout. A documentação consultada da Orders API lista e-mail do pagador como obrigatório. Isso não autoriza inventar e-mails: exige confirmar a API e ajustar o contrato de dados, quando necessário.

### Antecedência de 60 ou 70 minutos

A seção 6/Fase 2 fala em pelo menos 60 minutos; a Fase 3 e o resumo geral usam dez minutos de retenção mais 60 minutos. Uma interpretação plausível é 60 sem pagamento e 70 com Pix, mas isso **não está explicitamente reconciliado** no resumo. Confirmar no documento de regras e testar o limite exato em cada modalidade. Não aplicar 70 a tudo ou 60 ao Pix sem decisão.

### Cancelamento e remarcação tardios

Retenção de 100% para cancelamento tardio e 50% para remarcação tardia podem coexistir porque são ações diferentes. O problema é não ter toda a transição especificada: em T−50 exato vale qual regra? Quantas remarcações? Qual preço se o serviço/barbeiro mudar? O crédito permanece vinculado à barbearia? Como impedir uma remarcação usada para contornar cancelamento? Não tratar os dois percentuais como um simples erro de digitação.

### Check-in por botão

O aceite da Fase 2 simplifica o clique como mudança para `arrived`, mas a seção 7 só permite check-in a partir de T−15. O botão precisa validar momento, cliente, reserva, tenant e estado. Clique antigo, duplicado ou em reserva cancelada não pode confirmar presença indevida. Falta definir o limite final e a disputa entre check-in e cancelamento automático.

### Janela do executor e falha de aviso

O lembrete em T−55 fica apenas cinco minutos antes do limite T−50. Se a entrega atrasar, a plataforma precisa saber que não houve oportunidade adequada de ação. A regra de não punir o cliente precisa de evidências de entrega e de uma definição de “aviso válido”.

O limite de execução até cinco minutos após o prazo faz sentido como proteção de ações punitivas sensíveis ao tempo. Aplicá-lo indiscriminadamente a reembolsos, limpeza de reservas expiradas e conciliação deixaria inconsistências permanentes. A classificação por tipo de tarefa deve ser decidida. Reprocessar trabalhos com efeito financeiro exige idempotência, não abandonar o trabalho.

### Segredo do webhook por barbearia

O guia propõe `shopId` na rota e segredo por barbearia. Na documentação consultada, o Mercado Pago descreve a assinatura secreta no nível da **aplicação**. Portanto, uma aplicação OAuth compartilhada não implica automaticamente um segredo de assinatura diferente para cada cliente.

Isso exige revisar o contrato do adaptador: autenticar a notificação conforme o produto/API escolhido, consultar o recurso no provedor e conferir a associação da conta recebedora à barbearia. O tenant na rota é um dado de roteamento, não autorização. Essa conclusão sobre a arquitetura é uma inferência a partir da documentação do provedor, a confirmar na PoC.

### Retenção de 12 meses, encerramento em 30 dias e trilha append-only

São gatilhos diferentes, não necessariamente contradições. Precisam de uma política conjunta para registros ativos, fotos, webhooks, auditoria, backups e dados financeiros. “Guardar evento bruto” pode ampliar a retenção de dados pessoais além do cadastro. Remover dados da aplicação não significa que sumiram do backup; um restore precisa reaplicar exclusões pendentes. Auditoria deve registrar o necessário sem perpetuar dados identificáveis desnecessários.

## 4. Especificações técnicas que fechariam o projeto

### Modelo de dados por fase

Uma descrição das entidades, chaves, índices, relacionamentos, campos obrigatórios e transações evitará implementações incompatíveis. `shop_id` em toda linha não impede sozinho que uma linha de A referencie uma entidade de B. O modelo e os testes precisam proteger também esses relacionamentos.

Na agenda, documentar intervalo ocupado, duração, margem, estados que bloqueiam horário e liberação da reserva Pix expirada. O teste de duas requisições simultâneas deve exercitar o banco real. Diferenciar estado da reserva, estado do pagamento e estado do reembolso, para um reembolso com falha não desaparecer atrás de “cancelada”.

### Isolamento além do banco

Especificar cache de página, dados, invalidação, URLs de objetos e cookies. Testar tentativa de usar o host de A com caminho/ID de B e acessar diretamente a rota interna reescrita. `Vary: Host` é uma peça, não uma prova de que todos os caches estão segregados.

O Next.js documenta que Server Actions expostas devem ser tratadas como endpoints públicos. A regra do guia de validar sessão/papel/barbearia em cada mutação está correta; a resolução em `proxy.ts` não a substitui.

### Executor e efeitos externos

Definir uma estratégia concreta e proporcional ao estágio, sem adicionar ferramentas por hábito: onde jobs persistem, como são reivindicados por um worker, como recomeçam após falha e como detectam versão antiga após remarcação. A gravação da reserva e do trabalho pendente precisa evitar o caso “reserva salva, job perdido”. Uma estratégia transacional de outbox é uma opção a avaliar, não tecnologia já aprovada.

Na Fase 2, callbacks do 360dialog fornecem informações de mensagens e status; usar essas evidências para distinguir “enviado” de “entregue”. Não presumir que todos os provedores usam a mesma assinatura ou o mesmo identificador de evento.

### Produção e recuperação

Registrar compatibilidade de migrations e rollback da aplicação. Restaurar banco não deve ser o primeiro reflexo para reverter um deploy, pois pode perder alterações válidas. O ensaio de restore deve ocorrer em destino isolado; não sobrescrever produção para provar que o backup existe.

O guia sugere trocar o driver de banco na entrada em produção. Recomendo validar o driver de produção já no início e em staging, para não descobrir incompatibilidade na última semana. Isso preserva a decisão de arquitetura e reduz o risco da transição.

Staging separado precisa ter dados, segredos, contas de teste e caminhos de armazenamento segregados. Se compartilhar VPS com produção, registrar que isso não fornece independência de falha do host. A exigência de monitor externo continua importante.

### Produto vendável e aparência

Além de funcionar tecnicamente, a primeira barbearia precisa apresentar marca, endereço/horários/contato corretos, fotos autorizadas, páginas rápidas no celular e informações que a pessoa consiga usar. Proponho incluir SEO básico por tenant, staging fora da indexação e orientação curta para o barbeiro manter a fila atualizada.

O mecanismo de identidade visual é valioso para a agência: duas barbearias podem ter aparência própria sem duas bases de código. Evitar um painel enorme de personalização antes de validar quais diferenças os primeiros clientes realmente precisam.

## 5. Como eu consideraria o projeto redondo

1. Fontes de produto disponíveis e coerentes com o guia; decisões pendentes fechadas no documento certo.
2. Uma versão com escopo comercial e técnico bem definido, aceite demonstrável e recursos futuros identificados.
3. Modelo de dados, transições e permissões testados, incluindo concorrência e isolamento entre barbearias.
4. Operação reproduzível: cadastrar cliente, implantar, observar, recuperar e revogar acessos.
5. Piloto real com conteúdo autorizado e retorno do barbeiro sobre o uso cotidiano.

Jurídico, comercial e administrativo estão explicitamente fora do guia. Não desconto a nota por essa escolha; apenas ressalto que encerrar o desenvolvimento não resolve automaticamente contratação, suporte comercial ou responsabilidades da equipe ao vender. A avaliação aqui é do projeto técnico.

## 6. Fontes externas verificadas

As regras de produto e os números analisados acima vêm do guia recebido. As fontes abaixo foram usadas apenas para checar o formato do ambiente Claude Code e detalhes técnicos sujeitos a versão; não validam o código que não foi fornecido.

| Fonte oficial | Uso nesta análise |
|---|---|
| [Claude Code — memória e instruções](https://code.claude.com/docs/en/memory) | Arquivo de instruções na raiz, imports e contexto persistente |
| [Next.js — autenticação](https://nextjs.org/docs/app/guides/authentication) | Autorização próxima ao dado; proxy não é proteção suficiente |
| [Next.js — segurança de dados](https://nextjs.org/docs/app/guides/data-security) | Tratamento de Server Actions como superfície pública |
| [Next.js — proxy](https://nextjs.org/docs/app/api-reference/file-conventions/proxy) | Convenção e responsabilidades do proxy dependentes da versão |
| [PostgreSQL — Row Security Policies](https://www.postgresql.org/docs/current/ddl-rowsecurity.html) | Donos/superusuários e roles podem escapar da aplicação esperada de RLS |
| [Mercado Pago — Webhooks](https://www.mercadopago.com.br/developers/en/docs/checkout-api-payments/additional-content/your-integrations/notifications/webhooks?scope=prod) | Assinatura associada à aplicação e validação da notificação |
| [Mercado Pago — Pix com Payments API](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-payments/integration-configuration/integrate-pix) | Vencimento permitido da cobrança Pix |
| [Mercado Pago — Pix com Orders API](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-orders/payment-integration/websites/pix) | Vencimento e campos obrigatórios do checkout |
| [360dialog — Webhook Reference](https://docs.360dialog.com/docs/messaging/webhook/webhook-reference.md) | Eventos de mensagem e status de entrega |

Consultadas em 17/11/2026. Ao implementar, revalidar a documentação da versão/API efetivamente escolhida.
