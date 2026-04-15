"use client";

import React, { useEffect, useState } from 'react';
import { Cost, Project } from '@/types';
import { Search, Plus, Edit, Trash, X, Loader2, FileText, Wallet, Repeat, Download } from 'lucide-react';
import { cn } from '@/lib/utils';
import { createClient as createSupabaseClient } from '@/lib/supabase/client';
import { createSignedCostUrlMap } from '@/lib/cost-file-urls';

const COST_ATTACHMENTS_BUCKET = 'expenses';
const STORAGE_BUCKET_ERROR = `Storage bucket not configured. Create bucket '${COST_ATTACHMENTS_BUCKET}' in Supabase.`;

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

const formatDate = (value?: string | null) => {
  if (!value) {
    return '-';
  }

  return new Date(value).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
};

const getCostDescription = (cost: Cost) => cost.description || ((cost as Cost & { name?: string | null }).name) || 'Costo sin descripción';
const getCostType = (cost: Cost) => cost.type || ((cost as Cost & { category?: string | null }).category) || 'Sin tipo';
const getCostFileUrl = (cost: Cost) => cost.file_url || null;
const getCostFileName = (cost: Cost) => {
  const fileUrl = getCostFileUrl(cost);
  if (!fileUrl) return null;
  const lastSegment = fileUrl.split('/').pop();
  return lastSegment ? decodeURIComponent(lastSegment) : null;
};
const isImageAttachment = (cost: Cost) => /\.jpe?g(?:$|\?)/i.test(getCostFileUrl(cost) || '');
const isGeneratedRecurringCost = (cost: Cost) => Boolean(cost.recurring_parent_id);
const isRecurringTemplate = (cost: Cost) => !cost.recurring_parent_id && (Boolean(cost.is_recurring) || cost.recurring_interval === 'monthly');
const isSupportedCostFile = (file: File) => ['application/pdf', 'image/jpeg'].includes(file.type);
const sanitizeFileName = (name: string) => name.replace(/[^a-zA-Z0-9._-]/g, '-');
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
    console.log('Filtering deleted cost from CostsPage:', {
      costId: cost.id,
      deleted_at: (cost as Cost & { deleted_at?: string | null }).deleted_at,
    });
  }

  return shouldKeep;
};

const getDefaultFormData = () => ({
  project_id: '',
  description: '',
  type: '',
  amount: '',
  currency: 'CLP' as 'CLP' | 'USD',
  amount_usd: '',
  exchange_rate: '',
  is_recurring: false,
});

const getDefaultFormErrors = () => ({
  project_id: '',
  description: '',
  type: '',
  amount: '',
  amount_usd: '',
  exchange_rate: '',
});

export default function CostsPage() {
  const supabase = createSupabaseClient();
  const [costs, setCosts] = useState<Cost[]>([]);
  const [signedFileUrls, setSignedFileUrls] = useState<Record<string, string | null>>({});
  const [signedFileErrors, setSignedFileErrors] = useState<Record<string, string>>({});
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCost, setEditingCost] = useState<Cost | null>(null);
  const [formData, setFormData] = useState(getDefaultFormData());
  const [formErrors, setFormErrors] = useState(getDefaultFormErrors());
  const [costFile, setCostFile] = useState<File | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [costRes, projectRes] = await Promise.all([
        fetch('/api/costs'),
        fetch('/api/projects'),
      ]);

      if (!costRes.ok) {
        throw new Error(`Failed to load costs (${costRes.status})`);
      }

      if (!projectRes.ok) {
        throw new Error(`Failed to load projects (${projectRes.status})`);
      }

      const costData = await costRes.json();
      const projectData = await projectRes.json();
      const activeCosts = (costData.costs || []).filter(isActiveCost);
      const signedFiles = await createSignedCostUrlMap(supabase, activeCosts);

      setCosts(activeCosts);
      setSignedFileUrls(signedFiles.signedUrls);
      setSignedFileErrors(signedFiles.errors);
      setProjects(projectData.projects || []);
    } catch (error) {
      console.error("Failed to load costs:", error);
    } finally {
      setLoading(false);
    }
  };

  const validateForm = () => {
    let valid = true;
    const errors = getDefaultFormErrors();
    if (!formData.project_id.trim()) { errors.project_id = 'El proyecto es obligatorio'; valid = false; }
    if (!formData.description.trim()) { errors.description = 'La descripción es obligatoria'; valid = false; }
    if (!formData.type.trim()) { errors.type = 'El tipo es obligatorio'; valid = false; }
    if (formData.currency === 'USD') {
      if (!formData.amount_usd || isNaN(Number(formData.amount_usd))) { errors.amount_usd = 'El monto en USD debe ser válido'; valid = false; }
      if (!formData.exchange_rate || isNaN(Number(formData.exchange_rate))) { errors.exchange_rate = 'El tipo de cambio debe ser válido'; valid = false; }
    } else if (!formData.amount || isNaN(Number(formData.amount))) {
      errors.amount = 'El monto debe ser válido';
      valid = false;
    }
    setFormErrors(errors);
    return valid;
  };

  const openModal = (cost?: Cost) => {
    setEditingCost(cost || null);
    setFormData({
      project_id: cost?.project_id || '',
      description: cost?.description || ((cost as Cost & { name?: string | null } | undefined)?.name) || '',
      type: cost?.type || ((cost as Cost & { category?: string | null } | undefined)?.category) || '',
      amount: cost && getCostCurrency(cost) === 'CLP' ? String(cost.amount) : '',
      currency: cost ? getCostCurrency(cost) : 'CLP',
      amount_usd: cost?.amount_usd ? String(cost.amount_usd) : '',
      exchange_rate: cost?.exchange_rate ? String(cost.exchange_rate) : '',
      is_recurring: isRecurringTemplate(cost || {} as Cost),
    });
    setFormErrors(getDefaultFormErrors());
    setCostFile(null);
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;
    setIsSubmitting(true);
    let uploadedFilePath: string | null = null;
    const previousFileUrl = editingCost?.file_url || null;

    try {
      let fileUrl = previousFileUrl;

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
        const filePath = `expenses/${formData.project_id}/${safeFileName}`;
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
        fileUrl = publicUrlData.publicUrl;
      }

      const costId = editingCost?.id;
      const requestUrl = costId ? `/api/costs/${costId}` : '/api/costs';
      console.log('Submitting cost form:', { editing: Boolean(costId), requestUrl, costId, formData });

      const res = await fetch(requestUrl, {
        method: editingCost ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...formData,
          file_url: fileUrl,
        }),
      });

      const payload = await res.json().catch(() => null);
      console.log('Cost save response:', { status: res.status, ok: res.ok, payload });

      if (!res.ok) {
        if (uploadedFilePath) {
          await supabase.storage.from(COST_ATTACHMENTS_BUCKET).remove([uploadedFilePath]);
        }
        throw new Error(payload?.error || `Failed to save cost (${res.status})`);
      }

      setIsModalOpen(false);
      setEditingCost(null);
      setFormData(getDefaultFormData());
      setFormErrors(getDefaultFormErrors());
      setCostFile(null);
      await fetchData();
    } catch (error: any) {
      if (uploadedFilePath) {
        await supabase.storage.from(COST_ATTACHMENTS_BUCKET).remove([uploadedFilePath]);
      }
      alert(`Request failed: ${error.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (cost: Cost) => {
    if (!confirm('Are you sure you want to delete this cost?')) return;
    try {
      console.log('Deleting cost:', { costId: cost.id, cost });
      const res = await fetch(`/api/costs/${cost.id}`, { method: 'DELETE' });
      const payload = await res.json().catch(() => null);
      console.log('Cost delete response:', { status: res.status, ok: res.ok, payload });

      if (!res.ok) {
        alert(`Failed to delete cost: ${payload?.error || 'Unknown error'}`);
        return;
      }

      await fetchData();
    } catch (error: any) {
      console.error(error);
      alert(`Request failed: ${error.message}`);
    }
  };

  const filteredCosts = costs.filter((cost) => {
    const projectName = projects.find((project) => project.id === cost.project_id)?.name || '';
    const searchText = `${getCostDescription(cost)} ${getCostType(cost)} ${projectName}`.toLowerCase();
    return searchText.includes(search.toLowerCase());
  });

  const getResolvedCostFileUrl = (cost: Cost) => signedFileUrls[cost.id] || null;
  const getCostFileError = (cost: Cost) => signedFileErrors[cost.id] || null;

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-700 ease-out">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Costos</h1>
          <p className="text-muted-foreground text-sm mt-1">Registra y administra todos los costos de tus proyectos desde una vista global.</p>
        </div>
        <button
          onClick={() => openModal()}
          className="bg-primary hover:bg-primary/90 text-primary-foreground px-4 py-2 rounded-lg font-medium shadow-lg shadow-primary/25 transition-all flex items-center gap-2 text-sm"
        >
          <Plus className="h-4 w-4" /> Crear costo
        </button>
      </div>

      <div className="glass rounded-xl p-4 sm:p-6 overflow-hidden relative">
        <div className="flex flex-col sm:flex-row gap-4 mb-6">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input
              type="text"
              placeholder="Buscar por costo, tipo o proyecto..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full h-10 rounded-lg bg-background/50 border border-border/50 pl-10 pr-4 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all"
            />
          </div>
        </div>

        <div className="overflow-x-auto rounded-lg border border-border/50">
          <table className="w-full text-sm text-left">
            <thead className="bg-muted/50 text-muted-foreground uppercase text-xs font-semibold">
              <tr>
                <th className="px-6 py-4">Monto</th>
                <th className="px-6 py-4">Descripción</th>
                <th className="px-6 py-4">Tipo</th>
                <th className="px-6 py-4">Proyecto</th>
                <th className="px-6 py-4">Creado</th>
                <th className="px-6 py-4">Archivo</th>
                <th className="px-6 py-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-muted-foreground">
                    <Loader2 className="h-6 w-6 animate-spin mx-auto mb-2 text-primary" />
                    Cargando costos...
                  </td>
                </tr>
              ) : costs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-muted-foreground">
                    Aún no hay costos. Haz clic en "Crear costo" para agregar uno.
                  </td>
                </tr>
              ) : filteredCosts.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-muted-foreground">
                    No se encontraron costos.
                  </td>
                </tr>
              ) : (
                filteredCosts.map((cost) => {
                  const project = projects.find((item) => item.id === cost.project_id);
                  return (
                    <tr key={cost.id} className="transition-colors group hover:bg-muted/20">
                      <td className="px-6 py-4">
                        <div className="flex flex-col gap-1">
                          <span className="font-semibold text-destructive">{getCostAmountLabel(cost)}</span>
                          {getCostExchangeLabel(cost) && (
                            <span className="text-[11px] text-muted-foreground">{getCostExchangeLabel(cost)}</span>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex flex-col gap-1">
                          <span className="font-medium text-foreground">{getCostDescription(cost)}</span>
                          <div className="flex flex-wrap gap-2">
                            <span className="inline-flex items-center rounded-full border border-border/50 bg-background px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                              {getCostCurrency(cost)}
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
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-muted-foreground">{getCostType(cost)}</td>
                      <td className="px-6 py-4 text-muted-foreground">{project?.name || 'Proyecto desconocido'}</td>
                      <td className="px-6 py-4 text-muted-foreground">{formatDate(cost.created_at)}</td>
                      <td className="px-6 py-4">
                        {getCostFileUrl(cost) ? (
                          getResolvedCostFileUrl(cost) ? (
                          isImageAttachment(cost) ? (
                            <a href={getResolvedCostFileUrl(cost) || '#'} target="_blank" rel="noreferrer" className="block">
                              <img
                                src={getResolvedCostFileUrl(cost) || ''}
                                alt={getCostFileName(cost) || getCostDescription(cost)}
                                className="h-12 w-12 rounded-lg border border-border/50 object-cover"
                              />
                            </a>
                          ) : (
                            <a href={getResolvedCostFileUrl(cost) || '#'} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 text-xs font-medium text-primary hover:text-primary/80 transition-colors">
                              <FileText className="h-3.5 w-3.5" />
                              {getCostFileName(cost) || 'Ver archivo'}
                            </a>
                          )
                          ) : (
                            <span className="text-xs text-muted-foreground">
                              {getCostFileError(cost) ? 'Archivo no disponible' : 'Generando enlace...'}
                            </span>
                          )
                        ) : (
                          <span className="text-xs text-muted-foreground">Sin archivo</span>
                        )}
                      </td>
                      <td className="px-6 py-4 text-right">
                        <div className="flex items-center justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                          {getResolvedCostFileUrl(cost) && (
                            <a href={getResolvedCostFileUrl(cost) || '#'} target="_blank" rel="noreferrer" className="p-1.5 text-muted-foreground hover:text-primary transition-colors">
                              <Download className="h-4 w-4" />
                            </a>
                          )}
                          <button onClick={() => openModal(cost)} className="p-1.5 text-muted-foreground hover:text-primary transition-colors">
                            <Edit className="h-4 w-4" />
                          </button>
                          <button onClick={() => handleDelete(cost)} className="p-1.5 text-muted-foreground hover:text-destructive transition-colors">
                            <Trash className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="glass flex max-h-[85vh] w-full max-w-md flex-col rounded-2xl shadow-2xl overflow-hidden border border-border/50 animate-in zoom-in-95 duration-200">
            <div className="flex shrink-0 items-center justify-between border-b border-border/50 bg-muted/20 p-6">
              <h2 className="text-lg font-semibold flex items-center gap-2"><Wallet className="h-5 w-5 text-destructive" /> {editingCost ? 'Editar costo' : 'Crear costo'}</h2>
              <button onClick={() => { setIsModalOpen(false); setEditingCost(null); setCostFile(null); }} className="text-muted-foreground hover:text-foreground">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-6">
              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">Proyecto</label>
                <select
                  value={formData.project_id}
                  onChange={(e) => setFormData({ ...formData, project_id: e.target.value })}
                  className={cn(
                    "w-full h-10 px-3 rounded-lg bg-background border text-sm focus:outline-none focus:ring-2 transition-all appearance-none",
                    formErrors.project_id ? "border-destructive focus:ring-destructive/40" : "border-border/50 focus:ring-primary/40",
                    !formData.project_id && "text-muted-foreground"
                  )}
                >
                  <option value="" disabled>Selecciona un proyecto...</option>
                  {projects.map((project) => (
                    <option key={project.id} value={project.id}>{project.name}</option>
                  ))}
                </select>
                {formErrors.project_id && <p className="text-xs text-destructive">{formErrors.project_id}</p>}
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">Descripción</label>
                <input
                  type="text"
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className={cn(
                    "w-full h-10 px-3 rounded-lg bg-background border text-sm focus:outline-none focus:ring-2 transition-all",
                    formErrors.description ? "border-destructive focus:ring-destructive/40" : "border-border/50 focus:ring-primary/40"
                  )}
                  placeholder="Ej. Hosting del servidor"
                />
                {formErrors.description && <p className="text-xs text-destructive">{formErrors.description}</p>}
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">Tipo</label>
                <select
                  value={formData.type}
                  onChange={(e) => setFormData({ ...formData, type: e.target.value })}
                  className={cn(
                    "w-full h-10 px-3 rounded-lg bg-background border text-sm focus:outline-none focus:ring-2 transition-all appearance-none",
                    formErrors.type ? "border-destructive focus:ring-destructive/40" : "border-border/50 focus:ring-primary/40",
                    !formData.type && "text-muted-foreground"
                  )}
                >
                  <option value="" disabled>Selecciona un tipo...</option>
                  <option value="subscription">Subscription</option>
                  <option value="honorarios">Honorarios</option>
                  <option value="compra">Compra</option>
                  <option value="servicio">Servicio</option>
                  <option value="otros">Otros</option>
                </select>
                {formErrors.type && <p className="text-xs text-destructive">{formErrors.type}</p>}
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">Moneda</label>
                <select
                  value={formData.currency}
                  onChange={(e) => setFormData({
                    ...formData,
                    currency: e.target.value as 'CLP' | 'USD',
                    amount: e.target.value === 'USD' ? '' : formData.amount,
                    amount_usd: e.target.value === 'USD' ? formData.amount_usd : '',
                    exchange_rate: e.target.value === 'USD' ? formData.exchange_rate : '',
                  })}
                  className="w-full h-10 px-3 rounded-lg bg-background border border-border/50 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all appearance-none"
                >
                  <option value="CLP">CLP</option>
                  <option value="USD">USD</option>
                </select>
                <p className="text-xs text-muted-foreground">
                  {formData.currency === 'USD'
                    ? 'USD = valor base de la suscripción.'
                    : 'CLP = monto real pagado.'}
                </p>
              </div>

              <label className="flex items-center gap-3 rounded-xl border border-border/50 bg-background/50 px-3 py-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formData.is_recurring}
                  onChange={(e) => setFormData({ ...formData, is_recurring: e.target.checked })}
                  className="h-4 w-4 rounded border-border/50"
                />
                <div className="flex-1">
                  <p className="text-sm font-medium text-foreground">Costo recurrente mensual</p>
                  <p className="text-xs text-muted-foreground">Activa esta opción para generar cargos mensuales futuros.</p>
                </div>
              </label>

              {formData.currency === 'USD' ? (
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-foreground">Monto (USD)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={formData.amount_usd}
                      onChange={(e) => setFormData({ ...formData, amount_usd: e.target.value })}
                      className={cn(
                        "w-full h-10 px-3 rounded-lg bg-background border text-sm focus:outline-none focus:ring-2 transition-all",
                        formErrors.amount_usd ? "border-destructive focus:ring-destructive/40" : "border-border/50 focus:ring-primary/40"
                      )}
                      placeholder="Ej. 120.50"
                    />
                    {formErrors.amount_usd && <p className="text-xs text-destructive">{formErrors.amount_usd}</p>}
                  </div>

                  <div className="space-y-2">
                    <label className="text-sm font-medium text-foreground">Tipo de cambio</label>
                    <input
                      type="number"
                      step="1"
                      value={formData.exchange_rate}
                      onChange={(e) => setFormData({ ...formData, exchange_rate: e.target.value })}
                      className={cn(
                        "w-full h-10 px-3 rounded-lg bg-background border text-sm focus:outline-none focus:ring-2 transition-all",
                        formErrors.exchange_rate ? "border-destructive focus:ring-destructive/40" : "border-border/50 focus:ring-primary/40"
                      )}
                      placeholder="Ej. 950"
                    />
                    {formErrors.exchange_rate && <p className="text-xs text-destructive">{formErrors.exchange_rate}</p>}
                    <p className="text-xs text-muted-foreground">Tipo de cambio usado: CLP por cada USD.</p>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <label className="text-sm font-medium text-foreground">Monto (CLP)</label>
                  <input
                    type="number"
                    step="1"
                    value={formData.amount}
                    onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                    className={cn(
                      "w-full h-10 px-3 rounded-lg bg-background border text-sm focus:outline-none focus:ring-2 transition-all",
                      formErrors.amount ? "border-destructive focus:ring-destructive/40" : "border-border/50 focus:ring-primary/40"
                    )}
                    placeholder="Ej. 50000"
                  />
                  {formErrors.amount && <p className="text-xs text-destructive">{formErrors.amount}</p>}
                </div>
              )}

              {formData.currency === 'USD' && formData.amount_usd && formData.exchange_rate && !isNaN(Number(formData.amount_usd)) && !isNaN(Number(formData.exchange_rate)) && (
                <div className="rounded-xl border border-border/50 bg-background/50 px-3 py-3 text-xs text-muted-foreground">
                  Valor base de la suscripción: <span className="font-semibold text-foreground">{formatUsdCurrency(Number(formData.amount_usd))}</span>
                  <br />
                  Tipo de cambio usado: <span className="font-semibold text-foreground">{formatClpNumber(Number(formData.exchange_rate))} CLP/USD</span>
                  <br />
                  ≈ <span className="font-semibold text-foreground">{formatCurrency(Number(formData.amount_usd) * Number(formData.exchange_rate))} CLP</span>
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
                  {costFile ? `Seleccionado: ${costFile.name}` : editingCost?.file_url ? 'Archivo actual disponible. Selecciona uno nuevo para reemplazarlo.' : 'Opcional. Sube un comprobante simple para este gasto.'}
                </p>
              </div>
              </div>

              <div className="flex shrink-0 justify-end gap-3 border-t border-border/50 bg-background/95 p-6 backdrop-blur">
                <button
                  type="button"
                  onClick={() => { setIsModalOpen(false); setEditingCost(null); setCostFile(null); }}
                  className="px-4 py-2 rounded-lg text-sm font-medium hover:bg-muted transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="bg-primary hover:bg-primary/90 text-primary-foreground px-4 py-2 rounded-lg text-sm font-medium shadow-md transition-all flex items-center justify-center min-w-[100px]"
                >
                  {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : editingCost ? 'Guardar cambios' : 'Guardar costo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
