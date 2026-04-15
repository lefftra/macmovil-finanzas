"use client";

import React, { useEffect, useState } from 'react';
import { Invoice, Project } from '@/types';
import { Search, Plus, Edit, Trash, X, Loader2, FileText, Calendar, RotateCcw } from 'lucide-react';
import { cn } from '@/lib/utils';

const getDefaultFormData = () => ({
  project_id: '',
  amount: '',
  status: 'pending',
  issued_at: new Date().toISOString().split('T')[0],
  due_date: '',
  description: '',
});

const getDefaultFormErrors = () => ({
  project_id: '',
  amount: '',
  due_date: '',
});

const normalizeDateValue = (value?: string | null) => {
  if (!value) {
    return '';
  }

  return value.split('T')[0];
};

const getTodayDate = () => new Date().toISOString().split('T')[0];

const isInvoiceOverdue = (invoice: Pick<Invoice, 'status' | 'due_date'>) =>
  invoice.status !== 'paid' && Boolean(invoice.due_date) && invoice.due_date < getTodayDate();

const normalizeInvoice = (invoice: Invoice): Invoice => ({
  ...invoice,
  status: isInvoiceOverdue({
    status: invoice.status,
    due_date: normalizeDateValue(invoice.due_date),
  }) ? 'overdue' : invoice.status,
  issued_at: normalizeDateValue((invoice as any).issued_at ?? (invoice as any).issue_date),
  due_date: normalizeDateValue(invoice.due_date),
  is_overdue: isInvoiceOverdue({
    status: invoice.status,
    due_date: normalizeDateValue(invoice.due_date),
  }),
});

const formatCurrency = (value: number) =>
  new Intl.NumberFormat('es-CL', {
    style: 'currency',
    currency: 'CLP',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);

export default function InvoicesPage() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [deletedInvoices, setDeletedInvoices] = useState<Invoice[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [view, setView] = useState<'active' | 'trash'>('active');
  
  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingInvoice, setEditingInvoice] = useState<Invoice | null>(null);

  // Form State
  const [formData, setFormData] = useState(getDefaultFormData());
  const [formErrors, setFormErrors] = useState(getDefaultFormErrors());
  const [isSubmitting, setIsSubmitting] = useState(false);
  const overdueInvoicesCount = invoices.filter((invoice) => invoice.is_overdue).length;

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [invRes, deletedInvRes, projRes] = await Promise.all([
        fetch('/api/invoices'),
        fetch('/api/invoices?scope=deleted'),
        fetch('/api/projects')
      ]);

      if (!invRes.ok) {
        throw new Error(`Failed to load invoices (${invRes.status})`);
      }

      if (!deletedInvRes.ok) {
        throw new Error(`Failed to load deleted invoices (${deletedInvRes.status})`);
      }

      if (!projRes.ok) {
        throw new Error(`Failed to load projects (${projRes.status})`);
      }

      const invData = await invRes.json();
      const deletedInvData = await deletedInvRes.json();
      const projData = await projRes.json();
      
      setInvoices((invData.invoices || []).map(normalizeInvoice));
      setDeletedInvoices((deletedInvData.invoices || []).map(normalizeInvoice));
      setProjects(projData.projects || []);
    } catch (error) {
      console.error("Failed to load data:", error);
    } finally {
      setLoading(false);
    }
  };

  const validateForm = () => {
    let valid = true;
    const errors = getDefaultFormErrors();
    if (!formData.project_id.trim()) { errors.project_id = 'El proyecto es obligatorio'; valid = false; }
    if (!formData.amount || isNaN(Number(formData.amount))) { errors.amount = 'El monto debe ser válido'; valid = false; }
    if (!formData.due_date.trim()) { errors.due_date = 'La fecha de vencimiento es obligatoria'; valid = false; }
    setFormErrors(errors);
    return valid;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;
    
    setIsSubmitting(true);
    try {
      const url = editingInvoice ? `/api/invoices/${editingInvoice.id}` : '/api/invoices';
      const method = editingInvoice ? 'PUT' : 'POST';
      
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      });

      let payload: any = null;
      try {
        payload = await res.json();
      } catch {
        payload = null;
      }

      if (res.ok && payload?.invoice) {
        const savedInvoice = normalizeInvoice(payload.invoice);

        setInvoices((currentInvoices) => {
          if (editingInvoice) {
            return currentInvoices.map((invoice) =>
              invoice.id === savedInvoice.id ? savedInvoice : invoice
            );
          }

          return [savedInvoice, ...currentInvoices];
        });

        setIsModalOpen(false);
        setEditingInvoice(null);
        setFormData(getDefaultFormData());
        setFormErrors(getDefaultFormErrors());
      } else {
        const errMsg = payload?.error || `Status: ${res.status}`;
        alert(`Failed to save invoice: ${errMsg}`);
      }
    } catch (error: any) {
      console.error("Submit exception:", error);
      alert(`Request failed: ${error.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this invoice?')) return;
    try {
      const res = await fetch(`/api/invoices/${id}`, { method: 'DELETE' });
      if (res.ok) {
        const deletedInvoice = invoices.find((invoice) => invoice.id === id);
        setInvoices(invoices.filter(i => i.id !== id));
        if (deletedInvoice) {
          setDeletedInvoices([deletedInvoice, ...deletedInvoices]);
        }
      } else {
         const errorData = await res.json();
         alert(`Failed to delete invoice: ${errorData.error || 'Unknown error'}`);
      }
    } catch (error) {
      console.error(error);
    }
  };

  const handleRestore = async (id: string) => {
    try {
      const res = await fetch(`/api/invoices/${id}`, { method: 'PATCH' });
      const payload = await res.json();

      if (res.ok && payload?.invoice) {
        const restoredInvoice = normalizeInvoice(payload.invoice);
        setDeletedInvoices((currentInvoices) => currentInvoices.filter((invoice) => invoice.id !== id));
        setInvoices((currentInvoices) => [restoredInvoice, ...currentInvoices]);
      } else {
        alert(`Failed to restore invoice: ${payload?.error || 'Unknown error'}`);
      }
    } catch (error) {
      console.error(error);
    }
  };

  const openModal = (invoice?: Invoice) => {
    if (invoice) {
        setEditingInvoice(invoice);
        setFormData({ 
            project_id: invoice.project_id, 
            amount: invoice.amount.toString(), 
            status: invoice.status, 
            issued_at: normalizeDateValue(invoice.issued_at), 
            due_date: normalizeDateValue(invoice.due_date), 
            description: invoice.description || '' 
        });
    } else {
        setEditingInvoice(null);
        setFormData(getDefaultFormData());
    }
    setFormErrors(getDefaultFormErrors());
    setIsModalOpen(true);
  };

  const visibleInvoices = view === 'trash' ? deletedInvoices : invoices;
  const filteredInvoices = visibleInvoices.filter(inv => {
    const project = projects.find(p => p.id === inv.project_id);
    const searchString = `${project?.name || ''} ${inv.description || ''}`.toLowerCase();
    return searchString.includes(search.toLowerCase());
  });

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-700 ease-out">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Facturas</h1>
          <p className="text-muted-foreground text-sm mt-1">Gestiona la facturación de proyectos y el seguimiento de pagos.</p>
        </div>
        <button 
          onClick={() => openModal()}
          className="bg-primary hover:bg-primary/90 text-primary-foreground px-4 py-2 rounded-lg font-medium shadow-lg shadow-primary/25 transition-all flex items-center gap-2 text-sm"
        >
          <Plus className="h-4 w-4" /> Crear factura
        </button>
      </div>

      <div className="glass rounded-xl p-4 sm:p-6 overflow-hidden relative">
        {overdueInvoicesCount > 0 && (
          <div className="mb-6 rounded-lg border border-destructive/20 bg-destructive/10 px-4 py-3 text-sm font-medium text-destructive">
            {`⚠️ Tienes ${overdueInvoicesCount} factura${overdueInvoicesCount === 1 ? '' : 's'} vencida${overdueInvoicesCount === 1 ? '' : 's'}`}
          </div>
        )}

        <div className="mb-6 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setView('active')}
            className={cn(
              "rounded-lg px-3 py-2 text-sm font-medium transition-colors",
              view === 'active'
                ? "bg-primary text-primary-foreground"
                : "bg-background/50 border border-border/50 text-muted-foreground hover:bg-muted"
            )}
          >
            Activas ({invoices.length})
          </button>
          <button
            type="button"
            onClick={() => setView('trash')}
            className={cn(
              "rounded-lg px-3 py-2 text-sm font-medium transition-colors",
              view === 'trash'
                ? "bg-primary text-primary-foreground"
                : "bg-background/50 border border-border/50 text-muted-foreground hover:bg-muted"
            )}
          >
            Papelera ({deletedInvoices.length})
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-4 mb-6">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input 
              type="text" 
              placeholder="Buscar por nombre del proyecto o descripción..." 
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
                <th className="px-6 py-4">Proyecto</th>
                <th className="px-6 py-4">Monto</th>
                <th className="px-6 py-4">Fechas</th>
                <th className="px-6 py-4">Estado</th>
                <th className="px-6 py-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-muted-foreground">
                    <Loader2 className="h-6 w-6 animate-spin mx-auto mb-2 text-primary" />
                    Cargando facturas...
                  </td>
                </tr>
              ) : visibleInvoices.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-muted-foreground">
                    {view === 'trash'
                      ? 'No hay facturas eliminadas.'
                      : 'Aún no hay facturas. Haz clic en "Crear factura" para agregar una.'}
                  </td>
                </tr>
              ) : filteredInvoices.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-muted-foreground">
                    No se encontraron facturas.
                  </td>
                </tr>
              ) : (
                filteredInvoices.map((inv) => {
                  const project = projects.find(p => p.id === inv.project_id);
                  return (
                    <tr key={inv.id} className={cn(
                      "transition-colors group",
                      inv.is_overdue ? "bg-destructive/5 hover:bg-destructive/10" : "hover:bg-muted/20"
                    )}>
                        <td className="px-6 py-4 font-medium text-foreground">{project?.name || "Proyecto desconocido"}</td>
                        <td className="px-6 py-4 text-foreground font-semibold">
                          {formatCurrency(inv.amount)}
                        </td>
                        <td className="px-6 py-4">
                            <div className="flex flex-col gap-1">
                                <span className="text-xs text-muted-foreground flex items-center gap-1"><Calendar className="h-3 w-3" /> Emitida: {inv.issued_at}</span>
                                <span className="text-xs text-muted-foreground flex items-center gap-1"><Calendar className="h-3 w-3" /> Vence: <span className={cn("font-medium", inv.is_overdue ? "text-destructive" : "text-foreground")}>{inv.due_date}</span></span>
                            </div>
                        </td>
                        <td className="px-6 py-4">
                        <span className={cn(
                            "px-2.5 py-1 rounded-full text-xs font-medium border",
                      inv.status === 'paid' ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/20" :
                      inv.status === 'pending' ? "bg-blue-500/10 text-blue-500 border-blue-500/20" :
                      "bg-destructive/10 text-destructive border-destructive/20"
                        )}>
                            {(inv.status === 'paid' ? 'pagada' : inv.status === 'pending' ? 'pendiente' : 'vencida').toUpperCase()}
                        </span>
                        </td>
                        <td className="px-6 py-4 text-right">
                        <div className="flex items-center justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                            {view === 'trash' ? (
                              <button onClick={() => handleRestore(inv.id)} className="p-1.5 text-muted-foreground hover:text-emerald-500 transition-colors">
                                <RotateCcw className="h-4 w-4" />
                              </button>
                            ) : (
                              <>
                                <button onClick={() => openModal(inv)} className="p-1.5 text-muted-foreground hover:text-primary transition-colors">
                                <Edit className="h-4 w-4" />
                                </button>
                                <button onClick={() => handleDelete(inv.id)} className="p-1.5 text-muted-foreground hover:text-destructive transition-colors">
                                <Trash className="h-4 w-4" />
                                </button>
                              </>
                            )}
                        </div>
                        </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="glass w-full max-w-md rounded-2xl shadow-2xl overflow-hidden border border-border/50 animate-in zoom-in-95 duration-200">
            <div className="p-6 border-b border-border/50 flex justify-between items-center bg-muted/20">
              <h2 className="text-lg font-semibold">{editingInvoice ? 'Editar factura' : 'Crear factura'}</h2>
              <button onClick={() => setIsModalOpen(false)} className="text-muted-foreground hover:text-foreground">
                <X className="h-5 w-5" />
              </button>
            </div>
            
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">Proyecto *</label>
                <select 
                  value={formData.project_id}
                  onChange={(e) => setFormData({...formData, project_id: e.target.value})}
                  className={cn(
                    "w-full h-10 px-3 rounded-lg bg-background border text-sm focus:outline-none focus:ring-2 transition-all appearance-none",
                    formErrors.project_id ? "border-destructive focus:ring-destructive/40" : "border-border/50 focus:ring-primary/40",
                    !formData.project_id && "text-muted-foreground"
                  )}
                >
                  <option value="" disabled>Selecciona un proyecto...</option>
                  {projects.map(p => (
                     <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
                {formErrors.project_id && <p className="text-xs text-destructive">{formErrors.project_id}</p>}
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">Monto (CLP) *</label>
                <input 
                  type="number" 
                  step="1"
                  value={formData.amount}
                  onChange={(e) => setFormData({...formData, amount: e.target.value})}
                  className={cn(
                    "w-full h-10 px-3 rounded-lg bg-background border text-sm focus:outline-none focus:ring-2 transition-all",
                    formErrors.amount ? "border-destructive focus:ring-destructive/40" : "border-border/50 focus:ring-primary/40"
                  )}
                  placeholder="Ej. 150000"
                />
                {formErrors.amount && <p className="text-xs text-destructive">{formErrors.amount}</p>}
              </div>
              
              <div className="space-y-2 flex flex-col">
                <label className="text-sm font-medium text-foreground">Estado</label>
                <select 
                  value={formData.status}
                  onChange={(e) => setFormData({...formData, status: e.target.value})}
                  className="h-10 px-3 rounded-lg bg-background border border-border/50 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all appearance-none"
                >
                  <option value="pending">Pendiente</option>
                  <option value="paid">Pagada</option>
                  <option value="overdue">Vencida</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-foreground">Fecha de emisión</label>
                    <input 
                    type="date"
                    value={formData.issued_at}
                    onChange={(e) => setFormData({...formData, issued_at: e.target.value})}
                    className="w-full h-10 px-3 rounded-lg bg-background border border-border/50 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all"
                    />
                  </div>
                  
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-foreground">Fecha de vencimiento *</label>
                    <input 
                    type="date" 
                    value={formData.due_date}
                    onChange={(e) => setFormData({...formData, due_date: e.target.value})}
                    className={cn(
                        "w-full h-10 px-3 rounded-lg bg-background border text-sm focus:outline-none focus:ring-2 transition-all",
                        formErrors.due_date ? "border-destructive focus:ring-destructive/40" : "border-border/50 focus:ring-primary/40"
                    )}
                    />
                    {formErrors.due_date && <p className="text-xs text-destructive">{formErrors.due_date}</p>}
                  </div>
              </div>
              
              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">Descripción (opcional)</label>
                <input 
                  type="text" 
                  value={formData.description}
                  onChange={(e) => setFormData({...formData, description: e.target.value})}
                  className="w-full h-10 px-3 rounded-lg bg-background border border-border/50 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all"
                  placeholder="Ej. Anticipo inicial"
                />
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
                  {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Guardar factura'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
