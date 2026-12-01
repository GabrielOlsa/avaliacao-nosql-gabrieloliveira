import { HttpError } from './http-error';

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;

/** Converte page/limit da query string: page padrão 1, limit padrão 10, limit máximo 50.
 * A ordenação estável (createdAt + _id) é aplicada no serviço, junto com skip/limit.
 * skip/limit é suficiente aqui; paginação por cursor (ex.: _id > último visto) é preferível
 * em coleções grandes ou que mudam muito, pois o skip percorre todos os documentos pulados
 * e inserções entre páginas podem repetir ou pular itens.
 */
export function parsePagination(page?: unknown, limit?: unknown) {
  const parsedPage = parsePositiveInt(page, DEFAULT_PAGE, 'page');
  const parsedLimit = Math.min(parsePositiveInt(limit, DEFAULT_LIMIT, 'limit'), MAX_LIMIT);
  return { page: parsedPage, limit: parsedLimit, skip: (parsedPage - 1) * parsedLimit };
}

function parsePositiveInt(value: unknown, fallback: number, name: string): number {
  if (value === undefined || value === '') return fallback;
  if (typeof value !== 'string' || !/^\d+$/.test(value) || Number(value) < 1) {
    throw new HttpError(400, `${name} deve ser um inteiro maior ou igual a 1.`);
  }
  return Number(value);
}
