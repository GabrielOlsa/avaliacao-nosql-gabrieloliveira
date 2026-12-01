import mongoose, { FilterQuery, UpdateQuery } from 'mongoose';
import { Category } from '../models/category.model';
import { Product } from '../models/product.model';
import { HttpError } from '../utils/http-error';
import { parsePagination } from '../utils/pagination';
import { buildProductFilter } from '../utils/query-builders';

// Campos que o cliente pode enviar; qualquer outro campo (ex.: _id, createdAt) é ignorado.
const REQUIRED_FIELDS = ['nome', 'preco', 'estoque', 'categoriaId'] as const;
const CREATE_FIELDS = ['nome', 'descricao', 'preco', 'estoque', 'ativo', 'categoriaId', 'tags'] as const;
const UPDATE_SET_FIELDS = ['nome', 'descricao', 'preco', 'ativo', 'categoriaId', 'tags'] as const;

// TODO 2 (concluído): criação e consulta por ID.
export async function createProduct(data: Record<string, unknown>) {
  assertPayload(data);
  const missing = REQUIRED_FIELDS.filter((field) => data[field] === undefined || data[field] === null || data[field] === '');
  if (missing.length > 0) throw new HttpError(400, `Campos obrigatórios ausentes: ${missing.join(', ')}.`);
  await assertCategoryExists(data.categoriaId);

  try {
    return await Product.create(pickAllowed(data, CREATE_FIELDS));
  } catch (err) {
    throw toHttpError(err);
  }
}
export async function getProductById(id: string) {
  assertObjectId(id, 'id');
  const product = await Product.findById(id);
  if (!product) throw new HttpError(404, 'Produto não encontrado.');
  return product;
}

// TODO 3 (concluído): filtro com parâmetros permitidos, implementado em utils/query-builders.ts.
export { buildProductFilter };

// TODO 4 (concluído): update com $set e $inc (quando estoqueDelta for informado).
export async function updateProduct(id: string, data: Record<string, unknown>) {
  assertObjectId(id, 'id');
  assertPayload(data);

  const update: UpdateQuery<unknown> = {};
  const filter: FilterQuery<unknown> = { _id: id };

  const fieldsToSet = pickAllowed(data, UPDATE_SET_FIELDS);
  if (Object.keys(fieldsToSet).length > 0) update.$set = fieldsToSet;
  if (fieldsToSet.categoriaId !== undefined) await assertCategoryExists(fieldsToSet.categoriaId);

  if (data.estoqueDelta !== undefined) {
    const delta = data.estoqueDelta;
    if (typeof delta !== 'number' || !Number.isInteger(delta)) {
      throw new HttpError(400, 'estoqueDelta deve ser um número inteiro.');
    }
    update.$inc = { estoque: delta };
    // Só atualiza se houver estoque suficiente: o estoque nunca fica negativo.
    if (delta < 0) filter.estoque = { $gte: -delta };
  }

  if (!update.$set && !update.$inc) throw new HttpError(400, 'Nenhum campo permitido para atualização.');

  let product;
  try {
    product = await Product.findOneAndUpdate(filter, update, { new: true, runValidators: true });
  } catch (err) {
    throw toHttpError(err);
  }
  if (!product) {
    if (await Product.exists({ _id: id })) {
      throw new HttpError(400, 'Estoque insuficiente: o estoque não pode ficar negativo.');
    }
    throw new HttpError(404, 'Produto não encontrado.');
  }
  return product;
}
// Exclusão lógica: desativa o produto (ativo=false) e preserva o documento para histórico.
export async function deleteProduct(id: string) {
  assertObjectId(id, 'id');
  const product = await Product.findByIdAndUpdate(id, { $set: { ativo: false } }, { new: true });
  if (!product) throw new HttpError(404, 'Produto não encontrado.');
  return product;
}

// TODO 5 (concluído): paginação, limit máximo 50 e ordenação estável.
export async function listProducts(query: Record<string, unknown>) {
  const filter = buildProductFilter(query);
  const { page, limit, skip } = parsePagination(query.page, query.limit);
  const [items, total] = await Promise.all([
    Product.find(filter).sort({ createdAt: 1, _id: 1 }).skip(skip).limit(limit),
    Product.countDocuments(filter),
  ]);
  return { items, page, limit, total, totalPages: Math.ceil(total / limit) };
}

// TODO 6 (concluído): estoque por categoria com Aggregation Framework.
export async function stockByCategory() {
  return Product.aggregate([
    { $match: { ativo: true } },
    {
      $group: {
        _id: '$categoriaId',
        quantidadeProdutosAtivos: { $sum: 1 },
        totalUnidadesEstoque: { $sum: '$estoque' },
        valorTotalEstoque: { $sum: { $multiply: ['$preco', '$estoque'] } },
      },
    },
    { $lookup: { from: Category.collection.name, localField: '_id', foreignField: '_id', as: 'categoria' } },
    { $unwind: '$categoria' },
    {
      $project: {
        _id: 0,
        categoriaId: '$_id',
        categoria: '$categoria.nome',
        quantidadeProdutosAtivos: 1,
        totalUnidadesEstoque: 1,
        valorTotalEstoque: { $round: ['$valorTotalEstoque', 2] },
      },
    },
    { $sort: { valorTotalEstoque: -1 } },
  ]);
}

function assertPayload(data: unknown): asserts data is Record<string, unknown> {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    throw new HttpError(400, 'O corpo da requisição deve ser um objeto JSON.');
  }
}

function assertObjectId(value: unknown, field: string): asserts value is string {
  if (typeof value !== 'string' || !mongoose.isObjectIdOrHexString(value)) {
    throw new HttpError(400, `${field} não é um ObjectId válido.`);
  }
}

async function assertCategoryExists(categoriaId: unknown) {
  assertObjectId(categoriaId, 'categoriaId');
  if (!(await Category.exists({ _id: categoriaId }))) throw new HttpError(400, 'categoriaId não corresponde a uma categoria existente.');
}

function pickAllowed(data: Record<string, unknown>, fields: readonly string[]) {
  const result: Record<string, unknown> = {};
  for (const field of fields) if (data[field] !== undefined) result[field] = data[field];
  return result;
}

// Erros de validação/conversão do Mongoose viram HTTP 400 (sem stack trace).
function toHttpError(err: unknown) {
  if (err instanceof mongoose.Error.ValidationError) {
    return new HttpError(400, Object.values(err.errors).map((e) => e.message).join(' '));
  }
  if (err instanceof mongoose.Error.CastError) return new HttpError(400, `Valor inválido para ${err.path}.`);
  return err;
}
