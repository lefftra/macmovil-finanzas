"use client";

import React, { useEffect, useState } from 'react';
import { Project, Client, Invoice, Cost } from '@/types';
import { Search, Plus, Edit, Trash, X, Loader2, ChevronDown, ChevronRight, FileText, DollarSign, TrendingUp, TrendingDown, Target, Download, Repeat } from 'lucide-react';
import { cn } from '@/lib/utils';
import { createClient as createSupabaseClient } from '@/lib/supabase/client';
import { createSignedCostUrlMap } from '@/lib/cost-file-urls';

const formatCurrency = (value: number) =>
  new Intl.NumberFormat('es-CL', {
    style: 'currency',
    currency: 'CLP',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);
const formatUsdCurrency = (value: number) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
const formatClpNumber = (value: number) =>
  new Intl.NumberFormat('es-CL', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);
const formatPercentage = (value: number) => `${value.toFixed(1)}%`;

const COST_ATTACHMENTS_BUCKET = 'expenses';
const STORAGE_BUCKET_ERROR = `Storage bucket not configured. Create bucket '${COST_ATTACHMENTS_BUCKET}' in Supabase.`;
const getTodayDate = () => new Date().toISOString().split('T')[0];
const isInvoiceOverdue = (invoice: Pick<Invoice, 'status' | 'due_date'>) =>
  invoice.status !== 'paid' && Boolean(invoice.due_date) && invoice.due_date < getTodayDate();
const isSupportedCostFile = (file: File) => ['application/pdf', 'image/jpeg'].includes(file.type);
const getCostDescription = (cost: Cost) => cost.description || ((cost as Cost & { name?: string | null }).name) || 'Costo sin descripción';
const getCostType = (cost: Cost) => cost.type || ((cost as Cost & { category?: string | null }).category) || 'Sin tipo';
const getCostFileUrl = (cost: Cost) => cost.file_url || null;
const getCostCurrency = (cost: Cost) => cost.currency === 'USD' ? 'USD' : 'CLP';
const getCostAmountLabel = (cost: Cost) =>
  getCostCurrency(cost) === 'USD' && cost.amount_usd
    ? `${formatUsdCurrency(cost.amount_usd)} | ${formatCurrency(cost.amount)}`
    : formatCurrency(cost.amount);
const getCostExchangeLabel = (cost: Cost) =>
  getCostCurrency(cost) === 'USD' && cost.exchange_rate
    ? `Tipo de cambio usado: ${formatClpNumber(cost.exchange_rate)} CLP/USD`
    : null;
const getStorageErrorMessage = (error: unknown) => {
  const message = String((error as { message?: string } | null)?.message || error || '');
  const normalized = message.toLowerCase();

  if (normalized.includes('bucket') && (normalized.includes('not found') || normalized.includes('does not exist'))) {
    return STORAGE_BUCKET_ERROR;
  }

  return message;
};
const isActiveCost = (cost: Cost) => {
  const shouldKeep = !(cost as Cost & { deleted_at?: string | null }).deleted_at;

  if (!shouldKeep) {
    console.log('Filtering deleted cost from ProjectsPage:', {
      costId: cost.id,
      deleted_at: (cost as Cost & { deleted_at?: string | null }).deleted_at,
    });
  }

  return shouldKeep;
};
const getCostFileName = (cost: Cost) => {
  const fileUrl = getCostFileUrl(cost);
  if (!fileUrl) {
    return null;
  }

  const lastSegment = fileUrl.split('/').pop();
  return lastSegment ? decodeURIComponent(lastSegment) : null;
};
const isImageAttachment = (cost: Cost) => /\.jpe?g(?:$|\?)/i.test(getCostFileUrl(cost) || '');
const sanitizeFileName = (name: string) => name.replace(/[^a-zA-Z0-9._-]/g, '-');
const isGeneratedRecurringCost = (cost: Cost) => Boolean(cost.recurring_parent_id);
const isRecurringTemplate = (cost: Cost) => !cost.recurring_parent_id && (Boolean(cost.is_recurring) || cost.recurring_interval === 'monthly');
const isRecurringCost = (cost: Cost) => isRecurringTemplate(cost) || isGeneratedRecurringCost(cost);
const formatRecurringMonth = (value?: string | null) => {
  if (!value) {
    return null;
  }

  return new Date(value).toLocaleDateString(undefined, { year: 'numeric', month: 'long' });
};

export default function ProjectsPage() {
  const supabase = createSupabaseClient();
  const [projects, setProjects] = useState<Project[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [costs, setCosts] = useState<Cost[]>([]);
  const [signedFileUrls, setSignedFileUrls] = useState<Record<string, string | null>>({});
  const [signedFileErrors, setSignedFileErrors] = useState<Record<string, string>>({});
  const [expandedProjects, setExpandedProjects] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  
  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);

  // Form State
  const [formData, setFormData] = useState({ name: '', client_id: '', description: '', status: 'active' });
  const [formErrors, setFormErrors] = useState({ name: '', client_id: '' });
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Cost Modal State
  const [isCostModalOpen, setIsCostModalOpen] = useState(false);
  const [editingCost, setEditingCost] = useState<Cost | null>(null);
  const [costFormData, setCostFormData] = useState({
    project_id: '',
    description: '',
    type: '',
    amount: '',
    currency: 'CLP' as 'CLP' | 'USD',
    amount_usd: '',
    exchange_rate: '',
    is_recurring: false
  });
  const [costFormErrors, setCostFormErrors] = useState({ description: '', type: '', amount: '', amount_usd: '', exchange_rate: '' });
  const [costFile, setCostFile] = useState<File | null>(null);
  const [isSubmittingCost, setIsSubmittingCost] = useState(false);

  useEffect(() => {
    fetchProjects();
    fetchClients();
  }, []);

  const fetchClients = async () => {
    try {
      const res = await fetch('/api/clients');
      const data = await res.json();
      setClients(data.clients || []);
    } catch (error) {
      console.error("Error loading clients:", error);
    }
  };

  const fetchProjects = async () => {
    try {
      setLoading(true);
      const [projRes, invRes, costRes] = await Promise.all([
        fetch('/api/projects'),
        fetch('/api/invoices'),
        fetch('/api/costs')
      ]);
      if (!projRes.ok) {
        throw new Error(`Failed to load projects (${projRes.status})`);
      }
      if (!invRes.ok) {
        throw new Error(`Failed to load invoices (${invRes.status})`);
      }
      if (!costRes.ok) {
        throw new Error(`Failed to load costs (${costRes.status})`);
      }
      const projData = await projRes.json();
      const invData = await invRes.json();
      const costData = await costRes.json();
      const activeCosts = (costData.costs || []).filter(isActiveCost);
      const signedFiles = await createSignedCostUrlMap(supabase, activeCosts);

      setProjects(projData.projects || []);
      setInvoices(invData.invoices || []);
      setCosts(activeCosts);
      setSignedFileUrls(signedFiles.signedUrls);
      setSignedFileErrors(signedFiles.errors);
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  const validateForm = () => {
    let valid = true;
    const errors = { name: '', client_id: '' };
    if (!formData.name.trim()) { errors.name = 'El nombre del proyecto es obligatorio'; valid = false; }
    if (!formData.client_id.trim()) { errors.client_id = 'El cliente es obligatorio'; valid = false; }
    setFormErrors(errors);
    return valid;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;
    
    setIsSubmitting(true);
    try {
      const url = editingProject ? `/api/projects/${editingProject.id}` : '/api/projects';
      const method = editingProject ? 'PUT' : 'POST';
      
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      });
      
      if (res.ok) {
        setIsModalOpen(false);
        setFormData({ name: '', client_id: '', description: '', status: 'active' });
        await fetchProjects();
      } else {
        const errorData = await res.json();
        alert(`Failed to save project: ${errorData.error || 'Unknown Error'}`);
        console.error("Save error:", errorData);
      }
    } catch (error: any) {
      console.error("Submit exception:", error);
      alert(`Request failed: ${error.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this project?')) return;
    try {
      await fetch(`/api/projects/${id}`, { method: 'DELETE' });
      setProjects(projects.filter(p => p.id !== id));
    } catch (error) {
      console.error(error);
    }
  };

  const openModal = (project?: Project) => {
    if (project) {
      setEditingProject(project);
      setFormData({ name: project.name, client_id: project.client_id || '', description: project.description || '', status: project.status });
    } else {
      setEditingProject(null);
      setFormData({ name: '', client_id: '', description: '', status: 'active' });
    }
    setFormErrors({ name: '', client_id: '' });
    setIsModalOpen(true);
  };

  const validateCostForm = () => {
    let valid = true;
    const errors = { description: '', type: '', amount: '', amount_usd: '', exchange_rate: '' };
    if (!costFormData.description.trim()) { errors.description = 'La descripción es obligatoria'; valid = false; }
    if (!costFormData.type.trim()) { errors.type = 'El tipo es obligatorio'; valid = false; }
    if (costFormData.currency === 'USD') {
      if (!costFormData.amount_usd || isNaN(Number(costFormData.amount_usd))) { errors.amount_usd = 'El monto en USD debe ser válido'; valid = false; }
      if (!costFormData.exchange_rate || isNaN(Number(costFormData.exchange_rate))) { errors.exchange_rate = 'El tipo de cambio debe ser válido'; valid = false; }
    } else if (!costFormData.amount || isNaN(Number(costFormData.amount))) {
      errors.amount = 'El monto debe ser válido';
      valid = false;
    }
    setCostFormErrors(errors);
    return valid;
  };

  const handleCostSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateCostForm()) return;
    setIsSubmittingCost(true);
    let uploadedFilePath: string | null = null;
    const previousFileUrl = editingCost?.file_url || null;
    try {
      let attachmentPayload: Pick<Cost, 'file_url'> = {
        file_url: null,
      };

      if (costFile) {
        if (!isSupportedCostFile(costFile)) {
          throw new Error('Solo se permiten archivos PDF o JPG.');
        }

        const { error: bucketError } = await supabase.storage
          .from(COST_ATTACHMENTS_BUCKET)
          .list('', { limit: 1 });

        if (bucketError) {
          throw new Error(getStorageErrorMessage(bucketError));
        }

        const safeFileName = `${Date.now()}-${sanitizeFileName(costFile.name)}`;
        const filePath = `expenses/${costFormData.project_id}/${safeFileName}`;
        const { error: uploadError } = await supabase.storage
          .from(COST_ATTACHMENTS_BUCKET)
          .upload(filePath, costFile, {
            cacheControl: '3600',
            upsert: false,
            contentType: costFile.type,
          });

        if (uploadError) {
          throw new Error(getStorageErrorMessage(uploadError) || 'No se pudo subir el archivo.');
        }

        uploadedFilePath = filePath;

        const { data: publicUrlData } = supabase.storage
          .from(COST_ATTACHMENTS_BUCKET)
          .getPublicUrl(filePath);

        attachmentPayload = {
          file_url: publicUrlData.publicUrl,
        };
      }

      const costId = editingCost?.id;
      const requestUrl = costId ? `/api/costs/${costId}` : '/api/costs';
      console.log('Submitting project cost form:', { editing: Boolean(costId), requestUrl, costId, formData: costFormData });

      const res = await fetch(requestUrl, {
        method: editingCost ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...costFormData,
          file_url: attachmentPayload.file_url ?? previousFileUrl,
          ...attachmentPayload,
        }),
      });
      const payload = await res.json().catch(() => null);
      console.log('Project cost save response:', { status: res.status, ok: res.ok, payload });

      if (res.ok) {
        setIsCostModalOpen(false);
        setEditingCost(null);
        setCostFile(null);
        await fetchProjects();
      } else {
        if (uploadedFilePath) {
          await supabase.storage.from(COST_ATTACHMENTS_BUCKET).remove([uploadedFilePath]);
        }
        alert(`Failed to save cost: ${payload?.error || `Status ${res.status}`}`);
      }
    } catch(err: any) {
      if (uploadedFilePath) {
        await supabase.storage.from(COST_ATTACHMENTS_BUCKET).remove([uploadedFilePath]);
      }
      alert(`Request failed: ${err.message}`);
    } finally {
      setIsSubmittingCost(false);
    }
  };

  const openCostModal = (projectId: string, cost?: Cost) => {
    setEditingCost(cost || null);
    setCostFormData({
      project_id: projectId,
      description: cost?.description || ((cost as Cost & { name?: string | null } | undefined)?.name) || '',
      type: cost?.type || ((cost as Cost & { category?: string | null } | undefined)?.category) || '',
      amount: cost && getCostCurrency(cost) === 'CLP' ? String(cost.amount) : '',
      currency: cost ? getCostCurrency(cost) : 'CLP',
      amount_usd: cost?.amount_usd ? String(cost.amount_usd) : '',
      exchange_rate: cost?.exchange_rate ? String(cost.exchange_rate) : '',
      is_recurring: isRecurringTemplate(cost || {} as Cost),
    });
    setCostFormErrors({ description: '', type: '', amount: '', amount_usd: '', exchange_rate: '' });
    setCostFile(null);
    setIsCostModalOpen(true);
  };

  const handleCostDelete = async (cost: Cost) => {
    if (!confirm('Are you sure you want to delete this cost?')) return;
    try {
      console.log('Deleting project cost:', { costId: cost.id, cost });
      const res = await fetch(`/api/costs/${cost.id}`, { method: 'DELETE' });
      const payload = await res.json().catch(() => null);
      console.log('Project cost delete response:', { status: res.status, ok: res.ok, payload });

      if (!res.ok) {
        alert(`Failed to delete cost: ${payload?.error || 'Unknown error'}`);
        return;
      }

      await fetchProjects();
    } catch (error: any) {
      console.error(error);
      alert(`Request failed: ${error.message}`);
    }
  };

  const filteredProjects = projects.filter(p => {
    const clientMatch = clients.find(c => c.id === p.client_id)?.name || "";
    return p.name.toLowerCase().includes(search.toLowerCase()) || 
           clientMatch.toLowerCase().includes(search.toLowerCase());
  });

  const sortedProjects = [...filteredProjects].sort((a, b) => {
    const marginDifference = (b.final_margin || 0) - (a.final_margin || 0);
    if (marginDifference !== 0) {
      return marginDifference;
    }

    return (b.margin_percentage || 0) - (a.margin_percentage || 0);
  });

  const toggleExpand = (id: string) => {
    setExpandedProjects(prev => ({...prev, [id]: !prev[id]}));
  };

  const invoicesByProject = invoices.reduce<Record<string, Invoice[]>>((groups, invoice) => {
    if (!groups[invoice.project_id]) {
      groups[invoice.project_id] = [];
    }
    groups[invoice.project_id].push(invoice);
    return groups;
  }, {});

  const costsByProject = costs.reduce<Record<string, Cost[]>>((groups, cost) => {
    if (!groups[cost.project_id]) {
      groups[cost.project_id] = [];
    }
    groups[cost.project_id].push(cost);
    return groups;
  }, {});

  const summaryRevenue = filteredProjects.reduce((total, project) => total + (project.total_revenue || 0), 0);
  const summaryCosts = filteredProjects.reduce((total, project) => total + ((project.total_expenses || project.total_costs) || 0), 0);
  const summaryFinalMargin = filteredProjects.reduce((total, project) => total + ((project.final_margin || project.profit) || 0), 0);
  const summaryAverageMargin = filteredProjects.length > 0
    ? filteredProjects.reduce((total, project) => total + (project.margin_percentage || 0), 0) / filteredProjects.length
    : 0;
  const getResolvedCostFileUrl = (cost: Cost) => signedFileUrls[cost.id] || null;
  const getCostFileError = (cost: Cost) => signedFileErrors[cost.id] || null;

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-700 ease-out">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Proyectos</h1>
          <p className="text-muted-foreground text-sm mt-1">Gestiona todos tus proyectos y haz seguimiento de su estado.</p>
        </div>
        <button 
          onClick={() => openModal()}
          className="bg-primary hover:bg-primary/90 text-primary-foreground px-4 py-2 rounded-lg font-medium shadow-lg shadow-primary/25 transition-all flex items-center gap-2 text-sm"
        >
          <Plus className="h-4 w-4" /> Crear proyecto
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="glass rounded-xl p-5 border border-border/50">
          <div className="flex items-start justify-between mb-3">
            <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-500">
              <DollarSign className="h-4 w-4" />
            </div>
            <span className="text-[11px] uppercase tracking-wide text-muted-foreground">
              Ingresos
            </span>
          </div>
          <p className="text-2xl font-semibold tracking-tight">{formatCurrency(summaryRevenue)}</p>
          <p className="text-xs text-muted-foreground mt-1">Revenue consolidado de los proyectos visibles.</p>
        </div>

        <div className="glass rounded-xl p-5 border border-border/50">
          <div className="flex items-start justify-between mb-3">
            <div className={cn(
              "p-2 rounded-lg",
              summaryCosts > 0 ? "bg-destructive/10 text-destructive" : "bg-muted text-muted-foreground"
            )}>
              <DollarSign className="h-4 w-4" />
            </div>
            <span className="text-[11px] uppercase tracking-wide text-muted-foreground">
              Costs
            </span>
          </div>
          <p className="text-2xl font-semibold tracking-tight">{formatCurrency(summaryCosts)}</p>
          <p className="text-xs text-muted-foreground mt-1">Incluye costos únicos y mensuales recurrentes.</p>
        </div>

        <div className="glass rounded-xl p-5 border border-border/50">
          <div className="flex items-start justify-between mb-3">
            <div className={cn(
              "p-2 rounded-lg",
              summaryFinalMargin < 0 ? "bg-destructive/10 text-destructive" : "bg-emerald-500/10 text-emerald-500"
            )}>
              {summaryFinalMargin < 0 ? <TrendingDown className="h-4 w-4" /> : <TrendingUp className="h-4 w-4" />}
            </div>
            <span className="text-[11px] uppercase tracking-wide text-muted-foreground">
              Profit
            </span>
          </div>
          <p className={cn(
            "text-2xl font-semibold tracking-tight",
            summaryFinalMargin < 0 ? "text-destructive" : "text-foreground"
          )}>
            {formatCurrency(summaryFinalMargin)}
          </p>
          <p className="text-xs text-muted-foreground mt-1">Resultado final después de comisión y costos.</p>
        </div>

        <div className="glass rounded-xl p-5 border border-border/50">
          <div className="flex items-start justify-between mb-3">
            <div className="p-2 rounded-lg bg-primary/10 text-primary">
              <Target className="h-4 w-4" />
            </div>
            <span className="text-[11px] uppercase tracking-wide text-muted-foreground">
              Margin
            </span>
          </div>
          <p className="text-2xl font-semibold tracking-tight">{formatPercentage(summaryAverageMargin)}</p>
          <p className="text-xs text-muted-foreground mt-1">Margen promedio de los proyectos visibles.</p>
        </div>
      </div>

      <div className="glass rounded-xl p-4 sm:p-6 overflow-hidden relative">
        <div className="flex flex-col sm:flex-row gap-4 mb-6">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input 
              type="text" 
              placeholder="Buscar proyectos o clientes..." 
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full h-10 rounded-lg bg-background/50 border border-border/50 pl-10 pr-4 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all"
            />
          </div>
          <div className="h-10 px-4 rounded-lg bg-background/50 border border-border/50 text-sm font-medium flex items-center text-muted-foreground">
            Vista financiera por proyecto
          </div>
        </div>

        {loading ? (
          <div className="px-6 py-12 text-center text-muted-foreground">
            <Loader2 className="h-6 w-6 animate-spin mx-auto mb-2 text-primary" />
            Cargando proyectos...
          </div>
        ) : projects.length === 0 ? (
          <div className="px-6 py-12 text-center text-muted-foreground">
            Aún no hay proyectos.
          </div>
        ) : filteredProjects.length === 0 ? (
          <div className="px-6 py-12 text-center text-muted-foreground">
            No se encontraron proyectos.
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {sortedProjects.map((project) => {
                  const isExpanded = expandedProjects[project.id];
                  const projectInvoices = invoicesByProject[project.id] || [];
                  const projectCosts = costsByProject[project.id] || [];
                  const hasOverdueInvoices = projectInvoices.some((invoice) => isInvoiceOverdue(invoice));
                  const totalRevenue = project.total_revenue || 0;
                  const macmovilCommission = project.macmovil_commission || 0;
                  const distributableAmount = project.distributable_amount || 0;
                  const totalExpenses = project.total_expenses || project.total_costs || 0;
                  const finalMargin = project.final_margin || project.profit || 0;
                  const partnerOneShare = project.partner_1_share || 0;
                  const partnerTwoShare = project.partner_2_share || 0;
                  const margin = project.margin_percentage || 0;
                  const clientName = clients.find(c => c.id === project.client_id)?.name || "Cliente desconocido";
                  
                  return (
                  <div
                    key={project.id}
                    className={cn(
                      "glass rounded-2xl border overflow-hidden transition-colors",
                      hasOverdueInvoices
                        ? "border-amber-500/20 bg-amber-500/5"
                        : finalMargin < 0
                          ? "border-destructive/20 bg-destructive/5"
                          : "border-border/50"
                    )}
                  >
                    <div className="p-5 border-b border-border/50">
                      <div className="flex items-start justify-between gap-4">
                        <div className="space-y-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <button onClick={() => toggleExpand(project.id)} className="p-1 hover:bg-muted rounded-md transition-colors text-muted-foreground hover:text-foreground">
                              {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                            </button>
                            <h3 className="text-lg font-semibold tracking-tight">{project.name}</h3>
                            <span className={cn(
                              "px-2.5 py-1 rounded-full text-[10px] font-medium border uppercase tracking-wide",
                              project.status === 'active' ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/20" :
                              project.status === 'completed' ? "bg-blue-500/10 text-blue-500 border-blue-500/20" :
                              "bg-orange-500/10 text-orange-500 border-orange-500/20"
                            )}>
                              {(project.status === 'active' ? 'activo' : project.status === 'completed' ? 'completado' : 'en pausa').toUpperCase()}
                            </span>
                            {finalMargin < 0 && (
                              <span className="inline-flex items-center rounded-full border border-destructive/20 bg-destructive/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-destructive">
                                En riesgo
                              </span>
                            )}
                            {hasOverdueInvoices && (
                              <span className="inline-flex items-center rounded-full border border-amber-500/20 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-600">
                                Facturas vencidas
                              </span>
                            )}
                          </div>
                          <p className="text-sm text-muted-foreground">{clientName}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <button onClick={() => openCostModal(project.id)} className="inline-flex items-center gap-1 rounded-lg border border-border/50 bg-background/60 px-3 py-2 text-xs font-medium hover:bg-muted transition-colors">
                            <Plus className="h-3.5 w-3.5" />
                            Costo
                          </button>
                          <button onClick={() => openModal(project)} className="p-2 text-muted-foreground hover:text-primary transition-colors">
                            <Edit className="h-4 w-4" />
                          </button>
                          <button onClick={() => handleDelete(project.id)} className="p-2 text-muted-foreground hover:text-destructive transition-colors">
                            <Trash className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
                        <div className="rounded-xl border border-border/50 bg-background/60 p-4">
                          <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Revenue</p>
                          <p className="mt-2 text-lg font-semibold text-emerald-500">{formatCurrency(totalRevenue)}</p>
                        </div>
                        <div className="rounded-xl border border-border/50 bg-background/60 p-4">
                          <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Costs</p>
                          <p className="mt-2 text-lg font-semibold text-destructive">{formatCurrency(totalExpenses)}</p>
                        </div>
                        <div className="rounded-xl border border-border/50 bg-background/60 p-4">
                          <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Profit</p>
                          <p className={cn(
                            "mt-2 text-lg font-semibold",
                            finalMargin < 0 ? "text-destructive" : "text-emerald-500"
                          )}>
                            {formatCurrency(finalMargin)}
                          </p>
                        </div>
                        <div className="rounded-xl border border-border/50 bg-background/60 p-4">
                          <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Margin</p>
                          <p className="mt-2 text-lg font-semibold">{formatPercentage(margin)}</p>
                        </div>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="bg-muted/5">
                          <div className="border-b border-border/50 p-6">
                            <h4 className="text-xs font-semibold uppercase text-muted-foreground mb-4">
                              Resumen financiero
                            </h4>
                            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
                              <div className="rounded-xl border border-border/50 bg-background/70 p-4">
                                <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Total revenue</p>
                                <p className="mt-2 text-lg font-semibold text-emerald-500">{formatCurrency(totalRevenue)}</p>
                              </div>
                              <div className="rounded-xl border border-border/50 bg-background/70 p-4">
                                <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Macmovil commission</p>
                                <p className="mt-2 text-lg font-semibold text-blue-500">{formatCurrency(macmovilCommission)}</p>
                              </div>
                              <div className="rounded-xl border border-border/50 bg-background/70 p-4">
                                <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Distributable amount</p>
                                <p className="mt-2 text-lg font-semibold text-foreground">{formatCurrency(distributableAmount)}</p>
                              </div>
                              <div className="rounded-xl border border-border/50 bg-background/70 p-4">
                                <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Expenses</p>
                                <p className="mt-2 text-lg font-semibold text-destructive">{formatCurrency(totalExpenses)}</p>
                              </div>
                              <div className="rounded-xl border border-border/50 bg-background/70 p-4">
                                <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Final margin</p>
                                <p className={cn(
                                  "mt-2 text-lg font-semibold",
                                  finalMargin < 0 ? "text-destructive" : "text-emerald-500"
                                )}>
                                  {formatCurrency(finalMargin)}
                                </p>
                              </div>
                              <div className="rounded-xl border border-border/50 bg-background/70 p-4">
                                <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Partner shares</p>
                                <p className="mt-2 text-sm font-semibold text-foreground">
                                  Socio 1: {formatCurrency(partnerOneShare)}
                                </p>
                                <p className="mt-1 text-sm font-semibold text-foreground">
                                  Socio 2: {formatCurrency(partnerTwoShare)}
                                </p>
                              </div>
                            </div>
                          </div>
                          <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-border/50">
                              
                              {/* Invoices Panel */}
                              <div className="p-6">
                                  <h4 className="text-xs font-semibold uppercase text-muted-foreground mb-4 flex items-center gap-1.5">
                                    <FileText className="h-3.5 w-3.5"/> Facturas relacionadas
                                  </h4>
                                  {projectInvoices.length === 0 ? (
                                     <p className="text-sm text-muted-foreground">Aún no hay facturas asociadas a este proyecto.</p>
                                  ) : (
                                     <div className="grid gap-2">
                                       {projectInvoices.map(inv => (
                                         <div key={inv.id} className="flex items-center justify-between bg-background border border-border/50 rounded-lg p-3">
                                           <div className="flex flex-col gap-1">
                                             <span className="font-semibold text-sm">{formatCurrency(inv.amount)}</span>
                                             <span className="text-xs text-muted-foreground font-medium">{inv.description || "Factura estándar"}</span>
                                           </div>
                                           <div className="flex items-center gap-4">
                                              <div className="flex flex-col text-right gap-1">
                                                  <span className="text-xs text-muted-foreground">Vence: {inv.due_date}</span>
                                                  <span className={cn(
                                                    "inline-block px-2 py-0.5 rounded-full text-[10px] font-medium border ml-auto",
                                                    isInvoiceOverdue(inv) || inv.status === 'overdue'
                                                      ? "bg-destructive/10 text-destructive border-destructive/20"
                                                      : inv.status === 'paid'
                                                        ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/20"
                                                        : "bg-blue-500/10 text-blue-500 border-blue-500/20"
                                                  )}>{(isInvoiceOverdue(inv) ? 'vencida' : inv.status === 'paid' ? 'pagada' : inv.status === 'pending' ? 'pendiente' : inv.status).toUpperCase()}</span>
                                              </div>
                                           </div>
                                         </div>
                                       ))}
                                     </div>
                                  )}
                              </div>

                              {/* Costs Panel */}
                              <div className="p-6">
                                  <div className="flex items-center justify-between mb-4">
                                    <h4 className="text-xs font-semibold uppercase text-muted-foreground flex items-center gap-1.5"><DollarSign className="h-3.5 w-3.5"/> Costos relacionados</h4>
                                    <button onClick={() => openCostModal(project.id)} className="text-xs font-medium text-primary hover:text-primary/80 transition-colors flex items-center gap-1">
                                      <Plus className="h-3 w-3" /> Agregar costo
                                    </button>
                                  </div>
                                  {projectCosts.length === 0 ? (
                                    <p className="text-sm text-muted-foreground">Aún no hay costos asociados a este proyecto.</p>
                                  ) : (
                                    <div className="grid gap-2">
                                      {projectCosts.map(cost => (
                                        <div key={cost.id} className="group flex items-center justify-between gap-4 bg-background border border-border/50 rounded-lg p-3">
                                          <div className="flex flex-col gap-1">
                                            <span className="font-semibold text-sm text-destructive">{getCostAmountLabel(cost)}</span>
                                            <span className="text-xs text-muted-foreground font-medium">{getCostDescription(cost)}</span>
                                            <div className="flex flex-wrap gap-2 pt-1">
                                              <span className="inline-flex w-fit rounded-full border border-border/50 bg-background px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                                                {getCostCurrency(cost)}
                                              </span>
                                              <span className="inline-flex w-fit rounded-full border border-border/50 bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                                                {getCostType(cost)}
                                              </span>
                                              {isRecurringTemplate(cost) && (
                                                <span className="inline-flex items-center gap-1 rounded-full border border-blue-500/20 bg-blue-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-blue-500">
                                                  <Repeat className="h-3 w-3" />
                                                  Plantilla mensual
                                                </span>
                                              )}
                                              {isGeneratedRecurringCost(cost) && (
                                                <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/20 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-600">
                                                  <Repeat className="h-3 w-3" />
                                                  Cargo generado
                                                </span>
                                              )}
                                              {cost.generated_for_month && (
                                                <span className="inline-flex rounded-full border border-border/50 bg-background px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                                                  {formatRecurringMonth(cost.generated_for_month)}
                                                </span>
                                              )}
                                              {getCostExchangeLabel(cost) && (
                                                <span className="inline-flex rounded-full border border-border/50 bg-background px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                                                  {getCostExchangeLabel(cost)}
                                                </span>
                                              )}
                                            </div>
                                            {getCostFileUrl(cost) && (
                                              <div className="pt-2">
                                                {getResolvedCostFileUrl(cost) ? (
                                                  isImageAttachment(cost) ? (
                                                    <a
                                                      href={getResolvedCostFileUrl(cost) || '#'}
                                                      target="_blank"
                                                      rel="noreferrer"
                                                      className="block"
                                                    >
                                                      <img
                                                        src={getResolvedCostFileUrl(cost) || ''}
                                                        alt={getCostFileName(cost) || getCostDescription(cost)}
                                                        className="h-20 w-20 rounded-lg border border-border/50 object-cover"
                                                      />
                                                    </a>
                                                  ) : (
                                                    <a
                                                      href={getResolvedCostFileUrl(cost) || '#'}
                                                      target="_blank"
                                                      rel="noreferrer"
                                                      className="inline-flex items-center gap-2 text-xs font-medium text-primary hover:text-primary/80 transition-colors"
                                                    >
                                                      <FileText className="h-3.5 w-3.5" />
                                                      {getCostFileName(cost) || 'Ver archivo'}
                                                    </a>
                                                  )
                                                ) : (
                                                  <span className="text-xs text-muted-foreground">
                                                    {getCostFileError(cost) ? 'Archivo no disponible' : 'Generando enlace...'}
                                                  </span>
                                                )}
                                              </div>
                                            )}
                                          </div>
                                          {getResolvedCostFileUrl(cost) && (
                                            <a
                                              href={getResolvedCostFileUrl(cost) || '#'}
                                              target="_blank"
                                              rel="noreferrer"
                                              className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:text-primary/80 transition-colors whitespace-nowrap"
                                            >
                                              <Download className="h-3.5 w-3.5" />
                                              Descargar
                                            </a>
                                          )}
                                          <div className="flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                                            <button
                                              onClick={() => openCostModal(project.id, cost)}
                                              className="p-1.5 text-muted-foreground hover:text-primary transition-colors"
                                            >
                                              <Edit className="h-4 w-4" />
                                            </button>
                                            <button
                                              onClick={() => handleCostDelete(cost)}
                                              className="p-1.5 text-muted-foreground hover:text-destructive transition-colors"
                                            >
                                              <Trash className="h-4 w-4" />
                                            </button>
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                              </div>

                          </div>
                      </div>
                    )}
                  </div>
                  );
                })}
          </div>
        )}
      </div>

      {/* Modal Overlay & Form */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="glass w-full max-w-md rounded-2xl shadow-2xl overflow-hidden border border-border/50 animate-in zoom-in-95 duration-200">
            <div className="p-6 border-b border-border/50 flex justify-between items-center bg-muted/20">
              <h2 className="text-lg font-semibold">{editingProject ? 'Editar proyecto' : 'Crear proyecto'}</h2>
              <button onClick={() => setIsModalOpen(false)} className="text-muted-foreground hover:text-foreground">
                <X className="h-5 w-5" />
              </button>
            </div>
            
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">Nombre del proyecto</label>
                <input 
                  type="text" 
                  value={formData.name}
                  onChange={(e) => setFormData({...formData, name: e.target.value})}
                  className={cn(
                    "w-full h-10 px-3 rounded-lg bg-background border text-sm focus:outline-none focus:ring-2 transition-all",
                    formErrors.name ? "border-destructive focus:ring-destructive/40" : "border-border/50 focus:ring-primary/40"
                  )}
                  placeholder="Ej. Rediseño del sitio web"
                />
                {formErrors.name && <p className="text-xs text-destructive">{formErrors.name}</p>}
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">Cliente</label>
                <select 
                  value={formData.client_id}
                  onChange={(e) => setFormData({...formData, client_id: e.target.value})}
                  className={cn(
                    "w-full h-10 px-3 rounded-lg bg-background border text-sm focus:outline-none focus:ring-2 transition-all appearance-none",
                    formErrors.client_id ? "border-destructive focus:ring-destructive/40" : "border-border/50 focus:ring-primary/40",
                    !formData.client_id && "text-muted-foreground"
                  )}
                >
                  <option value="" disabled>Selecciona un cliente...</option>
                  {clients.map(c => (
                     <option key={c.id} value={c.id}>{c.name} {c.company ? `(${c.company})` : ''}</option>
                  ))}
                </select>
                {formErrors.client_id && <p className="text-xs text-destructive">{formErrors.client_id}</p>}
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">Descripción (opcional)</label>
                <textarea 
                  value={formData.description}
                  onChange={(e) => setFormData({...formData, description: e.target.value})}
                  rows={3}
                  className="w-full p-3 rounded-lg bg-background border border-border/50 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all resize-none"
                  placeholder="Breve descripción del proyecto"
                />
              </div>

              <div className="space-y-2 flex flex-col">
                <label className="text-sm font-medium text-foreground">Estado</label>
                <select 
                  value={formData.status}
                  onChange={(e) => setFormData({...formData, status: e.target.value})}
                  className="h-10 px-3 rounded-lg bg-background border border-border/50 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all appearance-none"
                >
                  <option value="active">Activo</option>
                  <option value="completed">Completado</option>
                  <option value="on-hold">En pausa</option>
                </select>
              </div>

              <div className="pt-4 flex gap-3 justify-end">
                <button 
                  type="button" 
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-lg text-sm font-medium hover:bg-muted transition-colors"
                >
                  Cancelar
                </button>
                <button 
                  type="submit" 
                  disabled={isSubmitting}
                  className="bg-primary hover:bg-primary/90 text-primary-foreground px-4 py-2 rounded-lg text-sm font-medium shadow-md transition-all flex items-center justify-center min-w-[100px]"
                >
                  {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Guardar proyecto'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Cost Modal */}
      {isCostModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="glass flex max-h-[85vh] w-full max-w-sm flex-col rounded-2xl shadow-2xl overflow-hidden border border-border/50 animate-in zoom-in-95 duration-200">
            <div className="flex shrink-0 items-center justify-between border-b border-border/50 bg-muted/20 p-6">
              <h2 className="text-lg font-semibold flex items-center gap-2"><DollarSign className="h-5 w-5 text-destructive" /> {editingCost ? 'Editar costo' : 'Agregar costo'}</h2>
              <button onClick={() => { setIsCostModalOpen(false); setEditingCost(null); }} className="text-muted-foreground hover:text-foreground">
                <X className="h-5 w-5" />
              </button>
            </div>
            
            <form onSubmit={handleCostSubmit} className="flex min-h-0 flex-1 flex-col">
              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-6">
              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">Descripción</label>
                <input 
                  type="text" 
                  value={costFormData.description}
                  onChange={(e) => setCostFormData({...costFormData, description: e.target.value})}
                  className={cn(
                    "w-full h-10 px-3 rounded-lg bg-background border text-sm focus:outline-none focus:ring-2 transition-all",
                    costFormErrors.description ? "border-destructive focus:ring-destructive/40" : "border-border/50 focus:ring-primary/40"
                  )}
                  placeholder="Ej. Hosting del servidor"
                />
                {costFormErrors.description && <p className="text-xs text-destructive">{costFormErrors.description}</p>}
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">Tipo</label>
                <select
                  value={costFormData.type}
                  onChange={(e) => setCostFormData({...costFormData, type: e.target.value})}
                  className={cn(
                    "w-full h-10 px-3 rounded-lg bg-background border text-sm focus:outline-none focus:ring-2 transition-all appearance-none",
                    costFormErrors.type ? "border-destructive focus:ring-destructive/40" : "border-border/50 focus:ring-primary/40",
                    !costFormData.type && "text-muted-foreground"
                  )}
                >
                  <option value="" disabled>Selecciona un tipo...</option>
                  <option value="subscription">Subscription</option>
                  <option value="honorarios">Honorarios</option>
                  <option value="compra">Compra</option>
                  <option value="servicio">Servicio</option>
                  <option value="otros">Otros</option>
                </select>
                {costFormErrors.type && <p className="text-xs text-destructive">{costFormErrors.type}</p>}
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">Moneda</label>
                <select
                  value={costFormData.currency}
                  onChange={(e) => setCostFormData({
                    ...costFormData,
                    currency: e.target.value as 'CLP' | 'USD',
                    amount: e.target.value === 'USD' ? '' : costFormData.amount,
                    amount_usd: e.target.value === 'USD' ? costFormData.amount_usd : '',
                    exchange_rate: e.target.value === 'USD' ? costFormData.exchange_rate : '',
                  })}
                  className="w-full h-10 px-3 rounded-lg bg-background border border-border/50 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all appearance-none"
                >
                  <option value="CLP">CLP</option>
                  <option value="USD">USD</option>
                </select>
                <p className="text-xs text-muted-foreground">
                  {costFormData.currency === 'USD'
                    ? 'USD = valor base de la suscripción.'
                    : 'CLP = monto real pagado.'}
                </p>
              </div>

              {!editingCost || !isGeneratedRecurringCost(editingCost) ? (
                <label className="flex items-center gap-3 rounded-xl border border-border/50 bg-background/50 px-3 py-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={costFormData.is_recurring}
                    onChange={(e) => setCostFormData({...costFormData, is_recurring: e.target.checked})}
                    className="h-4 w-4 rounded border-border/50"
                  />
                  <div className="flex-1">
                    <p className="text-sm font-medium text-foreground">Costo recurrente mensual</p>
                    <p className="text-xs text-muted-foreground">Las futuras generaciones mensuales usarán los valores actuales de esta plantilla.</p>
                  </div>
                </label>
              ) : (
                <div className="rounded-xl border border-amber-500/20 bg-amber-500/10 px-3 py-3 text-xs text-amber-700">
                  Este costo es una generación mensual. Puedes editar este registro sin cambiar la plantilla recurrente.
                </div>
              )}

              {costFormData.currency === 'USD' ? (
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-foreground">Monto (USD)</label>
                    <input 
                      type="number" 
                      step="0.01"
                      value={costFormData.amount_usd}
                      onChange={(e) => setCostFormData({...costFormData, amount_usd: e.target.value})}
                      className={cn(
                        "w-full h-10 px-3 rounded-lg bg-background border text-sm focus:outline-none focus:ring-2 transition-all",
                        costFormErrors.amount_usd ? "border-destructive focus:ring-destructive/40" : "border-border/50 focus:ring-primary/40"
                      )}
                      placeholder="Ej. 120.50"
                    />
                    {costFormErrors.amount_usd && <p className="text-xs text-destructive">{costFormErrors.amount_usd}</p>}
                  </div>

                  <div className="space-y-2">
                    <label className="text-sm font-medium text-foreground">Tipo de cambio</label>
                    <input 
                      type="number" 
                      step="1"
                      value={costFormData.exchange_rate}
                      onChange={(e) => setCostFormData({...costFormData, exchange_rate: e.target.value})}
                      className={cn(
                        "w-full h-10 px-3 rounded-lg bg-background border text-sm focus:outline-none focus:ring-2 transition-all",
                        costFormErrors.exchange_rate ? "border-destructive focus:ring-destructive/40" : "border-border/50 focus:ring-primary/40"
                      )}
                      placeholder="Ej. 950"
                    />
                    {costFormErrors.exchange_rate && <p className="text-xs text-destructive">{costFormErrors.exchange_rate}</p>}
                    <p className="text-xs text-muted-foreground">Tipo de cambio usado: CLP por cada USD.</p>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <label className="text-sm font-medium text-foreground">Monto (CLP)</label>
                  <input 
                    type="number" 
                    step="1"
                    value={costFormData.amount}
                    onChange={(e) => setCostFormData({...costFormData, amount: e.target.value})}
                    className={cn(
                      "w-full h-10 px-3 rounded-lg bg-background border text-sm focus:outline-none focus:ring-2 transition-all",
                      costFormErrors.amount ? "border-destructive focus:ring-destructive/40" : "border-border/50 focus:ring-primary/40"
                    )}
                    placeholder="Ej. 50000"
                  />
                  {costFormErrors.amount && <p className="text-xs text-destructive">{costFormErrors.amount}</p>}
                </div>
              )}

              {costFormData.currency === 'USD' && costFormData.amount_usd && costFormData.exchange_rate && !isNaN(Number(costFormData.amount_usd)) && !isNaN(Number(costFormData.exchange_rate)) && (
                <div className="rounded-xl border border-border/50 bg-background/50 px-3 py-3 text-xs text-muted-foreground">
                  Valor base de la suscripción: <span className="font-semibold text-foreground">{formatUsdCurrency(Number(costFormData.amount_usd))}</span>
                  <br />
                  Tipo de cambio usado: <span className="font-semibold text-foreground">{formatClpNumber(Number(costFormData.exchange_rate))} CLP/USD</span>
                  <br />
                  ≈ <span className="font-semibold text-foreground">{formatCurrency(Number(costFormData.amount_usd) * Number(costFormData.exchange_rate))} CLP</span>
                </div>
              )}

              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">Archivo (PDF o JPG)</label>
                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,application/pdf,image/jpeg"
                  onChange={(e) => setCostFile(e.target.files?.[0] || null)}
                  className="block w-full text-sm text-muted-foreground file:mr-3 file:rounded-lg file:border-0 file:bg-muted file:px-3 file:py-2 file:text-sm file:font-medium file:text-foreground hover:file:bg-muted/80"
                />
                <p className="text-xs text-muted-foreground">
                  {costFile ? `Seleccionado: ${costFile.name}` : 'Opcional. Sube un comprobante simple para este gasto.'}
                </p>
                {costFile && !isSupportedCostFile(costFile) && (
                  <p className="text-xs text-destructive">Solo se permiten archivos PDF o JPG.</p>
                )}
              </div>
              </div>

              <div className="flex shrink-0 justify-end gap-3 border-t border-border/50 bg-background/95 p-6 backdrop-blur">
                <button 
                  type="button" 
                  onClick={() => {
                    setIsCostModalOpen(false);
                    setEditingCost(null);
                    setCostFile(null);
                  }}
                  className="px-4 py-2 rounded-lg text-sm font-medium hover:bg-muted transition-colors"
                >
                  Cancelar
                </button>
                <button 
                  type="submit" 
                  disabled={isSubmittingCost}
                  className="bg-destructive hover:bg-destructive/90 text-destructive-foreground px-4 py-2 rounded-lg text-sm font-medium shadow-md transition-all flex items-center justify-center min-w-[100px]"
                >
                  {isSubmittingCost ? <Loader2 className="h-4 w-4 animate-spin" /> : editingCost ? 'Guardar cambios' : 'Guardar costo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
