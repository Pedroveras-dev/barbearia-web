# Roteiro de testes da Fase 1 — Barbearia Web

Preparado em 02/12/2026 para Matheus e Jeiel. Cobre a Fase 1 do "Plano de testes — Barbearia Web" (PDF da equipe, 18/11). Tudo roda no computador de quem testa: **ainda não existe servidor nem endereço na internet**.

Use só dados inventados. Não envie foto de pessoa real, telefone real nem senha que você usa em outro lugar.

## 1. Ter a versão certa

A versão a testar é a `main` a partir do commit `5ec9f88` (merge do PR 13, 29/11).

**Quem já tem o projeto:**

```bash
git switch main
git pull
git log -1 --oneline
```

Se o `git pull` reclamar de alterações locais, não apague nada: mande a mensagem no grupo.

**Quem ainda não tem:** precisa aceitar o convite do repositório privado no GitHub. Depois:

```bash
git clone https://github.com/Pedroveras-dev/barbearia-web.git
cd barbearia-web
```

## 2. Instalar e ligar

Precisa de Node.js 26 e Docker ligado. Os passos foram refeitos do zero em 02/12, em Linux. **Windows e macOS não foram testados**; no Windows, prefira o WSL2.

```bash
npm ci
cp .env.example .env.local
```

Só quem ainda não tem um `.env.local` faz a cópia. Em seguida, acrescente estas linhas ao fim do `.env.local`. Sem elas, o envio de fotos é recusado e a página da plataforma não mostra as barbearias de demonstração:

```
APP_ENV=local
DEMO_SHOP_SLUGS=barbearia-a,barbearia-b,barbearia-c
MEDIA_STORAGE=local
MEDIA_LOCAL_DIR=.data/media
MEDIA_LOCAL_SIGNING_SECRET=cole-aqui-o-valor-gerado
```

Gere o valor da última linha com:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Depois:

```bash
npm run db:up
npm run db:migrate
npm run db:seed
npm run build
npx next start -p 3100 -H localhost
```

Abra `http://localhost:3100/` no Chrome. O terminal do último comando fica aberto enquanto você testa; para os outros comandos, use um segundo terminal.

### Entrar como dono

Na primeira vez, o `db:seed` mostra um código de uso único para cada dono (`dono-a`, `dono-b`, `dono-c`), válido por 15 minutos. Se expirou, gere outro:

```bash
npm run auth:recover-owner -- --shop barbearia-a --user dono-a --operator "Seu nome" --confirmed-via "teste local" --reason "codigo expirado"
```

1. Abra `http://barbearia-a.localhost:3100/definir-senha`.
2. Informe o usuário, o código e uma senha nova, com 15 caracteres ou mais.
3. Entre em `http://barbearia-a.localhost:3100/entrar`.

## 3. Testes

Marque cada um como **passou**, **falhou** ou **não testei**. O número é o do plano de testes.

### 1.1 Uma barbearia não vê a outra

| ID | Faça | Esperado |
|---|---|---|
| ISO-1 | Abra as homes de `barbearia-a` e `barbearia-b` em duas abas e recarregue as duas | Cada uma mostra só o próprio nome, cores, cortes, endereço e horário |
| ISO-2 | Abra na A um corte que é da B: `http://barbearia-a.localhost:3100/cortes/barba-completa` | Página não encontrada (404) |
| ISO-3 | Logado na A, abra `http://barbearia-b.localhost:3100/painel` | Pede login: a sessão da A não vale na B |
| ISO-4 | Abra `http://nao-existe.localhost:3100/` | Página não encontrada |

### 1.2 Aparência e teclado

| ID | Faça | Esperado |
|---|---|---|
| VIS-1 | No Chrome, abra as ferramentas (F12), modo celular, largura 360, e passe por todas as telas | Nada cortado e sem rolagem para o lado |
| VIS-2 | Use só Tab, Shift+Tab, Enter e Esc na home, na vitrine e no login | Dá para chegar a tudo e sempre se vê onde está o foco |
| VIS-3 | Aumente o zoom do navegador para 200% | Os textos continuam legíveis e nada se sobrepõe |

### 1.3 Login e papéis

| ID | Faça | Esperado |
|---|---|---|
| LOG-1 | Erre a senha uma vez; depois tente com um usuário que não existe | A mensagem é a mesma nos dois casos |
| LOG-2 | Erre a senha 5 vezes seguidas com o mesmo usuário | Novas tentativas ficam suspensas por 15 minutos |
| LOG-3 | Como dono, em **Equipe**, adicione um barbeiro. Em janela anônima, defina a senha dele com o código e entre | O barbeiro entra no painel |
| LOG-4 | Como barbeiro, olhe o painel e tente abrir `/painel/cortes` | Opera a fila, mas não gerencia cortes, fotos, logo nem equipe |
| LOG-5 | Como dono, use **Encerrar sessões** no barbeiro e recarregue a janela dele | O barbeiro precisa entrar de novo |
| LOG-6 | Clique em **Sair** e abra `/painel` de novo | Volta para o login |

### 1.4 Termômetro da fila

Na Fase 1 **não existe lista de pessoas na fila**: o barbeiro informa a espera em minutos. O cálculo automático, somando quem está na frente, é da Fase 2 (item 2.4 do plano). Use a barbearia A, que está sempre aberta. A home aberta pode levar até 1 minuto para se atualizar; recarregue para ver na hora.

| ID | Faça | Esperado na home |
|---|---|---|
| FIL-1 | No painel, informe 25 e clique em **Salvar espera** | Fila normal, 25 min |
| FIL-2 | Informe 60 | Fila cheia |
| FIL-3 | Clique em **Sem fila agora** | Sem fila |
| FIL-4 | Clique em **Pausar atendimento** | Pausa, sem minutos |
| FIL-5 | Na pausa, tente retomar sem informar a espera | É recusado; com um valor, volta ao normal |
| FIL-6 | `npm run dev:fila -- --shop barbearia-a --wait 25 --minutes-ago 61` e abra o painel | O painel mostra o lembrete de atualizar; o site ainda mostra 25 min |
| FIL-7 | `npm run dev:fila -- --shop barbearia-a --wait 25 --minutes-ago 119` | Ainda mostra 25 min; cerca de 1 minuto depois, os minutos somem |
| FIL-8 | `npm run dev:fila -- --shop barbearia-a --wait 25 --minutes-ago 121` | Desatualizado, sem minutos |
| FIL-9 | `npm run dev:fila -- --shop barbearia-a --hours fechada` | Fechado. Para voltar: o mesmo comando com `--hours sempre-aberta` |
| FIL-10 | Abra o painel em duas abas, salve 30 na primeira e depois 10 na segunda, sem recarregar | A segunda avisa do conflito e não salva por cima |

### 1.5 Vitrine, cortes e fotos

| ID | Faça | Esperado |
|---|---|---|
| VIT-1 | Em `/cortes`, filtre por uma categoria, copie o endereço e abra em janela anônima | A mesma lista |
| VIT-2 | Na C, abra `/cortes/degrade-antes-e-depois`, veja o antes e depois e feche com Esc | O foco volta ao botão |
| VIT-3 | Em **Gerenciar cortes e fotos**, crie um corte e olhe o site antes e depois de publicar | Rascunho não aparece; publicado aparece |
| FOT-1 | Envie uma imagem **sem pessoas** para a Capa | "Sem autorização — não aparece no site" |
| FOT-2 | Registre a autorização usando um telefone inventado, com 11 dígitos, como referência | É recusado. Com "termo em papel nº 1", é aceito |
| FOT-3 | Publique a foto e abra a página pública do corte | A foto aparece |
| FOT-4 | Copie o endereço da imagem pública, **revogue** a autorização e abra o endereço de novo com Ctrl+Shift+R | A foto sai do site e o endereço responde 404. O original continua visível só no painel |
| FOT-5 | Tente enviar um PDF renomeado para `.jpg`, um SVG e um arquivo com mais de 8 MB | Todos são recusados, com mensagem clara |
| FOT-6 | Em **Logo**, envie uma imagem, confira o cabeçalho do site e remova | A logo aparece só nessa barbearia; ao remover, voltam as iniciais |

### 1.6 Página da plataforma

| ID | Faça | Esperado |
|---|---|---|
| PLA-1 | Abra `http://localhost:3100/` | Faixa "Ambiente local", o que a Fase 1 entrega e os links das barbearias fictícias. Sem preço e sem contato, porque nenhum foi confirmado |
| PLA-2 | Abra `http://localhost:3100/robots.txt` | `Disallow: /`: nada é indexado pelo Google ainda |

## 4. O que não dá para testar ainda

| Item do plano | Por quê |
|---|---|
| 1.6 carga da home e de `/api/fila`, e deploy automático | Não há servidor (Fase 0) |
| Todos os itens da Fase 0 (HTTPS, backup, restauração, certificado) | Não há servidor nem domínio |
| Fotos no Cloudflare R2 | Falta um bucket de teste; hoje as fotos ficam numa pasta local |
| Fases 2 a 5 (agenda, reservas, WhatsApp, Pix, avaliações, planos) | Ainda não foram desenvolvidas |

## 5. Onde mais ajuda

Estes pontos nunca foram conferidos por uma pessoa:

- O fluxo completo do **barbeiro** no navegador (LOG-3 a LOG-5). Só os testes automáticos passaram por ele.
- Zoom real de 200% (VIS-3) e leitor de tela.
- Windows, macOS e navegadores além do Chrome.
- Textos: se um barbeiro entenderia as mensagens sem explicação.

## 6. Como relatar um problema

Copie no grupo:

```
ID do teste:
Barbearia e página (endereço):
O que fiz, passo a passo:
O que esperava:
O que aconteceu:
Sistema e navegador:
Versão (git log -1 --oneline):
Print ou vídeo:
```

Regra do plano de testes: cada problema vira primeiro um teste automático que o reproduz, e só depois a correção.

## 7. Recomeçar do zero

Apaga **só** o banco local e recria as barbearias fictícias. As senhas definidas somem.

```bash
npm run db:down -- -v
npm run db:up
npm run db:migrate
npm run db:seed
```
