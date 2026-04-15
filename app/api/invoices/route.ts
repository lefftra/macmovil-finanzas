import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

type InvoicePayload = {
  project_id: string;
  amount: number;
  status: string;
  description?: string;
  issued_at?: string | null;
  due_date: string;
};

function formatInvoiceRow(row: any) {
  if (!row) {
    return row;
  }

  return {
    ...row,
    issued_at: row.issued_at ?? row.issue_date ?? null,
  };
}

function isMissingColumnError(error: any, columnName: string) {
  const message = String(error?.message || '').toLowerCase();
  return message.includes(columnName.toLowerCase());
}

async function listInvoices(supabase: ReturnType<typeof createClient>) {
  return listInvoicesByScope(supabase, 'active');
}

async function listInvoicesByScope(
  supabase: ReturnType<typeof createClient>,
  scope: 'active' | 'deleted' | 'all'
) {
  const buildQuery = (useIssuedAt: boolean, includeDeletedFilter: boolean) => {
    let query = supabase
      .from('invoices')
      .select('*');

    if (includeDeletedFilter) {
      if (scope === 'deleted') {
        query = query.not('deleted_at', 'is', null);
      } else if (scope === 'active') {
        query = query.is('deleted_at', null);
      }
    }

    return query.order(useIssuedAt ? 'issued_at' : 'issue_date', { ascending: false });
  };

  const issuedAtResult = await buildQuery(true, true);

  if (!issuedAtResult.error) {
    return issuedAtResult;
  }

  if (isMissingColumnError(issuedAtResult.error, 'deleted_at')) {
    const fallbackResult = await buildQuery(true, false);

    if (!fallbackResult.error || !isMissingColumnError(fallbackResult.error, 'issued_at')) {
      return fallbackResult;
    }

    return supabase
      .from('invoices')
      .select('*')
      .order('issue_date', { ascending: false });
  }

  if (!isMissingColumnError(issuedAtResult.error, 'issued_at')) {
    return issuedAtResult;
  }

  return buildQuery(false, true);
}

async function createInvoice(
  supabase: ReturnType<typeof createClient>,
  payload: InvoicePayload
) {
  const issuedAtPayload = {
    project_id: payload.project_id,
    amount: payload.amount,
    status: payload.status,
    description: payload.description,
    issued_at: payload.issued_at,
    due_date: payload.due_date,
  };

  const result = await supabase
    .from('invoices')
    .insert([issuedAtPayload])
    .select()
    .single();

  if (!result.error || !isMissingColumnError(result.error, 'issued_at')) {
    return result;
  }

  const legacyPayload = {
    project_id: payload.project_id,
    amount: payload.amount,
    status: payload.status,
    description: payload.description,
    issue_date: payload.issued_at,
    due_date: payload.due_date,
  };

  return supabase
    .from('invoices')
    .insert([legacyPayload])
    .select()
    .single();
}

export async function GET(request: Request) {
  try {
    const supabase = createClient();
    const { searchParams } = new URL(request.url);
    const requestedScope = searchParams.get('scope');
    const scope =
      requestedScope === 'deleted' || requestedScope === 'all'
        ? requestedScope
        : 'active';
    const { data: invoices, error } = await listInvoicesByScope(supabase, scope);

    if (error) {
      console.error("Supabase GET Invoices Error:", error);
      return NextResponse.json({ error: 'Failed to load invoices' }, { status: 500 });
    }

    return NextResponse.json(
      { invoices: (invoices || []).map(formatInvoiceRow) },
      { status: 200 }
    );
  } catch (error: any) {
    console.error("GET Invoices Exception:", error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();

    if (!body.project_id || body.amount === undefined || body.amount === null || !body.due_date) {
      return NextResponse.json(
        { error: 'Missing required fields' },
        { status: 400 }
      );
    }

    const amount = Number(body.amount);
    if (Number.isNaN(amount)) {
      return NextResponse.json(
        { error: 'Amount must be a valid number' },
        { status: 400 }
      );
    }

    const supabase = createClient();

    const newInvoice: InvoicePayload = {
      project_id: body.project_id,
      amount,
      status: body.status || 'pending',
      description: body.description?.trim() || undefined,
      issued_at: body.issued_at || new Date().toISOString().split('T')[0],
      due_date: body.due_date
    };

    const { data, error } = await createInvoice(supabase, newInvoice);

    if (error) {
      console.error("Supabase POST Invoice Error:", error);
      return NextResponse.json({ error: error.message || 'Failed to create invoice' }, { status: 500 });
    }

    return NextResponse.json({ invoice: formatInvoiceRow(data) }, { status: 201 });
  } catch (error: any) {
    console.error("POST Invoice Exception:", error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
