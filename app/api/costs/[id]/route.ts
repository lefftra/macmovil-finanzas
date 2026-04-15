import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import {
  COST_SCHEMA_OUTDATED_MESSAGE,
  formatCostRow,
  verifyCostWriteSchema,
} from '@/lib/costs';

function isMissingColumnError(error: any, columnName: string) {
  const message = String(error?.message || '').toLowerCase();
  return message.includes(columnName.toLowerCase());
}

function getStoragePathFromFileUrl(fileUrl?: string | null) {
  if (!fileUrl) {
    return null;
  }

  const bucketPathMarker = '/storage/v1/object/public/expenses/';
  const markerIndex = fileUrl.indexOf(bucketPathMarker);
  if (markerIndex === -1) {
    return null;
  }

  return decodeURIComponent(fileUrl.slice(markerIndex + bucketPathMarker.length));
}

function normalizeCostAmounts(body: any) {
  const currency = body.currency === 'USD' ? 'USD' : 'CLP';

  if (currency === 'USD') {
    const amountUsd = Number(body.amount_usd ?? body.amount);
    const exchangeRate = Number(body.exchange_rate);

    if (!Number.isFinite(amountUsd) || amountUsd <= 0) {
      throw new Error('El monto en USD debe ser válido.');
    }

    if (!Number.isFinite(exchangeRate) || exchangeRate <= 0) {
      throw new Error('El tipo de cambio debe ser válido.');
    }

    return {
      currency,
      amount: Math.round(amountUsd * exchangeRate),
      amount_usd: amountUsd,
      exchange_rate: exchangeRate,
    };
  }

  const amount = Number(body.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('El monto en CLP debe ser válido.');
  }

  return {
    currency,
    amount: Math.round(amount),
    amount_usd: null,
    exchange_rate: null,
  };
}

export async function PUT(request: Request, { params }: { params: { id: string } }) {
  try {
    const body = await request.json();
    const supabase = createClient();
    const costId = params?.id;

    if (!costId) {
      return NextResponse.json({ error: 'Missing cost id' }, { status: 400 });
    }

    const schemaCheck = await verifyCostWriteSchema(supabase, [
      'project_id',
      'description',
      'type',
      'amount',
      'currency',
      'amount_usd',
      'exchange_rate',
      'file_url',
      'is_recurring',
      'recurring_interval',
      'recurring_parent_id',
      'deleted_at',
    ]);

    if (!schemaCheck.ok) {
      return NextResponse.json({
        error: COST_SCHEMA_OUTDATED_MESSAGE,
        missing_columns: schemaCheck.missingColumns,
      }, { status: 500 });
    }

    const normalizedAmounts = normalizeCostAmounts(body);
    const { data: existingCost, error: existingCostError } = await supabase
      .from('costs')
      .select('id, file_url, recurring_parent_id, deleted_at')
      .eq('id', costId)
      .maybeSingle();

    if (existingCostError) {
      console.error("Supabase PUT Cost Lookup Error:", existingCostError);
      return NextResponse.json({ error: existingCostError.message || 'Failed to load cost' }, { status: 500 });
    }

    if (!existingCost) {
      return NextResponse.json({ error: 'Cost not found' }, { status: 404 });
    }

    if (existingCost.deleted_at) {
      return NextResponse.json({ error: 'Cannot edit deleted cost' }, { status: 409 });
    }

    const isGeneratedCost = Boolean(existingCost?.recurring_parent_id);
    const nextFileUrl = body.file_url === undefined ? existingCost?.file_url || null : body.file_url || null;

    const { data, error } = await supabase
      .from('costs')
      .update({
        project_id: body.project_id,
        description: body.description,
        type: body.type || null,
        amount: normalizedAmounts.amount,
        currency: normalizedAmounts.currency,
        amount_usd: normalizedAmounts.amount_usd,
        exchange_rate: normalizedAmounts.exchange_rate,
        file_url: nextFileUrl,
        is_recurring: isGeneratedCost ? false : Boolean(body.is_recurring),
        recurring_interval: isGeneratedCost ? null : (body.is_recurring ? 'monthly' : null),
      })
      .eq('id', costId)
      .select();

    if (error) {
      console.error("Supabase PUT Cost Error:", error);
      return NextResponse.json({
        error: error.message || 'Failed to update cost',
        details: error.details || null,
        hint: error.hint || null,
        code: error.code || null,
      }, { status: 500 });
    }
    
    if (!data || data.length === 0) {
      return NextResponse.json({ error: 'Cost not found' }, { status: 404 });
    }

    if (existingCost?.file_url && nextFileUrl && existingCost.file_url !== nextFileUrl) {
      const storagePath = getStoragePathFromFileUrl(existingCost.file_url);
      if (storagePath) {
        const { error: storageError } = await supabase
          .storage
          .from('expenses')
          .remove([storagePath]);

        if (storageError) {
          console.error("Supabase PUT Cost Attachment Cleanup Error:", storageError);
        }
      }
    }

    return NextResponse.json({ cost: formatCostRow(data[0]) }, { status: 200 });
  } catch (error: any) {
    console.error("PUT Cost Exception:", error);
    return NextResponse.json({ error: error?.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function DELETE(request: Request, { params }: { params: { id: string } }) {
  try {
    const supabase = createClient();
    const costId = params?.id;

    if (!costId) {
      return NextResponse.json({ error: 'Missing cost id' }, { status: 400 });
    }

    const schemaCheck = await verifyCostWriteSchema(supabase, [
      'deleted_at',
      'file_url',
    ]);

    if (!schemaCheck.ok) {
      return NextResponse.json({
        error: COST_SCHEMA_OUTDATED_MESSAGE,
        missing_columns: schemaCheck.missingColumns,
      }, { status: 500 });
    }

    const { data: existingCost, error: existingCostError } = await supabase
      .from('costs')
      .select('id, file_url, deleted_at')
      .eq('id', costId)
      .maybeSingle();

    if (existingCostError) {
      console.error("Supabase DELETE Cost Lookup Error:", existingCostError);
      return NextResponse.json({ error: existingCostError.message || 'Failed to load cost' }, { status: 500 });
    }

    if (!existingCost) {
      return NextResponse.json({ error: 'Cost not found' }, { status: 404 });
    }

    if (existingCost.deleted_at) {
      return NextResponse.json({ success: true, already_deleted: true }, { status: 200 });
    }

    const softDeleteResult = await supabase
      .from('costs')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', costId)
      .is('deleted_at', null)
      .select('id')
      .maybeSingle();

    if (softDeleteResult.error && !isMissingColumnError(softDeleteResult.error, 'deleted_at')) {
      console.error("Supabase DELETE Cost Error:", softDeleteResult.error);
      return NextResponse.json({
        error: softDeleteResult.error.message || 'Failed to delete cost',
        details: softDeleteResult.error.details || null,
        hint: softDeleteResult.error.hint || null,
        code: softDeleteResult.error.code || null,
      }, { status: 500 });
    }

    if (!softDeleteResult.error) {
      if (!softDeleteResult.data) {
        return NextResponse.json({ success: true, already_deleted: true }, { status: 200 });
      }

      return NextResponse.json({ success: true }, { status: 200 });
    }

    const { error } = await supabase
      .from('costs')
      .delete()
      .eq('id', costId);

    if (error) {
      console.error("Supabase DELETE Cost Error:", error);
      return NextResponse.json({
        error: error.message || 'Failed to delete cost',
        details: error.details || null,
        hint: error.hint || null,
        code: error.code || null,
      }, { status: 500 });
    }

    const storagePath = getStoragePathFromFileUrl(existingCost?.file_url);
    if (storagePath) {
      const { error: storageError } = await supabase
        .storage
        .from('expenses')
        .remove([storagePath]);

      if (storageError) {
        console.error("Supabase DELETE Cost Attachment Error:", storageError);
      }
    }

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error: any) {
    console.error("DELETE Cost Exception:", error);
    return NextResponse.json({ error: error?.message || 'Internal Server Error' }, { status: 500 });
  }
}
