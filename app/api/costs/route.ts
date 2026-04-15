import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import {
  COST_SCHEMA_OUTDATED_MESSAGE,
  ensureRecurringMonthlyCosts,
  formatCostRow,
  listCosts,
  verifyCostWriteSchema,
} from '@/lib/costs';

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

export async function GET(request: Request) {
  try {
    const supabase = createClient();
    await ensureRecurringMonthlyCosts(supabase);
    const { data: costs, error } = await listCosts(supabase, 'active');

    if (error) {
      console.error("Supabase GET Costs Error:", error);
      return NextResponse.json({ costs: [] }, { status: 200 });
    }
    
    const activeCosts = (costs || [])
      .map(formatCostRow)
      .filter((cost) => {
        const shouldKeep = !cost?.deleted_at;

        if (!shouldKeep) {
          console.log('Filtering deleted cost from GET /api/costs:', {
            costId: cost?.id,
            deleted_at: cost?.deleted_at,
          });
        }

        return shouldKeep;
      });

    return NextResponse.json({ costs: activeCosts }, { status: 200 });
  } catch (error: any) {
    console.error("GET Costs Exception:", error);
    return NextResponse.json({ costs: [] }, { status: 200 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const supabase = createClient();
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
      'generated_for_month',
    ]);

    if (!schemaCheck.ok) {
      return NextResponse.json({
        error: COST_SCHEMA_OUTDATED_MESSAGE,
        missing_columns: schemaCheck.missingColumns,
      }, { status: 500 });
    }

    const normalizedAmounts = normalizeCostAmounts(body);
    
    const { data: { user } } = await supabase.auth.getUser();
    
    const newCost: any = {
      project_id: body.project_id,
      description: body.description,
      type: body.type || null,
      amount: normalizedAmounts.amount,
      currency: normalizedAmounts.currency,
      amount_usd: normalizedAmounts.amount_usd,
      exchange_rate: normalizedAmounts.exchange_rate,
      file_url: body.file_url || null,
      is_recurring: Boolean(body.is_recurring),
      recurring_interval: body.is_recurring ? 'monthly' : null,
      recurring_parent_id: null,
      generated_for_month: null,
    };
    
    if (user?.id) {
      newCost.user_id = user.id;
    }

    const { data, error } = await supabase
      .from('costs')
      .insert([newCost])
      .select();

    if (error) {
       console.error("Supabase POST Cost Error:", error);
       return NextResponse.json({ error: error.message || 'Failed to create cost' }, { status: 500 });
    }
    
    return NextResponse.json({ cost: formatCostRow(data?.[0] || null) }, { status: 201 });
  } catch (error: any) {
    console.error("POST Cost Exception:", error);
    return NextResponse.json({ error: error?.message || 'Internal Server Error' }, { status: 500 });
  }
}
