import { createClient } from '@/lib/supabase/server';

type SupabaseClient = ReturnType<typeof createClient>;
const verifiedWriteSchemaKeys = new Set<string>();
export const COST_SCHEMA_OUTDATED_MESSAGE = 'Database schema is outdated. Run latest SQL migration.';

type RecurringCostRow = {
  id: string;
  project_id: string;
  amount: number;
  currency?: 'CLP' | 'USD' | null;
  amount_usd?: number | null;
  exchange_rate?: number | null;
  description?: string | null;
  type?: string | null;
  file_url?: string | null;
  created_at?: string | null;
  is_recurring?: boolean | null;
  recurring_interval?: string | null;
  recurring_parent_id?: string | null;
  generated_for_month?: string | null;
  deleted_at?: string | null;
};

function isMissingColumnError(error: any, columnName: string) {
  const message = String(error?.message || '').toLowerCase();
  return message.includes(columnName.toLowerCase());
}

function isMissingMultiCurrencyColumnError(error: any) {
  return (
    isMissingColumnError(error, 'currency') ||
    isMissingColumnError(error, 'amount_usd') ||
    isMissingColumnError(error, 'exchange_rate')
  );
}

function getMissingColumns(error: any, columns: string[]) {
  return columns.filter((column) => isMissingColumnError(error, column));
}

function startOfMonth(date: Date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}

function addMonths(date: Date, months: number) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1));
}

function formatMonthKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

export function formatCostRow(row: any) {
  if (!row) {
    return row;
  }

  const legacyRow = row as { name?: string | null; category?: string | null };

  return {
    ...row,
    description: row.description ?? legacyRow.name ?? '',
    type: row.type ?? legacyRow.category ?? '',
    currency: row.currency === 'USD' ? 'USD' : 'CLP',
    amount_usd: row.amount_usd ?? null,
    exchange_rate: row.exchange_rate ?? null,
    file_url: row.file_url ?? null,
    is_recurring: Boolean(row.is_recurring),
    recurring_interval: row.recurring_interval ?? null,
    recurring_parent_id: row.recurring_parent_id ?? null,
    generated_for_month: row.generated_for_month ?? null,
    deleted_at: row.deleted_at ?? null,
  };
}

export async function verifyCostWriteSchema(
  supabase: SupabaseClient,
  columns: string[]
) {
  const uniqueColumns = Array.from(new Set(['id', ...columns]));
  const cacheKey = uniqueColumns.slice().sort().join(',');

  if (verifiedWriteSchemaKeys.has(cacheKey)) {
    return { ok: true as const };
  }

  const result = await supabase
    .from('costs')
    .select(uniqueColumns.join(','))
    .limit(1);

  if (!result.error) {
    verifiedWriteSchemaKeys.add(cacheKey);
    return { ok: true as const };
  }

  const missingColumns = getMissingColumns(result.error, uniqueColumns);
  if (missingColumns.length > 0) {
    console.error('Costs schema check failed:', {
      missingColumns,
      error: result.error,
    });

    return {
      ok: false as const,
      error: COST_SCHEMA_OUTDATED_MESSAGE,
      missingColumns,
    };
  }

  throw result.error;
}

export async function listCosts(
  supabase: SupabaseClient,
  scope: 'active' | 'deleted' | 'all' = 'active'
) {
  let query = supabase
    .from('costs')
    .select('id, project_id, description, amount, currency, amount_usd, exchange_rate, type, file_url, created_at, is_recurring, recurring_interval, recurring_parent_id, generated_for_month, deleted_at');

  if (scope === 'active') {
    query = query.is('deleted_at', null);
  }

  if (scope === 'deleted') {
    query = query.not('deleted_at', 'is', null);
  }

  const result = await query.order('created_at', { ascending: false });

  if (
    !result.error ||
    (!isMissingColumnError(result.error, 'deleted_at') && !isMissingMultiCurrencyColumnError(result.error))
  ) {
    return result;
  }

  return supabase
    .from('costs')
    .select('id, project_id, description, amount, type, file_url, created_at, is_recurring, recurring_interval, recurring_parent_id, generated_for_month, deleted_at')
    .order('created_at', { ascending: false });
}

export async function ensureRecurringMonthlyCosts(supabase: SupabaseClient) {
  let query = supabase
    .from('costs')
    .select('id, project_id, description, amount, currency, amount_usd, exchange_rate, type, file_url, created_at, is_recurring, recurring_interval, recurring_parent_id, generated_for_month, deleted_at')
    .is('deleted_at', null);

  let { data: costs, error }: { data: RecurringCostRow[] | null; error: any } = await query;

  if (error) {
    if (
      isMissingColumnError(error, 'is_recurring') ||
      isMissingColumnError(error, 'recurring_interval') ||
      isMissingColumnError(error, 'recurring_parent_id') ||
      isMissingColumnError(error, 'generated_for_month')
    ) {
      return;
    }

    if (isMissingColumnError(error, 'deleted_at') || isMissingMultiCurrencyColumnError(error)) {
      const fallbackResult = await supabase
        .from('costs')
        .select('id, project_id, description, amount, type, file_url, created_at, is_recurring, recurring_interval, recurring_parent_id, generated_for_month');

      if (fallbackResult.error) {
        throw fallbackResult.error;
      }

      costs = (fallbackResult.data || []) as RecurringCostRow[];
      error = null;
    }

    if (error) {
      throw error;
    }
  }

  const recurringTemplates = (costs || []).filter(
    (cost: RecurringCostRow) =>
      cost.is_recurring &&
      cost.recurring_interval === 'monthly' &&
      !cost.recurring_parent_id
  );

  if (recurringTemplates.length === 0) {
    return;
  }

  const existingMonths = new Set(
    (costs || [])
      .filter((cost: RecurringCostRow) => cost.recurring_parent_id && cost.generated_for_month)
      .map((cost: RecurringCostRow) => `${cost.recurring_parent_id}:${cost.generated_for_month}`)
  );

  const currentMonth = startOfMonth(new Date());
  const rowsToInsert = recurringTemplates.flatMap((template: RecurringCostRow) => {
    const anchorDate = template.created_at ? new Date(template.created_at) : new Date();
    const anchorMonth = startOfMonth(anchorDate);
    const pendingRows: Array<Record<string, unknown>> = [];

    for (
      let month = addMonths(anchorMonth, 1);
      month <= currentMonth;
      month = addMonths(month, 1)
    ) {
      const monthKey = formatMonthKey(month);
      const dedupeKey = `${template.id}:${monthKey}`;

      if (existingMonths.has(dedupeKey)) {
        continue;
      }

      pendingRows.push({
        project_id: template.project_id,
        amount: template.amount,
        currency: template.currency === 'USD' ? 'USD' : 'CLP',
        amount_usd: template.amount_usd ?? null,
        exchange_rate: template.exchange_rate ?? null,
        description: template.description ?? '',
        type: template.type ?? null,
        file_url: template.file_url ?? null,
        is_recurring: false,
        recurring_interval: null,
        recurring_parent_id: template.id,
        generated_for_month: monthKey,
      });

      existingMonths.add(dedupeKey);
    }

    return pendingRows;
  });

  if (rowsToInsert.length === 0) {
    return;
  }

  const { error: insertError } = await supabase
    .from('costs')
    .insert(rowsToInsert);

  if (insertError) {
    throw insertError;
  }
}
