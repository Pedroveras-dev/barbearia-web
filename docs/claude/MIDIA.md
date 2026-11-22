# Mídia: fotos autorizadas, logo e armazenamento (T10)

Bloco 1.5 do guia: "Foto de cliente só com autorização registrada; imagem reprocessada no envio". Guia §stack: R2 com bucket público (cortes, barbeiros) e bucket privado (fotos de clientes, URL assinada).

Contrato no código: [`src/server/media/contract.ts`](../../src/server/media/contract.ts). Tabelas: `media_assets`, `haircut_photos.media_id` ([`schema.ts`](../../src/server/db/schema.ts)), `photo_consents` e `media_object_cleanup` ([`schema-media.ts`](../../src/server/db/schema-media.ts)). Migration: `drizzle/0007_fotos_autorizadas.sql`.

## 1. Decisões de produto (A06, Jp, 22/11/2026)

| Pergunta | Decisão |
|---|---|
| Quem registra e revoga a autorização | **Só o dono** (a matriz de papéis não muda: `catalog.manage`) |
| Quais fotos exigem autorização | **Todas** as fotos enviadas a um corte |
| O que fica registrado | Quem registrou, quando, escopo fixo "vitrine desta barbearia, só esta foto" e uma **referência curta ao termo** (ex.: "termo em papel nº 12"). **Sem nome nem telefone do cliente** |
| Revogação | Sai da vitrine na hora; **apaga a cópia pública**; o **original privado fica** até o dono excluir a foto |

## 2. Objetos e chaves

Todas as chaves são geradas no servidor e ficam sob o prefixo da barbearia (o banco confere com CHECK):

| Objeto | Bucket | Chave | Quem lê |
|---|---|---|---|
| Original da foto (mestre reprocessado) | privado | `shops/<shop_id>/originais/<media_id>.webp` | Só o dono, por URL assinada de curta duração |
| Cópia pública da foto | público | `shops/<shop_id>/vitrine/<32 hex aleatórios>.webp`, nova a cada publicação | Qualquer pessoa com a URL |
| Logo | público | `shops/<shop_id>/logo/<32 hex aleatórios>.webp` | Qualquer pessoa |

- Os bytes enviados **nunca são gravados como chegaram**. O "original privado" já é a imagem decodificada e regravada: orientação aplicada, metadados removidos (EXIF, GPS, XMP, ICC), WebP, até 2400 px. A cópia pública sai do original privado, reduzida a 1600 px.
- Uma nova publicação gera uma chave nova, então uma URL antiga, de antes de uma revogação, nunca volta a funcionar.

## 3. Fluxos

Toda operação: sessão válida do host (`requireActionSession`) → `withStaffLock(actor, "catalog.manage")` (barbearia travada, papel e ativo relidos) → objeto da mesma barbearia (outro = inexistente) → auditoria na mesma transação.

1. **Enviar:** validação de tamanho, decodificação e reprocessamento → linha "pending" em `media_object_cleanup`, com 15 min de carência → grava o original privado → uma transação cria o `media_assets`, ocupa o slot e apaga a linha "pending". A foto **não é pública**.
2. **Registrar autorização:** o dono confirma a declaração e informa a referência. Fica uma autorização ativa por foto (índice único parcial).
3. **Publicar:** exige autorização ativa. Grava a linha "pending" da chave pública → gera a cópia a partir do original → grava no bucket público → uma transação define `public_key` e apaga a linha. O gatilho `media_assets_require_consent` recusa `public_key` sem autorização ativa.
4. **Retirar da vitrine:** uma transação zera `public_key` e grava uma linha "remove" → apaga o objeto público → apaga a linha.
5. **Revogar:** como "retirar", e na mesma transação preenche `revoked_*`. O gatilho `photo_consents_guard` recusa a revogação enquanto houver `public_key`, e qualquer outra alteração da autorização.
6. **Excluir foto:** `state = deleted`, sem `public_key`, slot liberado, linhas "remove" do público e do privado → apaga os objetos. A autorização e a auditoria ficam.
7. **Logo:** reprocessa (até 512 px, mantém transparência) → "pending" → grava no público → uma transação marca a logo anterior como `deleted` (linha "remove") e ativa a nova.

## 4. Interrupções, nova tentativa e janela residual

| Onde parou | O que fica | Efeito |
|---|---|---|
| Antes de gravar o objeto | Linha "pending" | A limpeza apaga a chave, que não existe: sem efeito. O dono reenvia (chave nova) |
| Objeto gravado, transação não concluída | Objeto órfão + linha "pending" | Ninguém referencia o objeto. A limpeza o apaga depois da carência. Nada aparece no site |
| Transação concluída, falha ao apagar objeto antigo | Linha "remove" | O site já não referencia a URL; a limpeza tenta de novo e conta as tentativas |
| Transação de finalização recusada (outra aba publicou antes, autorização revogada no meio, corte apagado, papel perdido) | Nada: a transação voltou atrás, então o objeto recém-gravado é apagado na hora junto com sua linha "pending" | Sem duplicidade visível. Se essa remoção falhar, a linha fica e a limpeza resolve |

- **Limpeza:** `npm run media:cleanup` processa as linhas vencidas. Trava cada linha (`FOR UPDATE SKIP LOCKED`), apaga o objeto (idempotente) e depois a linha. Uma transação de finalização que encontra sua linha "pending" já removida aborta, então o objeto nunca é referenciado depois de apagado. Em produção ela precisa rodar periodicamente: **pendente**, é o executor de tarefas da Fase 0/2.
- **Janela residual depois de retirar ou revogar:**
  - a vitrine para de mostrar a foto **na hora** (a leitura pública exige `public_key` e autorização ativa);
  - quem já copiou a URL pública consegue abri-la até o objeto ser apagado, normalmente em segundos, e depois disso até o fim do cache: `Cache-Control: public, max-age=600` (10 min) no objeto;
  - num CDN, também até a expiração ou a purga, que é **pendente** e depende do domínio público do R2;
  - URLs assinadas do original privado já emitidas valem até expirar (`MEDIA_SIGNED_URL_SECONDS`: 60 a 900 s, padrão 300).
- **Sem cópia extra no Next:** as fotos enviadas são exibidas sem o otimizador de imagem do Next (`unoptimized`), que guardaria cópias em `.next/cache/images` fora deste controle.

- **Texto livre:** a referência ao termo e o motivo da revogação ficam guardados para sempre, e o texto alternativo é público. Os três recusam "@" e sequências de 8 ou mais dígitos (telefone, CPF), no formulário e no serviço (`src/lib/personal-text.ts`). Isso reduz o risco, mas não garante nada: o formulário também pede para não escrever dados do cliente.
- **Limite dos gatilhos:** os gatilhos conferem a outra tabela sem travar a linha. A garantia completa vem junto com a trava da barbearia (`withStaffLock`), que toda gravação do aplicativo usa. Dois escritores simultâneos fora do aplicativo poderiam escapar da conferência. Reforço possível: `FOR SHARE` nos gatilhos, numa próxima migration.
- **Exceção ao `tenantDb`:** a limpeza (`src/server/media/cleanup.ts`) é uma operação da plataforma e percorre todas as barbearias com `getDb()`. Antes de apagar um objeto, ela confere que nenhuma linha viva ainda o referencia.

## 5. Armazenamento e configuração

Variáveis em `.env.example`; nenhuma com prefixo `NEXT_PUBLIC_`.

- **`MEDIA_STORAGE` ausente:** envio recusado ("armazenamento não configurado"); a vitrine continua funcionando com o que já é público.
- **`MEDIA_STORAGE=local`** (desenvolvimento e testes): pastas `private/` e `public/` dentro de `MEDIA_LOCAL_DIR`.
  - Público servido pela rota `/midia/<…>` do host da barbearia, só com chaves do prefixo dela.
  - Privado servido pela rota `/api/painel/midia/<media_id>?exp=…&sig=…`, com HMAC-SHA256 (`MEDIA_LOCAL_SIGNING_SECRET`) sobre barbearia, chave e validade. Só a assinatura autoriza, igual à URL assinada do R2. Uma URL de A apresentada em B falha, porque a barbearia faz parte da assinatura.
- **`MEDIA_STORAGE=r2`:** API S3 do R2 (`@aws-sdk/client-s3`).
  - URL pública: `R2_PUBLIC_BASE_URL/<chave>`.
  - Leitura privada: URL pré-assinada (`GetObject`, validade `MEDIA_SIGNED_URL_SECONDS`).
  - A credencial deve ser um token R2 com "Object Read & Write" **restrito aos dois buckets** do ambiente.
  - **Prova real no R2: pendente** (sem bucket de teste autorizado).

## 6. Pendências

- Prova no R2 de teste: presign, expiração, buckets separados, credencial restrita e CORS, se for preciso.
- Execução periódica da limpeza.
- Purga de CDN.
- Retenção do original privado após revogação: fica até o dono excluir (decisão de Jp). Prazo máximo e exclusão por pedido do cliente: Fase 2 (2.8) / A15.
- Backups: uma foto apagada continua nos backups até a rotação deles (A08/A15).
