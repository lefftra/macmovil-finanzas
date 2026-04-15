import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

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

async function softDeleteInvoice(
  supabase: ReturnType<typeof createClient>,
  id: string
) {
  const deletedAt = new Date().toISOString();

  return supabase
    .from('invoices')
    .update({ deleted_at: deletedAt })
    .eq('id', id)
    .is('deleted_at', null)
    .select('id')
    .maybeSingle();
}

async function restoreInvoice(
  supabase: ReturnType<typeof createClient>,
  id: string
) {
  return supabase
    .from('invoices')
    .update({ deleted_at: null })
    .eq('id', id)
    .not('deleted_at', 'is', null)
    .select()
    .maybeSingle();
}

async function updateInvoice(
  supabase: ReturnType<typeof createClient>,
  id: string,
  body: any
) {
  const issuedAtPayload = {
    project_id: body.project_id,
    amount: Number(body.amount),
    status: body.status,
    description: body.description?.trim() || null,
    issued_at: body.issued_at || null,
    due_date: body.due_date,
  };

  const result = await supabase
    .from('invoices')
    .update(issuedAtPayload)
    .eq('id', id)
    .select()
    .single();

  if (!result.error || !isMissingColumnError(result.error, 'issued_at')) {
    return result;
  }

  const legacyPayload = {
    project_id: body.project_id,
    amount: Number(body.amount),
    status: body.status,
    description: body.description?.trim() || null,
    issue_date: body.issued_at || null,
    due_date: body.due_date,
  };

  return supabase
    .from('invoices')
    .update(legacyPayload)
    .eq('id', id)
    .select()
    .single();
}

export async function PUT(request: Request, { params }: { params: { id: string } }) {
  try {
    const body = await request.json();
    if (!body.project_id || body.amount === undefined || body.amount === null || !body.due_date) {
      return NextResponse.json(
        { error: 'Missing required fields' },
        { status: 400 }
      );
    }

    if (Number.isNaN(Number(body.amount))) {
      return NextResponse.json(
        { error: 'Amount must be a valid number' },
        { status: 400 }
      );
    }

    const supabase = createClient();

    const { data, error } = await updateInvoice(supabase, params.id, body);

    if (error) {
      console.error("Supabase PUT Invoice Error:", error);
      return NextResponse.json({ error: 'Failed to update invoice' }, { status: 500 });
    }
    
    if (!data) {
      return NextResponse.json({ error: 'Invoice not found' }, { status: 404 });
    }

    return NextResponse.json({ invoice: formatInvoiceRow(data) }, { status: 200 });
  } catch (error: any) {
    console.error("PUT Invoice Exception:", error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function DELETE(_request: Request, { params }: { params: { id: string } }) {
  try {
    const supabase = createClient();
    const { data, error } = await softDeleteInvoice(supabase, params.id);

    if (error) {
      console.error("Supabase DELETE Invoice Error:", error);
      return NextResponse.json({ error: 'Failed to delete invoice' }, { status: 500 });
    }

    if (!data) {
      return NextResponse.json({ error: 'Invoice not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error: any) {
    console.error("DELETE Invoice Exception:", error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function PATCH(_request: Request, { params }: { params: { id: string } }) {
  try {
    const supabase = createClient();
    const { data, error } = await restoreInvoice(supabase, params.id);

    if (error) {
      console.error("Supabase PATCH Invoice Error:", error);
      return NextResponse.json({ error: 'Failed to restore invoice' }, { status: 500 });
    }

    if (!data) {
      return NextResponse.json({ error: 'Invoice not found' }, { status: 404 });
    }

    return NextResponse.json({ invoice: formatInvoiceRow(data) }, { status: 200 });
  } catch (error: any) {
    console.error("PATCH Invoice Exception:", error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
