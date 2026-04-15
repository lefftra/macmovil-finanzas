"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, ArrowUpRight, TrendingUp, DollarSign, Activity, Wallet } from "lucide-react";

type DashboardProject = {
  status: "active" | "completed" | "on-hold";
};

type DashboardInvoice = {
  amount: number;
  status: "pending" | "paid" | "overdue";
  due_date: string;
  issued_at?: string;
  issue_date?: string;
};

type DashboardCost = {
  amount: number;
  created_at?: string;
};

type CashflowRow = {
  monthKey: string;
  label: string;
  revenue: number;
  costs: number;
  net: number;
};

const getTodayDate = () => new Date().toISOString().split("T")[0];

const isInvoiceOverdue = (invoice: DashboardInvoice) =>
  invoice.status !== "paid" &&
  Boolean(invoice.due_date) &&
  invoice.due_date.split("T")[0] < getTodayDate();

const formatCurrency = (value: number) =>
  new Intl.NumberFormat('es-CL', {
    style: 'currency',
    currency: 'CLP',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);

const formatPercentage = (value: number) => `${value.toFixed(1)}%`;

const normalizeDateValue = (value?: string | null) => {
  if (!value) {
    return "";
  }

  return value.split("T")[0];
};

const getMonthKey = (value?: string | null) => {
  const normalized = normalizeDateValue(value);
  return normalized ? normalized.slice(0, 7) : "";
};

const formatMonthLabel = (monthKey: string) => {
  const [year, month] = monthKey.split("-");
  const date = new Date(Number(year), Number(month) - 1, 1);

  return date.toLocaleDateString(undefined, {
    month: "short",
    year: "numeric",
  });
};

export default function Home() {
  const [activeProjectsCount, setActiveProjectsCount] = useState<number | null>(null);
  const [totalRevenue, setTotalRevenue] = useState<number>(0);
  const [averageMargin, setAverageMargin] = useState<number>(0);
  const [overdueCount, setOverdueCount] = useState<number | null>(null);
  const [cashflowRows, setCashflowRows] = useState<CashflowRow[]>([]);
  const [projectedRevenue, setProjectedRevenue] = useState<number>(0);
  const [projectedCosts, setProjectedCosts] = useState<number>(0);
  const [projectedProfit, setProjectedProfit] = useState<number>(0);

  useEffect(() => {
    const loadDashboardData = async () => {
      try {
        const [projectsRes, invoicesRes, costsRes] = await Promise.all([
          fetch("/api/projects"),
          fetch("/api/invoices"),
          fetch("/api/costs"),
        ]);

        if (!projectsRes.ok || !invoicesRes.ok || !costsRes.ok) {
          throw new Error("Failed to load dashboard data");
        }

        const [projectsData, invoicesData, costsData] = await Promise.all([
          projectsRes.json(),
          invoicesRes.json(),
          costsRes.json(),
        ]);

        const projects: DashboardProject[] = projectsData.projects || [];
        const invoices: DashboardInvoice[] = invoicesData.invoices || [];
        const costs: DashboardCost[] = costsData.costs || [];

        setActiveProjectsCount(
          projects.filter((project) => project.status === "active").length
        );

        const computedRevenue = invoices.reduce(
          (total, invoice) => total + Number(invoice.amount || 0),
          0
        );
        setTotalRevenue(computedRevenue);

        const computedOverdueInvoices = invoices.filter((invoice) =>
          isInvoiceOverdue(invoice)
        );
        setOverdueCount(computedOverdueInvoices.length);

        const revenueByMonth = new Map<string, number>();
        for (const invoice of invoices) {
          const monthKey = getMonthKey(invoice.issued_at ?? invoice.issue_date);
          if (!monthKey) {
            continue;
          }

          revenueByMonth.set(
            monthKey,
            (revenueByMonth.get(monthKey) || 0) + Number(invoice.amount || 0)
          );
        }

        const costsByMonth = new Map<string, number>();
        for (const cost of costs) {
          const monthKey = getMonthKey(cost.created_at);
          if (!monthKey) {
            continue;
          }

          costsByMonth.set(
            monthKey,
            (costsByMonth.get(monthKey) || 0) + Number(cost.amount || 0)
          );
        }

        const allMonthKeys = Array.from(
          new Set([
            ...Array.from(revenueByMonth.keys()),
            ...Array.from(costsByMonth.keys()),
          ])
        )
          .sort((a, b) => b.localeCompare(a))
          .slice(0, 6);

        const nextCashflowRows = allMonthKeys.map((monthKey) => {
          const revenue = revenueByMonth.get(monthKey) || 0;
          const monthlyCosts = costsByMonth.get(monthKey) || 0;

          return {
            monthKey,
            label: formatMonthLabel(monthKey),
            revenue,
            costs: monthlyCosts,
            net: revenue - monthlyCosts,
          };
        });

        setCashflowRows(nextCashflowRows);

        const recentRows = nextCashflowRows.slice(0, 3);
        const projectedRevenueValue =
          recentRows.length > 0
            ? recentRows.reduce((total, row) => total + row.revenue, 0) / recentRows.length
            : 0;
        const projectedCostsValue =
          recentRows.length > 0
            ? recentRows.reduce((total, row) => total + row.costs, 0) / recentRows.length
            : 0;

        setProjectedRevenue(projectedRevenueValue);
        setProjectedCosts(projectedCostsValue);
        setProjectedProfit(projectedRevenueValue - projectedCostsValue);

        const totalProfit = nextCashflowRows.reduce((total, row) => total + row.net, 0);
        setAverageMargin(
          computedRevenue > 0 ? (totalProfit / computedRevenue) * 100 : 0
        );
      } catch (error) {
        console.error("Failed to load dashboard data:", error);
        setActiveProjectsCount(0);
        setOverdueCount(0);
        setTotalRevenue(0);
        setAverageMargin(0);
        setCashflowRows([]);
        setProjectedRevenue(0);
        setProjectedCosts(0);
        setProjectedProfit(0);
      }
    };

    loadDashboardData();
  }, []);

  const stats = [
    {
      title: "Ingresos totales",
      value: formatCurrency(totalRevenue),
      trend: cashflowRows[0]?.net && cashflowRows[0].net > 0 ? "Flujo al alza" : "En vivo",
      icon: DollarSign,
      tone: "positive",
    },
    {
      title: "Proyectos activos",
      value: activeProjectsCount === null ? "..." : String(activeProjectsCount),
      trend: "Actual",
      icon: Activity,
      tone: "positive",
    },
    {
      title: "Margen promedio",
      value: formatPercentage(averageMargin),
      trend: averageMargin < 0 ? "Bajo presión" : "Saludable",
      icon: TrendingUp,
      tone: averageMargin < 0 ? "warning" : "positive",
    },
    {
      title: "Facturas vencidas",
      value: overdueCount === null ? "..." : String(overdueCount),
      trend: overdueCount && overdueCount > 0 ? "Requiere acción" : "Saludable",
      icon: AlertTriangle,
      tone: overdueCount && overdueCount > 0 ? "warning" : "positive",
    },
  ];

  const forecastStats = [
    {
      title: "Ingresos proyectados",
      value: formatCurrency(projectedRevenue),
      icon: DollarSign,
      tone: "positive",
    },
    {
      title: "Costos proyectados",
      value: formatCurrency(projectedCosts),
      icon: Wallet,
      tone: projectedProfit < 0 ? "warning" : "positive",
    },
    {
      title: "Utilidad proyectada",
      value: formatCurrency(projectedProfit),
      icon: projectedProfit < 0 ? AlertTriangle : TrendingUp,
      tone: projectedProfit < 0 ? "warning" : "positive",
    },
  ];

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-700 ease-out">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Inicio</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Bienvenido de nuevo. Aquí tienes el estado de rentabilidad de tus proyectos.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
        {stats.map((stat, i) => (
          <div
            key={i}
            className="glass p-6 rounded-2xl relative overflow-hidden group hover:border-primary/30 transition-colors"
          >
            <div className="flex justify-between items-start mb-4">
              <div
                className={`p-2 rounded-lg ${
                  stat.tone === "warning"
                    ? "bg-amber-500/10 text-amber-600"
                    : "bg-primary/10 text-primary"
                }`}
              >
                <stat.icon className="h-5 w-5" />
              </div>
              <span
                className={`flex items-center text-xs font-medium px-2 py-1 rounded-full ${
                  stat.tone === "warning"
                    ? "text-amber-600 bg-amber-500/10"
                    : "text-emerald-500 bg-emerald-500/10"
                }`}
              >
                {stat.trend}{" "}
                {stat.tone === "warning" ? (
                  <AlertTriangle className="ml-1 h-3 w-3" />
                ) : (
                  <ArrowUpRight className="ml-1 h-3 w-3" />
                )}
              </span>
            </div>
            <div>
              <h3 className="text-muted-foreground font-medium text-sm mb-1">
                {stat.title}
              </h3>
              <p className="text-2xl font-semibold tracking-tight">{stat.value}</p>
            </div>
            <div className="absolute -bottom-6 -right-6 w-24 h-24 bg-primary/10 rounded-full blur-2xl group-hover:bg-primary/20 transition-all duration-500" />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {forecastStats.map((stat, i) => (
          <div
            key={i}
            className={`
              glass p-6 rounded-2xl relative overflow-hidden transition-colors border
              ${stat.tone === "warning" ? "border-amber-500/20" : "border-border/50"}
            `}
          >
            <div className="flex items-start justify-between mb-4">
              <div
                className={`p-2 rounded-lg ${
                  stat.tone === "warning"
                    ? "bg-amber-500/10 text-amber-600"
                    : "bg-primary/10 text-primary"
                }`}
              >
                <stat.icon className="h-5 w-5" />
              </div>
              <span
                className={`text-[11px] uppercase tracking-wide px-2 py-1 rounded-full ${
                  stat.tone === "warning"
                    ? "text-amber-600 bg-amber-500/10"
                    : "text-muted-foreground bg-background/50"
                }`}
              >
                Próximo mes
              </span>
            </div>
            <div>
              <h3 className="text-muted-foreground font-medium text-sm mb-1">
                {stat.title}
              </h3>
              <p
                className={`text-2xl font-semibold tracking-tight ${
                  stat.title === "Projected Profit" && projectedProfit < 0
                    ? "text-destructive"
                    : ""
                }`}
              >
                {stat.value}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                Basado en el promedio de los últimos 3 meses.
              </p>
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 glass rounded-2xl p-6 min-h-[400px]">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="text-lg font-semibold tracking-tight">Flujo de caja mensual</h2>
              <p className="text-xs text-muted-foreground mt-1">
                Ingresos por mes de emisión de facturas, costos por mes registrado y flujo neto.
              </p>
            </div>
            <div className="flex items-center gap-2 text-sm text-primary font-medium">
              <Wallet className="h-4 w-4" />
              Últimos {Math.max(cashflowRows.length, 1)} meses
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-border/50 bg-background/20">
            <table className="w-full text-sm text-left">
              <thead className="bg-muted/40 text-muted-foreground uppercase text-xs font-semibold">
                <tr>
                  <th className="px-5 py-4">Mes</th>
                  <th className="px-5 py-4">Ingresos</th>
                  <th className="px-5 py-4">Costos</th>
                  <th className="px-5 py-4">Neto</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {cashflowRows.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-5 py-10 text-center text-muted-foreground">
                      Aún no hay datos de flujo de caja.
                    </td>
                  </tr>
                ) : (
                  cashflowRows.map((row) => (
                    <tr
                      key={row.monthKey}
                      className={
                        row.net < 0 ? "bg-destructive/5 hover:bg-destructive/10" : "hover:bg-muted/20"
                      }
                    >
                      <td className="px-5 py-4 font-medium text-foreground">{row.label}</td>
                      <td className="px-5 py-4 text-emerald-500 font-medium">
                        {formatCurrency(row.revenue)}
                      </td>
                      <td className="px-5 py-4 text-destructive font-medium">
                        {formatCurrency(row.costs)}
                      </td>
                      <td className="px-5 py-4">
                        <span
                          className={`inline-flex min-w-[110px] justify-center rounded-full border px-2.5 py-1 text-xs font-semibold ${
                            row.net < 0
                              ? "border-destructive/20 bg-destructive/10 text-destructive"
                              : "border-emerald-500/20 bg-emerald-500/10 text-emerald-500"
                          }`}
                        >
                          {formatCurrency(row.net)}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="glass rounded-2xl p-6">
          <h2 className="text-lg font-semibold tracking-tight mb-6">Actividad reciente</h2>
          <div className="space-y-6">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="flex gap-4 relative">
                {i !== 4 && (
                  <div className="absolute top-6 bottom-[-24px] left-[15px] w-px bg-border z-0" />
                )}
                <div className="h-8 w-8 shrink-0 rounded-full bg-primary/10 flex items-center justify-center z-10 border border-background">
                  <div className="h-2 w-2 rounded-full bg-primary" />
                </div>
                <div>
                  <p className="text-sm text-foreground">
                    Factura <span className="font-medium text-primary">#INV-202{i}</span>{" "}
                    generada para Camport TI.
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">Hace 2 horas</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
