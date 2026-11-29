# Página da plataforma, dados locais e SEO essencial (T11)

Guia, bloco 1.6: "Página da plataforma e deploy". O deploy fica para a T12. `02_PROGRAMADO.md` T11 diz: "dados reais de contato/horários conferidos; metadados por tenant; staging não indexável; sem promessas de recurso futuro". SEO essencial é uma complementação **proposta** (§ "SEO essencial"), não uma frente de marketing.

## 1. Decisões (Jp, 29/11/2026; Matheus, 22/11, via Jp)

| Pergunta | Decisão |
|---|---|
| Identidade da plataforma | Base clara, a mesma das barbearias (Matheus) |
| Conteúdo comercial (texto de venda, preço) | "Critério do cliente" (Matheus): a página descreve **o que a Fase 1 entrega**. Sem preço e sem promessa de agenda, Pix ou WhatsApp automático |
| Contato da plataforma | **Configurável e vazio** (`PLATFORM_CONTACT_WHATSAPP`/`PLATFORM_CONTACT_EMAIL`). Sem configuração, a página não mostra contato |
| Endereço, contato e horários das barbearias | A equipe preenche pelo comando `shop:branding`, com validação e auditoria. Os horários vêm da configuração da fila. Sem editor do dono nesta fase |
| Links para as barbearias fictícias | Só fora de produção (`DEMO_SHOP_SLUGS`). Sempre rotuladas como fictícias |
| Nome | "Barbearia Web", configurável (`PLATFORM_NAME`) |
| Indexação | `noindex` em tudo até existirem o domínio de produção e o aceite (D-J05). Só `APP_ENV=production` + `SITE_INDEXING=allow` libera |

## 2. Contratos

- **`src/lib/site-env.ts`:** ambiente, indexação, nome, contato e lojas de demonstração. É uma função pura com teste; valor inválido falha mostrando só o nome do campo.
- **`src/server/branding/content.ts`:** campos novos `address` (até 160), `whatsapp` e `phone` (dígitos E.164 do Brasil, só para montar o link) e `demo` (barbearia fictícia).
- **`src/server/seo/contract.ts`:** os tipos de página e `buildMetadata({ page, host, path })`.
  - A barbearia vem sempre do host validado pelo proxy.
  - Páginas privadas (`/painel`, `/entrar`, `/definir-senha`) são sempre `noindex`.

## 3. Como reconhecer o ambiente

A seção 4 (subagente de metadados) completa esta lista.

- **Faixa na página:** fora de produção, o topo mostra uma faixa discreta: "Ambiente local" ou "Ambiente de teste (staging)", com a lembrança de que os dados são fictícios.
- **Cabeçalho e marcador:** as respostas levam `X-Robots-Tag` quando não são indexáveis e um `<meta name="robots">` coerente.
