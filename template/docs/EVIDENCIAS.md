# Evidências do estudante

Nome: Gabriel Oliveira
Turma: 3º semestre – DSM
Data: 30/11/2026

Ambiente: MongoDB local (`mongodb://127.0.0.1:27017/avaliacao_nosql_dsm`), seed com 4 categorias e 16 produtos.
Health check: `GET /api/health` → HTTP 200 `{"status":"ok","database":true}`.

## 1. API e CRUD
- POST: `POST /api/products` com o JSON do guia (Monitor 24, categoria Periféricos) → HTTP 201, documento com `_id`, `createdAt` e `updatedAt`.
  Recusas (HTTP 400): preço negativo, estoque fracionado, campos obrigatórios ausentes, `categoriaId` inválido e `categoriaId` de categoria inexistente.
- GET por ID: `GET /api/products/:id` → HTTP 200 com o documento; ID inválido (`/123`) → HTTP 400; ID inexistente → HTTP 404.
- PATCH: `{"preco": 950, "estoqueDelta": -2, "descricao": "Monitor atualizado"}` → HTTP 200, preço 899.9 → 950 (`$set`), estoque 10 → 8 (`$inc`).
  `estoqueDelta: -100` → HTTP 400 (estoque não fica negativo); preço negativo → HTTP 400; corpo sem campo permitido → HTTP 400.
- DELETE: `DELETE /api/products/:id` → HTTP 200, produto desativado (`ativo: false`), documento preservado; ID inexistente → HTTP 404.
- GET lista: `GET /api/products` → HTTP 200 com `items`, `page`, `limit`, `total`, `totalPages`.

## 2. Operadores
- Igualdade: `?ativo=true` → `{ ativo: true }` → 12 produtos.
- Comparação/intervalo: `?estoqueMax=10` → `{ estoque: { $lte: 10 } }` → 10 produtos; `?precoMin=100&precoMax=500` → `{ preco: { $gte: 100, $lte: 500 } }` → 6 produtos.
- Regex: `?termo=usb` → `{ nome: { $regex: "usb", $options: "i" } }` → 2 produtos (Headset USB, Microfone USB). O termo é limitado a 50 caracteres e escapado: `?termo=.*` busca o texto literal ".*" (0 resultados).
- Operadores lógicos: `?ativo=true&precoMin=100` → `$and` → 9 produtos; `?ativo=true&precoMin=100&modo=ou` → `$or` → 16 produtos.
- $exists: `?somenteComDescricao=true` → `{ descricao: { $exists: true } }` → 17 produtos (todos têm descrição); `?somenteComDescricao=false` → 0.
- Entradas recusadas (HTTP 400): `?ativo[$ne]=true` (operador injetado), `?precoMin=abc`, `?modo=xor`.

## 3. Paginação e aggregation
- Parâmetros de paginação testados: `?page=1&limit=5` → 5 itens, total 17, totalPages 4; `?page=2&limit=5` → próximos 5 itens; `?limit=100` → limit ajustado para 50; `?page=0` → HTTP 400. Padrões: page 1, limit 10. Ordenação estável por `createdAt` e `_id`.
- Resultado do relatório por categoria (`GET /api/reports/stock-by-category`, pipeline `$match` → `$group` com `$multiply` → `$lookup` → `$unwind` → `$project` → `$sort`):

| Categoria | Produtos ativos | Unidades em estoque | Valor total em estoque |
|---|---|---|---|
| Informática | 3 | 16 | 66500 |
| Armazenamento | 3 | 91 | 18380 |
| Periféricos | 3 | 62 | 14959 |
| Áudio | 3 | 46 | 6947.5 |

Conferência (Informática): 4200×8 + 3100×5 + 5800×3 = 66500. O Monitor 24 criado no teste não entra no relatório porque foi desativado.

## 4. Segurança e monitoramento
- Como as credenciais são protegidas: a URI fica no `.env` (lido em `src/config/env.ts`), que está no `.gitignore` e não é versionado; `src/config/database.ts` não exibe a URI nos logs; `src/middleware/error-handler.ts` não devolve stack trace, URI ou senha. O usuário do MongoDB deve ter privilégio mínimo (ex.: role `readWrite` somente no banco `avaliacao_nosql_dsm`); no ambiente local de teste o MongoDB roda sem autenticação.
- Validações/filtros permitidos: validações no schema (`src/models/product.model.ts`: preço ≥ 0, estoque inteiro ≥ 0, nome com trim e 2–100 caracteres, `categoriaId` obrigatório com ref para Category); o serviço valida ObjectId, campos obrigatórios e existência da categoria, e grava apenas campos permitidos. Os filtros (`src/utils/query-builders.ts`) leem somente `ativo`, `estoqueMax`, `precoMin`, `precoMax`, `termo`, `modo` e `somenteComDescricao`, aceitam apenas valores string convertidos para o tipo correto e nunca repassam `req.query` ao MongoDB.
- Explain: `db.products.find({ ativo: true, preco: { $gte: 100, $lte: 1000 } }).explain("executionStats")` → executionTimeMillis: 5 (nReturned: 6)
- Explain: totalDocsExamined / totalKeysExamined: 17 / 0 — estágio `COLLSCAN` (varredura da coleção), pois o índice `{ categoriaId: 1, ativo: 1 }` começa por `categoriaId` e não atende essa consulta.
  Comparação com consulta que usa o índice: `find({ categoriaId: <Periféricos>, ativo: true })` → `IXSCAN` + `FETCH`, totalKeysExamined 3, totalDocsExamined 3, nReturned 3.
  Um índice adequado reduz o trabalho porque o MongoDB percorre apenas as chaves que satisfazem o filtro, em vez de ler todos os documentos da coleção.

## 5. Backup e restauração
- Comando de backup: `mongodump --uri="mongodb://127.0.0.1:27017/avaliacao_nosql_dsm" --out="./backup"` → products (17 documentos) e categories (4 documentos). A pasta `backup/` está no `.gitignore`.
- Comando de restauração: `mongorestore --uri="mongodb://127.0.0.1:27017/avaliacao_nosql_dsm_restore" ./backup/avaliacao_nosql_dsm` → "21 document(s) restored successfully. 0 document(s) failed to restore."
- Como confirmou a restauração: no mongosh, conectado a `avaliacao_nosql_dsm_restore`: coleções `categories` e `products`; `db.products.countDocuments()` = 17 e `db.categories.countDocuments()` = 4 (iguais à origem); índice `{ categoriaId: 1, ativo: 1 }` também restaurado.
