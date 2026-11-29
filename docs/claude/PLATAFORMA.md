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

Cinco sinais, todos públicos e sem segredo. Basta um `curl -sI -H 'Host: <host>' <url>` ou "Ver código-fonte" no navegador.

| Sinal | Onde | Local | Staging | Produção sem `allow` | Produção com `allow` |
|---|---|---|---|---|---|
| Faixa na página | Topo da página (conteúdo) | "Ambiente local" | "Ambiente de teste (staging)" | — | — |
| `X-App-Env` | Cabeçalho de toda resposta que passa pelo proxy | `local` | `staging` | `production` | `production` |
| `X-Robots-Tag` | Cabeçalho | `noindex, nofollow` | `noindex, nofollow` | `noindex, nofollow` | ausente nas páginas públicas; `noindex, nofollow` nas privadas |
| `<meta name="robots">` | HTML | `noindex, nofollow` | `noindex, nofollow` | `noindex, nofollow` | `index, follow` nas públicas; `noindex, nofollow` nas privadas |
| `/robots.txt` | Cada host | `Disallow: /` | `Disallow: /` | `Disallow: /` | `Allow: /` e `Disallow` das áreas privadas |

- `X-App-Env` vem de `APP_ENV` (padrão `local`). Não diz nada sobre dados nem versão; não é autenticação.
- Ficam **sem** esses cabeçalhos só os arquivos que o `matcher` do proxy não vê: `/_next/static`, `/_next/image` e `/favicon.ico`, que não são páginas.
- `APP_ENV` ou `SITE_INDEXING` com valor inválido derrubam o servidor ao ler a configuração (mensagem só com o nome do campo). Ele nunca cai em "indexável" por engano.

## 4. Indexação e metadados

Implementação: `src/server/seo/` (`buildMetadata`, `rootMetadata`, `platformHost`, `shopHost`, `robotsTxt`, `robotsTagFor`), `src/server/tenant/platform-paths.ts` e `src/proxy.ts`. Testes: `tests/unit/seo-*.test.ts` e `tests/e2e/seo.e2e.test.ts`.

### 4.1 Política de indexação

- **Indexável** só com `APP_ENV=production` **e** `SITE_INDEXING=allow` (`SiteEnv.indexable`). Local, staging e produção sem `allow` são `noindex, nofollow`, no HTML e no cabeçalho.
- **Páginas privadas** são sempre `noindex, nofollow`, em qualquer ambiente: `/painel*`, `/entrar`, `/definir-senha`, `/sair` e `/api/*`. O cabeçalho é decidido pelo primeiro segmento do caminho, sem diferenciar maiúsculas; `/painelx` não é privado. As páginas privadas não têm `canonical`.
- O cabeçalho `X-Robots-Tag` é posto pelo proxy, no momento da requisição. É ele que vale mesmo se um HTML pré-renderizado tiver sido gerado com outro ambiente. Veja §4.5.

### 4.2 Título, descrição e canonical

| Página | Título | Descrição |
|---|---|---|
| Plataforma | `PLATFORM_NAME` | Frase fixa sobre o que a Fase 1 entrega (vitrine de cortes e informação sobre a fila), sem preço nem recurso futuro |
| Início da barbearia | Nome da barbearia | Frase de apresentação e bairro gravados; sem eles, "Cortes e informações de <barbearia>." |
| Vitrine | `<barbearia> — Cortes` ou `<barbearia> — Cortes: <categoria>` | "Cortes de <barbearia>[ na categoria <categoria>]." |
| Corte | `<corte> — <barbearia>` | Descrição gravada do corte; sem ela, "<corte> na vitrine de cortes de <barbearia>." |
| Privada | `<título> — PLATFORM_NAME` | — |

- Barbearia fictícia (`content.demo`): a descrição termina com "(demonstração)".
- A descrição tem no máximo 160 caracteres e é cortada no fim de uma palavra, com "…".
- O texto sai só do que está gravado ou de uma frase neutra. Nenhuma promessa comercial é inventada.
- **Canonical** = esquema + host confiável + caminho canônico:
  - esquema `http` com `APP_ENV=local`, `https` nos outros;
  - **host:** só o cabeçalho `Host`, nunca `X-Forwarded-Host`, `Forwarded` nem `X-Forwarded-Proto` (D-J08). `shopHost(domain)` exige que ele seja igual ao segmento `[domain]`, a mesma regra do `getCurrentShop`. `platformHost()` exige um host da plataforma;
  - **porta:** o segmento `[domain]` e o `normalizeHost` descartam a porta. O canonical **mantém a porta que o navegador usou** (`a.barbearia.test:3199`), para não apontar para outro servidor no ambiente local. Portas padrão (80/443) somem ao montar a URL. Em produção o navegador não envia porta;
  - `www.<raiz>` vira `<raiz>` no canonical da plataforma: as duas servem a mesma página (D-T12), então há um canonical só. O redirecionamento continua sendo decisão futura;
  - caminho: a vitrine leva só o filtro de categoria validado (`/cortes?categoria=degrade`). Outros parâmetros não entram;
  - host ou caminho inválido → **sem canonical**, nunca um palpite.

### 4.3 `robots.txt`

Respondido pelo **próprio proxy** em qualquer host aceito (plataforma e barbearias existentes), com `text/plain` e `max-age=300`. O corpo é o mesmo para todos os hosts de um ambiente, então um cache compartilhado não mistura barbearias. Host desconhecido continua 404.

- Não indexável: `User-agent: *` / `Disallow: /`.
- Indexável: `Allow: /` e `Disallow` para `/painel`, `/entrar`, `/definir-senha`, `/sair` e `/api/`.
- **Por que no proxy, e não num `route.ts`:**
  - um `app/(platform)/robots.txt/route.ts` é tratado pelo Next como rota de metadados (`isMetadataRoute`);
  - sem API de requisição, um Route Handler com Cache Components seria pré-renderizado no build, com o ambiente do build;
  - o proxy já conhece o host e o ambiente da requisição.
- **Sem `Sitemap:` por enquanto:** não há domínio de produção confirmado (D-J05) nem rota de sitemap. Um sitemap por barbearia entra quando houver domínio e aceite.

### 4.4 404 reais (P-T05, P-T07)

- **P-T05 (resolvida):** `/cortes/<slug>` responde **404 antes do streaming** quando o slug é malformado (maiúsculas, caracteres codificados, tamanho), é rascunho, não existe ou é de outra barbearia.
  - O proxy faz **uma** consulta por `tenantDb(shop.id).haircuts.findPublishedBySlug`, só nesse caminho. Slug malformado é recusado sem consulta.
  - Se o banco falhar, o proxy deixa passar, e a página mostra o estado "indisponível" em vez de afirmar que o corte não existe.
  - O estado "Corte não encontrado" da página fica só para corridas, como um corte despublicado entre o proxy e a página.
- **P-T07 (parcial):** no host da plataforma, só respondem `/`, `/robots.txt`, `/favicon.ico`, `/_next/*` e `/__nextjs*` (desenvolvimento). Todo o resto é 404 real (`text/plain`, `no-store`).
  - Requisições RSC, de prefetch e Server Actions da página usam o caminho `/` e continuam passando.
  - Não há pasta `public/`. **Uma nova rota da plataforma precisa entrar em `isPlatformPath`.**
  - Continuam abertos, de P-T07: os cabeçalhos `x-middleware-rewrite`/`x-nextjs-rewritten-path` e o texto de carregamento sem JavaScript.

### 4.5 Limites

- **Staging:** a política foi comprovada só localmente.
  - Os testes HTTP sobem o mesmo build duas vezes: uma com o ambiente local e outra com `APP_ENV=production` e `SITE_INDEXING=allow`, na porta 3198.
  - Falta conferir no staging real (T12/Fase 0) que o proxy reverso não remove `X-Robots-Tag` e preserva o `Host` (P-T02).
- **Metadados em streaming:** com Cache Components, o `generateMetadata` que lê o `Host` é resolvido na requisição. Para navegadores comuns, as tags podem vir no `<body>`; para robôs sem JavaScript, o Next espera e as põe no `<head>`. Por isso o `X-Robots-Tag` do proxy é a garantia principal.
- **Layout raiz:** o `metadata` do layout é calculado quando o módulo carrega. A casca pré-renderizada pode refletir o ambiente do build. Todas as páginas da plataforma e das barbearias sobrescrevem `robots`. Só a página 404 herda o padrão, o que não tem efeito porque ela responde 404. O cabeçalho vale na requisição. Mesmo assim, **use o mesmo `APP_ENV` no build e na execução**.
- **Fora do escopo:** sem Open Graph, dados estruturados, `hreflang` nem sitemap. É "SEO essencial", não uma frente de marketing.
