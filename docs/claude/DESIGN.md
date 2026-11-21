# Identidade visual e tema por barbearia — Barbearia Web (T06)

Documento **criado pela equipe/Claude** em 17/11/2026: é o mecanismo de tema por barbearia. Os documentos de design de origem (`docs/design.md` e `docs/design-reference.html` citados no guia) não foram fornecidos (A01).

**Atualização de 21/11/2026:** a direção visual da base agora segue a orientação do líder da equipe (Matheus): base minimalista em branco e tons claros. Ela está registrada em [`docs/design.md`](../design.md), uma **especificação nova, e não o original recuperado**, com telas aguardando avaliação. A seção 1 abaixo descreve a proposta anterior, de 17/11, e fica como histórico. As seções 2 a 6 (tokens, componentes, validação e configuração) continuam valendo. Estado: **implementada localmente**.

## 1. Direção visual da proposta de 17/11 (substituída pela base clara de `docs/design.md`)

- **Público e uso:** clientes no celular, na rua ou na fila; barbeiros e donos operando o painel entre um atendimento e outro.
- **Tipografia:** só Outfit (guia), via `next/font`. O nome da barbearia em tamanho grande (`text-display`) é o elemento principal da página pública. Escala: display 44 px no celular (60 px em telas largas), título 28 px, texto de destaque 19 px, corpo 16 px.
- **Assinatura (removida em 21/11):** uma faixa listrada fina no topo, nas cores da barbearia. Foi substituída por uma linha fina lisa na cor principal (`BrandLine`).
- **Estrutura:**
  - mobile primeiro, coluna única de até 768 px, margem lateral de 16 px;
  - cabeçalho com monograma e nome;
  - página pública com o nome, bairro e frase, depois "Sobre" e um aviso honesto do que ainda não existe;
  - painel com botões de 56 px.
- **Sem recursos fingidos:** a página pública não mostra preços, avaliações, fotos, agenda nem fila. Mostra apenas "A vitrine de cortes e a situação da fila ainda estão em preparação".

### Identidades de demonstração (conteúdo fictício identificado)

| | Barbearia A | Barbearia B |
|---|---|---|
| Modo | Escuro | Claro |
| Fundo / superfície | `#18212D` / `#222D3B` (azul-ardósia) | `#F3F6F4` / `#FFFFFF` (cinza-verde frio) |
| Texto / secundário | `#F1EEE8` / `#B9C1CC` | `#17261F` / `#4A5B52` |
| Primária / destaque | `#E2A65B` latão / `#C9583F` | `#1D6A4C` verde-garrafa / `#B0303F` vermelho de barbearia |
| Cantos | `sm` (retos, clássico) | `lg` (arredondados) |
| Arquivo | `scripts/themes/barbearia-a.json` | `scripts/themes/barbearia-b.json` |

Barbearia C (21/11): base clara de `docs/design.md` com uma única cor própria, o azul-marinho `#1E3A5F` (`scripts/themes/barbearia-c.json`).

As duas usam exatamente os mesmos componentes e páginas. Não há página copiada nem condição pelo nome da barbearia.

## 2. Tokens

Ficam em `src/app/globals.css`, com a base clara de `docs/design.md` como padrão (valores e contraste em `docs/design.md` §3). Cada barbearia sobrescreve as variáveis `--bw-*` no `ThemeScope`.

| Token (Tailwind) | Variável | Uso |
|---|---|---|
| `background`, `surface` | `--bw-bg`, `--bw-surface` | Fundo da página; cartões, cabeçalho e campos |
| `foreground`, `muted` | `--bw-text`, `--bw-muted` | Texto principal; texto secundário e borda dos campos |
| `primary`, `on-primary` | `--bw-primary`, `--bw-on-primary` | Botão principal e monograma; texto sobre ele (branco ou quase preto, o que tiver mais contraste) |
| `accent` | `--bw-accent` | Reservado; não é mais usado pelas telas desde 21/11 |
| `border` | `--bw-border` | Divisórias e cartões (decorativo) |
| `success`, `danger` | `--bw-success`, `--bw-danger` | Borda e ícone dos avisos (sempre com texto e ícone, nunca só cor) |
| `focus` | `--bw-focus` | Contorno de foco de 3 px (= cor do texto) |
| `rounded-ui`, `rounded-card` | `--bw-radius`, `--bw-radius-lg` | Raio de controles; raio de cartões |
| `text-display`, `text-title`, `text-lead` | `@theme` | Escala tipográfica |

O espaçamento usa a escala padrão do Tailwind (unidade de 4 px). Os alvos de toque têm no mínimo 44 px (`min-h-11`), e os do painel 56 px (`size="lg"`).

## 3. Componentes compartilhados (`src/components/ui`)

- `Button` / `ButtonLink`: variantes `primary`, `secondary` e `quiet`; tamanhos `md` (44 px) e `lg` (56 px); estado "pendente".
- `TextField`: rótulo visível, dica associada por `aria-describedby`. Nunca bloqueia colar nem gerenciador de senhas.
- `Notice`: tons `info`, `success` e `error`, com ícone, texto e borda colorida. Erro usa `role="alert"`; os demais, `role="status"`.
- `Monogram` (iniciais validadas; não há upload de logo nesta fase) e `BrandLine` (linha decorativa na cor principal). O `Card` foi removido em 21/11 porque deixou de ser usado.

Composição específica de barbearia (`src/features/branding`): `ThemeScope`, `ShopHeader`, `ShopFooter` e `getShopBranding` (lê via `tenantDb(shop.id).branding`, uma vez por requisição).

## 4. Validação e aparência padrão

A configuração é **dado, nunca CSS** (`src/server/branding/theme.ts`):

- **Cores:** apenas `#RRGGBB`. `red`, `#FFF`, `url(...)`, `var(...)`, `expression(...)` e `;}body{...}` são recusados.
- **Opções:** apenas valores enumerados (`mode`, `radius`) e monograma `A-Z0-9` com 1 a 3 caracteres.
- **Chaves desconhecidas:** ignoradas na leitura e recusadas na gravação.
- **Contraste AA verificado:**
  - texto e texto secundário sobre fundo e superfície ≥ 4,5:1;
  - texto sobre a primária ≥ 4,5:1;
  - primária e foco contra o fundo ≥ 3:1.
- **Saída:** um conjunto fixo de variáveis `--bw-*` com valores já validados.

**Leitura**, tratamento previsível de dado ausente ou corrompido:

| Situação | Resultado |
|---|---|
| Sem configuração | Tema padrão claro, monograma com as iniciais do nome |
| Versão desconhecida ou formato inválido | Tema padrão claro |
| Uma cor inválida | Essa cor vem da paleta padrão do mesmo modo |
| Combinação abaixo de AA | **Paleta inteira** padrão do mesmo modo (sem mistura imprevisível); modo, raio e monograma válidos são mantidos |
| Opção inválida (`radius`, `mode`, monograma) | Valor padrão daquela opção |
| Texto acima do limite ou que não é texto | Campo omitido; o texto é sempre exibido escapado pelo React |

O dono vê no painel um aviso quando o tema salvo foi substituído pela aparência padrão.

**Gravação** (`npm run shop:branding`): validação **estrita**. Uma entrada inválida ou abaixo de AA é recusada com a lista de problemas e nada é gravado. A gravação é auditada (`shop.branding_updated`).

## 5. Como configurar uma nova identidade

1. Copie `scripts/themes/barbearia-b.json` (tema claro) ou `barbearia-a.json` (escuro) e edite:
   - `theme.mode`: `light` ou `dark`;
   - `theme.colors`: 7 cores `#RRGGBB` (`background`, `surface`, `text`, `muted`, `primary`, `accent`, `border`);
   - `theme.radius`: `none`, `sm`, `md` ou `lg`;
   - `theme.monogram`: opcional, até 3 letras ou números;
   - `content`: opcional; `tagline` até 120 caracteres, `about` até 500, `neighborhood` até 60, só texto.
2. Aplique à barbearia (operação técnica da equipe; não existe editor no painel nesta fase):

   ```bash
   npm run shop:branding -- --shop <slug> --file caminho/identidade.json --operator "Seu nome"
   ```

3. Se o comando recusar por contraste (`contrast:muted/background`, por exemplo), escureça ou clareie a cor indicada até passar.

A configuração afeta só a linha `shop_branding` daquela barbearia (chave `shop_id`). As demais não mudam; isso é coberto por teste de integração e HTTP.

## 6. Pendências

- Aprovação da proposta visual por Jp ou pela barbearia piloto; documentos de design de origem (A01).
- Editor de identidade para o dono (a matriz permite; fora do escopo da T06) e upload de logo (o fluxo de imagens é da T10).
- Teste com leitor de tela real (VoiceOver/NVDA) e zoom de 200%: não feito nesta rodada.
