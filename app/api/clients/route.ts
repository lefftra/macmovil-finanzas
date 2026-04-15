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

async function listClientInvoices(supabase: ReturnType<typeof createClient>) {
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
    const [
      { data: clients, error: clientsError },
      { data: projects, error: projectsError },
      { data: invoices, error: invoicesError },
      { data: costs, error: costsError },
    ] = await Promise.all([
      supabase
        .from('clients')
        .select('*')
        .order('created_at', { ascending: false }),
      supabase
        .from('projects')
        .select('id, client_id'),
      listClientInvoices(supabase),
      listCosts(supabase, 'active'),
    ]);

    if (clientsError || projectsError || invoicesError || costsError) {
      console.error("Supabase GET Clients Error:", {
        clientsError,
        projectsError,
        invoicesError,
        costsError,
      });

      const firstError = clientsError || projectsError || invoicesError || costsError;

      return NextResponse.json({
        error: firstError?.message || 'Failed to load clients',
        details: firstError?.details || null,
        hint: firstError?.hint || null,
        code: firstError?.code || null,
      }, { status: 500 });
    }

    const projectIdsByClient = new Map<string, string[]>();
    for (const project of projects || []) {
      if (!project.client_id) {
        continue;
      }

      const clientProjectIds = projectIdsByClient.get(project.client_id) || [];
      clientProjectIds.push(project.id);
      projectIdsByClient.set(project.client_id, clientProjectIds);
    }

    const revenueByProject = new Map<string, number>();
    for (const invoice of invoices || []) {
      revenueByProject.set(
        invoice.project_id,
        (revenueByProject.get(invoice.project_id) || 0) + toNumber(invoice.amount)
      );
    }

    const costsByProject = new Map<string, number>();
    for (const cost of costs || []) {
      costsByProject.set(
        cost.project_id,
        (costsByProject.get(cost.project_id) || 0) + toNumber(cost.amount)
      );
    }

    const clientsWithAnalytics = (clients || []).map((client) => {
      const clientProjectIds = projectIdsByClient.get(client.id) || [];
      const projectMargins: number[] = [];

      const totalRevenue = clientProjectIds.reduce((sum, projectId) => {
        const revenue = revenueByProject.get(projectId) || 0;
        const projectCosts = costsByProject.get(projectId) || 0;
        if (revenue > 0) {
          projectMargins.push(((revenue - projectCosts) / revenue) * 100);
        }
        return sum + revenue;
      }, 0);

      const totalCosts = clientProjectIds.reduce(
        (sum, projectId) => sum + (costsByProject.get(projectId) || 0),
        0
      );

      return {
        ...client,
        total_revenue: totalRevenue,
        total_costs: totalCosts,
        total_profit: totalRevenue - totalCosts,
        average_margin:
          projectMargins.length > 0
            ? projectMargins.reduce((sum, margin) => sum + margin, 0) / projectMargins.length
            : 0,
        project_count: clientProjectIds.length,
      };
    });

    return NextResponse.json({ clients: clientsWithAnalytics }, { status: 200 });
  } catch (error: any) {
    console.error("GET Clients Exception:", error);
    return NextResponse.json({ error: error?.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const supabase = createClient();

    const newClient = {
      name: body.name?.trim(),
      email: body.email?.trim() || null,
      phone: body.phone?.trim() || null,
      company: body.company?.trim() || null,
    };

    console.log("POST /api/clients payload:", newClient);

    const { data, error } = await supabase
      .from('clients')
      .insert([newClient])
      .select()
      .single();

    if (error) {
       console.error("Supabase POST Client Error:", {
        message: error.message,
        details: error.details,
        hint: error.hint,
        code: error.code,
        error,
        payload: newClient,
       });
       return NextResponse.json({
        error: error.message || 'Failed to create client',
        details: error.details || null,
        hint: error.hint || null,
        code: error.code || null,
       }, { status: 500 });
    }

    if (!data) {
      console.error("Supabase POST Client returned no row:", { payload: newClient });
      return NextResponse.json({
        error: 'Client creation returned no data',
      }, { status: 500 });
    }

    console.log("POST /api/clients created:", data);
    
    return NextResponse.json({
      client: {
        ...data,
        total_revenue: 0,
        total_costs: 0,
        total_profit: 0,
        average_margin: 0,
        project_count: 0,
      }
    }, { status: 201 });
  } catch (error: any) {
    console.error("POST Client Exception:", error);
    return NextResponse.json({ error: error?.message || 'Internal Server Error' }, { status: 500 });
  }
}
