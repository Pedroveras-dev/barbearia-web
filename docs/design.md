# Design — base visual da plataforma

> **Especificação nova, não é o documento original.** O guia cita um `docs/design.md` de origem (seção 6, tokens) e um `docs/design-reference.html`. **Nenhum dos dois foi recebido**, e a pendência A01 continua aberta. Este arquivo foi criado em 21/11/2026, a partir da orientação do líder da equipe, Matheus, repassada por Jp.
>
> **Estado:** implementada localmente; **telas aguardando avaliação do líder**. Não foi validada em staging nem aceita.

## 1. Orientação recebida

Orientação de Matheus, recebida por Jp em 21/11/2026:
- a base deve ser **minimalista**, em **branco e tons claros**;
- ela funciona como uma tela que depois recebe a **identidade de cada barbearia**;
- Matheus avaliará as capturas.

Requisitos que já vinham do guia e continuam valendo:
- fonte Outfit;
- contraste AA;
- foco visível;
- toque de 44 px (56 px no painel);
- mobile primeiro, a partir de 360 px.

## 2. Princípios da proposta

1. **A base é neutra.** Branco, cinza muito claro e texto escuro. Sem uma identidade configurada, até a "cor principal" é um grafite neutro.
2. **A cor da barbearia é a única cor da tela.** Ela aparece em três lugares:
   - uma linha fina no topo;
   - o monograma;
   - o botão principal.
3. **Poucos adornos.** A faixa listrada da proposta anterior saiu. A seção "Sobre" não fica dentro de cartão: é título e texto, separados por espaço. Bordas aparecem só onde delimitam algo, como o cabeçalho, os campos, o formulário de entrar e os itens do painel.
4. **Espaço confortável.** Uma coluna alinhada à esquerda (até 768 px), com bastante respiro vertical. O nome da barbearia em tamanho grande é o elemento principal da página.
5. **Sem recursos fingidos.** As telas mostram só o que existe. A vitrine e a fila aparecem como "em preparação".

## 3. Tokens da base (tema claro padrão)

Valores em `src/server/branding/theme.ts` (`DEFAULT_THEMES.light`) e em `src/app/globals.css`. Os dois precisam ficar sincronizados.

| Papel | Cor | Uso |
|---|---|---|
| Fundo | `#FFFFFF` | Página e cabeçalho |
| Superfície | `#F6F7F8` | Formulário de entrar, avisos, itens do painel |
| Texto | `#1C1F23` | Texto principal; também é a cor do foco |
| Texto secundário | `#50565E` | Bairro, descrições, borda dos campos |
| Divisória | `#E3E6EA` | Cabeçalho, rodapé, contornos decorativos |
| Principal (sem identidade) | `#262A2F` | Substituída pela cor da barbearia quando ela tem identidade |

Contraste calculado pelo próprio módulo de tema em 21/11/2026:
- o menor contraste de texto é **6,91:1** (texto secundário sobre superfície), contra o mínimo AA de 4,5:1;
- o texto principal fica em 15,4:1 ou mais.

Fonte única: Outfit, via `next/font`. O nome da barbearia usa peso semibold. A escala está em `globals.css`: display 44 px (60 px em telas largas), título 28 px, destaque 19 px e corpo 16 px.

## 4. Como cada barbearia personaliza

O mecanismo é o mesmo da T06 (`docs/claude/DESIGN.md` §4–5): a configuração é um **dado validado**, nunca CSS. Para seguir a base clara, a identidade de uma barbearia mantém os neutros da tabela acima e troca só `primary`, a cor própria. Exemplo: `scripts/themes/barbearia-c.json` (azul-marinho `#1E3A5F`).

As barbearias A (escura) e B (clara com verde) **não foram alteradas**: são configurações existentes, e o mecanismo continua aceitando outras paletas. Se o modo escuro ou fundos coloridos continuam permitidos na base minimalista é uma decisão pendente (seção 6).

## 5. Telas para avaliação

Capturas de 21/11/2026, feitas com o build de produção local (`next start`) e dados fictícios. Ficam em [`docs/design-capturas/2026-11-21/`](design-capturas/2026-11-21/):

| Tela | 360 px | Desktop |
|---|---|---|
| Início (C, base clara + azul-marinho) | `c-inicio-360.jpg` | `c-inicio-desktop.jpg` |
| Entrar (C) | `c-entrar-360.jpg` | `c-entrar-desktop.jpg` |
| Painel (C, dono) | `c-painel-360.jpg` | `c-painel-desktop-1.png` e `-2.png` (parte de cima e de baixo, feitas por Jp a 1366 px) |
| Personalização preservada | `a-inicio-360.jpg`, `b-inicio-360.jpg` | — |

As capturas de desktop do início e do entrar foram feitas com a página em 1280 px de largura, mas o navegador embutido as salvou reduzidas a 800 px. As do painel em desktop foram feitas por Jp no próprio navegador, a 1366 px. As de 360 px têm a largura exata de 360 px, em resolução dupla (exceto `c-entrar-360.jpg`, em resolução simples).

## 6. Pendências

- **Avaliação de Matheus** sobre as capturas.
- **A01 continua aberta:** os documentos de design de origem não foram recebidos. Se aparecerem, comparar com esta especificação antes de mudar o projeto.
- Decidir se a base minimalista permite modo escuro ou fundos coloridos por barbearia, ou se a identidade fica limitada à cor principal.
- Logo própria da barbearia, em vez do monograma: depende do fluxo de imagens (T10).
- Testes com leitor de tela real e zoom de 200%: ainda não feitos.
