import { FilterQuery } from 'mongoose';
import { HttpError } from './http-error';

const MAX_TERM_LENGTH = 50;

/** Constrói o filtro explicitamente a partir das query strings permitidas.
 * Igualdade (ativo), comparação (estoqueMax), intervalo (precoMin/precoMax), regex escapada (termo),
 * $and/$or (modo) e $exists (somenteComDescricao). Outros parâmetros são ignorados.
 * NUNCA use Model.find(req.query) ou Model.find(req.body), nem aceite operadores arbitrários.
 */
export function buildProductFilter(query: Record<string, unknown>): FilterQuery<unknown> {
  const conditions: FilterQuery<unknown>[] = [];

  const ativo = readString(query, 'ativo');
  if (ativo !== undefined) conditions.push({ ativo: parseBoolean(ativo, 'ativo') });

  const estoqueMax = readString(query, 'estoqueMax');
  if (estoqueMax !== undefined) conditions.push({ estoque: { $lte: parseNumber(estoqueMax, 'estoqueMax') } });

  const precoMin = readString(query, 'precoMin');
  const precoMax = readString(query, 'precoMax');
  if (precoMin !== undefined || precoMax !== undefined) {
    const preco: Record<string, number> = {};
    if (precoMin !== undefined) preco.$gte = parseNumber(precoMin, 'precoMin');
    if (precoMax !== undefined) preco.$lte = parseNumber(precoMax, 'precoMax');
    conditions.push({ preco });
  }

  const termo = readString(query, 'termo')?.trim();
  if (termo) {
    if (termo.length > MAX_TERM_LENGTH) {
      throw new HttpError(400, `termo deve ter no máximo ${MAX_TERM_LENGTH} caracteres.`);
    }
    conditions.push({ nome: { $regex: escapeRegex(termo), $options: 'i' } });
  }

  const somenteComDescricao = readString(query, 'somenteComDescricao');
  if (somenteComDescricao !== undefined) {
    conditions.push({ descricao: { $exists: parseBoolean(somenteComDescricao, 'somenteComDescricao') } });
  }

  const modo = readString(query, 'modo');
  if (modo !== undefined && modo !== 'e' && modo !== 'ou') {
    throw new HttpError(400, 'modo deve ser "e" ou "ou".');
  }

  if (conditions.length === 0) return {};
  return modo === 'ou' ? { $or: conditions } : { $and: conditions };
}

// Aceita somente string: objetos como ativo[$ne]=true (operadores injetados) são recusados.
function readString(query: Record<string, unknown>, key: string): string | undefined {
  const value = query[key];
  if (value === undefined) return undefined;
  if (typeof value !== 'string') throw new HttpError(400, `Parâmetro ${key} inválido.`);
  return value;
}

function parseBoolean(value: string, key: string): boolean {
  if (value === 'true') return true;
  if (value === 'false') return false;
  throw new HttpError(400, `${key} deve ser true ou false.`);
}

function parseNumber(value: string, key: string): number {
  const number = Number(value);
  if (value.trim() === '' || !Number.isFinite(number)) throw new HttpError(400, `${key} deve ser numérico.`);
  return number;
}

// Escapa caracteres especiais para a regex buscar o texto literal.
function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
