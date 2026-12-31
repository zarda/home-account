import { Timestamp } from '@angular/fire/firestore';
import { Transaction, TransactionFilters } from '../../models';
import { QueryOptions } from '../services/firestore.service';
import { fuzzyQueryMatches } from './fuzzy-match.utils';
import { endOfDay } from './transaction-date.utils';

/**
 * Below this length the fuzzy pass adds nothing over the exact substring
 * test (short tokens get no edit budget), so skip it entirely.
 */
const MIN_FUZZY_QUERY_LENGTH = 3;

/**
 * Server-side filter conditions shared by the live list query and the
 * windowed page queries. Keep both paths building identical constraints so
 * they hit the same composite indexes.
 */
export function buildTransactionWhere(
  filters?: TransactionFilters
): NonNullable<QueryOptions['where']> | undefined {
  if (!filters) return undefined;

  const whereConditions: NonNullable<QueryOptions['where']> = [];

  if (filters.type) {
    whereConditions.push({ field: 'type', op: '==', value: filters.type });
  }

  if (filters.categoryId) {
    whereConditions.push({ field: 'categoryId', op: '==', value: filters.categoryId });
  }

  if (filters.startDate) {
    whereConditions.push({
      field: 'date',
      op: '>=',
      value: Timestamp.fromDate(filters.startDate)
    });
  }

  if (filters.endDate) {
    whereConditions.push({
      field: 'date',
      op: '<=',
      value: Timestamp.fromDate(endOfDay(filters.endDate))
    });
  }

  if (filters.currency) {
    whereConditions.push({ field: 'currency', op: '==', value: filters.currency });
  }

  if (filters.goalId) {
    whereConditions.push({ field: 'goalId', op: '==', value: filters.goalId });
  }

  if (filters.country) {
    whereConditions.push({ field: 'location.country', op: '==', value: filters.country });
  }

  return whereConditions.length > 0 ? whereConditions : undefined;
}

/**
 * Whether dates are all that `filters` sets: a start, an end or both, and no other key with anything
 * in it. A key holding nothing (null, an empty search, an empty tag list) is not set, as the
 * transactions page reads it when it asks whether any filter is set; a zero amount is set. The
 * filters panel opens on this month, which it wrote and no reader chose, so a set of dates alone is
 * what the page tells apart from a filter when it says what it dropped to reach a row. The window is
 * not compared with today's month: a page left open over the 1st still holds last month's.
 */
export function onlyDatesSet(filters: TransactionFilters): boolean {
  const set = Object.entries(filters)
    .filter(([, value]) => value != null && value !== '' && !(Array.isArray(value) && value.length === 0))
    .map(([key]) => key);
  return set.length > 0 && set.every(key => key === 'startDate' || key === 'endDate');
}

/**
 * Whether `filters` sets anything only the client applies (`applyClientTransactionFilters`): an
 * amount, a tag or a search. A zero amount is set; an empty search or tag list is not.
 */
export function hasClientOnlyFilter(filters: TransactionFilters): boolean {
  return (
    typeof filters.minAmount === 'number' ||
    typeof filters.maxAmount === 'number' ||
    !!filters.searchQuery ||
    !!filters.tags?.length
  );
}

type WhereClause = NonNullable<QueryOptions['where']>[number];

/**
 * Whether the server count under `filters` holds `row`: every clause `buildTransactionWhere` sends,
 * read on the row as Firestore reads it, so the query and this cannot drift apart. The filters the
 * query leaves to the client (amounts, tags, search) are not read, since the count never applies
 * them; under any of them the header counts the listed rows instead. A clause whose op is not read
 * here holds no row, so such a row is left in the count, as the server and every other tab count it
 * until its delete is made.
 */
export function matchesTransactionWhere(row: Transaction, filters: TransactionFilters): boolean {
  return matchesWhereClauses(row, buildTransactionWhere(filters) ?? []);
}

/**
 * Whether `row` holds every one of `clauses`, each read as `holdsClause` reads it. Every clause holds
 * the row when there are none; a clause whose op is not read holds no row.
 */
export function matchesWhereClauses(row: Transaction, clauses: readonly WhereClause[]): boolean {
  return clauses.every(clause => holdsClause(row, clause));
}

/**
 * One clause on one row. `==` is strict equality; `>=` and `<=` compare Timestamps by seconds and then
 * nanoseconds and, as Firestore's own range does, hold no row whose field is absent or of another type.
 */
function holdsClause(row: Transaction, clause: WhereClause): boolean {
  const value = fieldOf(row, clause.field);
  switch (clause.op) {
    case '==':
      return value === clause.value;
    case '>=':
    case '<=': {
      if (!(value instanceof Timestamp) || !(clause.value instanceof Timestamp)) return false;
      const order = value.seconds - clause.value.seconds || value.nanoseconds - clause.value.nanoseconds;
      return clause.op === '>=' ? order >= 0 : order <= 0;
    }
    default:
      return false;
  }
}

/** A row's field by the clause's path, a dotted one reading inside a map, as Firestore addresses it. */
function fieldOf(row: Transaction, path: string): unknown {
  let held: unknown = row;
  for (const key of path.split('.')) {
    held = held !== null && typeof held === 'object' ? (held as Record<string, unknown>)[key] : undefined;
  }
  return held;
}

/** Cross-field data the search needs but a Transaction row doesn't carry. */
export interface ClientFilterContext {
  categoryNames?: Map<string, string>;
}

/** Every text the search query is tested against for one transaction. */
function searchableFields(t: Transaction, context?: ClientFilterContext): string[] {
  const fields = [t.description];
  if (t.note) fields.push(t.note);
  if (t.tags) fields.push(...t.tags);
  if (t.location?.name) fields.push(t.location.name);
  const categoryName = context?.categoryNames?.get(t.categoryId);
  if (categoryName) fields.push(categoryName);
  return fields;
}

/**
 * Filters Firestore cannot express on this query (amount range would need a
 * second inequality field; search is substring matching). Applied after fetch.
 *
 * Tags are among them: `array-contains` cannot require every selected tag at
 * once, and each pairing with the equality filters would need a composite index
 * of its own.
 *
 * The search's typo pass runs only when the exact pass found nothing, so exact
 * matches are never diluted and keep their server date order. It is read per
 * loaded window, so a later window's exact match replaces fuzzy-only rows, a
 * brief swap that is accepted.
 */
export function applyClientTransactionFilters(
  transactions: Transaction[],
  filters?: TransactionFilters,
  context?: ClientFilterContext
): Transaction[] {
  let result = transactions;

  if (typeof filters?.minAmount === 'number') {
    result = result.filter(t => t.amount >= filters.minAmount!);
  }

  if (typeof filters?.maxAmount === 'number') {
    result = result.filter(t => t.amount <= filters.maxAmount!);
  }

  if (filters?.tags?.length) {
    result = result.filter(t => filters.tags!.every(tag => t.tags?.includes(tag)));
  }

  if (filters?.searchQuery) {
    const query = filters.searchQuery.toLowerCase();
    const beforeSearch = result;
    result = beforeSearch.filter(t =>
      searchableFields(t, context).some(f => f.toLowerCase().includes(query))
    );

    if (result.length === 0 && query.trim().length >= MIN_FUZZY_QUERY_LENGTH) {
      result = beforeSearch.filter(t =>
        fuzzyQueryMatches(query, searchableFields(t, context).join(' '))
      );
    }
  }

  return result;
}
