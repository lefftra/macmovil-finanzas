import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { ensureRecurringMonthlyCosts, listCosts } from '@/lib/costs';

function toNumber(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function isMissingColumnError(error: any, columnName: string) {
  const message = String(error?.message || '').toLowerCase();
  return message.includes(columnName.toLowerCase());
}

async function listProjectInvoices(supabase: ReturnType<typeof createClient>) {
  const result = await supabase
    .from('invoices')
    .select('project_id, amount')
    .is('deleted_at', null);

  if (!result.error || !isMissingColumnError(result.error, 'deleted_at')) {
    return result;
  }

  return supabase
    .from('invoices')
    .select('project_id, amount');
}

export async function GET() {
  try {
    const supabase = createClient();
    await ensureRecurringMonthlyCosts(supabase);
    const [{ data: projects, error: projectsError }, { data: invoices, error: invoicesError }, { data: costs, error: costsError }] = await Promise.all([
      supabase
        .from('projects')
        .select('*')
        .order('created_at', { ascending: false }),
      listProjectInvoices(supabase),
      listCosts(supabase, 'active'),
    ]);

    if (projectsError || invoicesError || costsError) {
      console.error("Supabase GET Projects Error:", {
        projectsError,
        invoicesError,
        costsError,
      });
      return NextResponse.json({ error: 'Failed to load projects' }, { status: 500 });
    }

    const revenueByProject = new Map<string, number>();
    for (const invoice of invoices || []) {
      const projectId = invoice.project_id;
      revenueByProject.set(projectId, (revenueByProject.get(projectId) || 0) + toNumber(invoice.amount));
    }

    const costsByProject = new Map<string, number>();
    for (const cost of costs || []) {
      const projectId = cost.project_id;
      costsByProject.set(projectId, (costsByProject.get(projectId) || 0) + toNumber(cost.amount));
    }

    const projectsWithFinancials = (projects || []).map((project) => {
      const totalRevenue = revenueByProject.get(project.id) || 0;
      const totalExpenses = costsByProject.get(project.id) || 0;
      const macmovilCommission = totalRevenue * 0.2;
      const distributableAmount = totalRevenue * 0.8;
      const finalMargin = distributableAmount - totalExpenses;
      const partnerShare = finalMargin / 2;
      const marginPercentage = distributableAmount > 0
        ? (finalMargin / distributableAmount) * 100
        : 0;

      return {
        ...project,
        total_revenue: totalRevenue,
        macmovil_commission: macmovilCommission,
        distributable_amount: distributableAmount,
        total_expenses: totalExpenses,
        final_margin: finalMargin,
        partner_1_share: partnerShare,
        partner_2_share: partnerShare,
        total_costs: totalExpenses,
        profit: finalMargin,
        margin_percentage: marginPercentage,
      };
    });

    return NextResponse.json({ projects: projectsWithFinancials }, { status: 200 });
  } catch (error: any) {
    console.error("GET Projects Exception:", error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const supabase = createClient();

    const newProject: any = {
      name: body.name,
      client_id: body.client_id,
      description: body.description,
      status: body.status,
    };

    const { data, error } = await supabase
      .from('projects')
      .insert([newProject])
      .select()
      .single();

    if (error) {
       console.error("Supabase POST Error:", error);
       return NextResponse.json({ error: error.message || 'Failed to create project' }, { status: 500 });
    }
    
    return NextResponse.json({
      project: {
        ...data,
        total_revenue: 0,
        macmovil_commission: 0,
        distributable_amount: 0,
        total_expenses: 0,
        final_margin: 0,
        partner_1_share: 0,
        partner_2_share: 0,
        total_costs: 0,
        profit: 0,
        margin_percentage: 0,
      },
    }, { status: 201 });
  } catch (error: any) {
    console.error("POST Exception:", error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
