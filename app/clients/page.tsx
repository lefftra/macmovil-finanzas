"use client";

import React, { useEffect, useState } from 'react';
import { Client } from '@/types';
import { Search, Plus, Edit, Trash, X, Loader2, Users, TrendingUp, TrendingDown, Target, Trophy } from 'lucide-react';
import { cn } from '@/lib/utils';

const formatCurrency = (value: number) =>
  new Intl.NumberFormat('es-CL', {
    style: 'currency',
    currency: 'CLP',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);

const formatPercentage = (value: number) => `${value.toFixed(1)}%`;

const getMarginTone = (margin: number) => {
  if (margin < 0) {
    return "bg-destructive/10 text-destructive border-destructive/20";
  }
  if (margin < 20) {
    return "bg-amber-500/10 text-amber-600 border-amber-500/20";
  }
  return "bg-emerald-500/10 text-emerald-500 border-emerald-500/20";
};

export default function ClientsPage() {
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  
  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<Client | null>(null);

  // Form State
  const [formData, setFormData] = useState({ name: '', email: '', phone: '', company: '' });
  const [formErrors, setFormErrors] = useState({ name: '' });
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    fetchClients();
  }, []);

  const fetchClients = async () => {
    try {
      setLoading(true);
      setLoadError(null);
      const res = await fetch('/api/clients');

      const payload = await res.json().catch(() => null);
      console.log("Client list response:", { status: res.status, ok: res.ok, payload });

      if (!res.ok) {
        throw new Error(payload?.error || `Failed to load clients (${res.status})`);
      }

      setClients(payload?.clients || []);
    } catch (error: any) {
      console.error("Failed to load clients:", error);
      setLoadError(error?.message || 'No fue posible cargar los clientes.');
    } finally {
      setLoading(false);
    }
  };

  const validateForm = () => {
    let valid = true;
    const errors = { name: '' };
    if (!formData.name.trim()) { errors.name = 'El nombre del cliente es obligatorio'; valid = false; }
    setFormErrors(errors);
    return valid;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;
    
    setIsSubmitting(true);
    try {
      const url = editingClient ? `/api/clients/${editingClient.id}` : '/api/clients';
      const method = editingClient ? 'PUT' : 'POST';
      console.log("Submitting client form:", { method, url, formData });
      
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      });

      const payload = await res.json().catch(() => null);
      console.log("Client save response:", { status: res.status, ok: res.ok, payload });

      if (res.ok && payload?.client) {
        setIsModalOpen(false);
        setEditingClient(null);
        setFormData({ name: '', email: '', phone: '', company: '' });
        setLoadError(null);
        setClients((currentClients) => {
          if (editingClient) {
            return currentClients.map((client) =>
              client.id === payload.client.id ? payload.client : client
            );
          }

          return [payload.client, ...currentClients];
        });
        await fetchClients();
      } else {
        alert(`Failed to save client: ${payload?.error || 'Unknown Error'}`);
        console.error("Client save failed:", payload);
      }
    } catch (error: any) {
      console.error("Submit exception:", error);
      alert(`Request failed: ${error.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this client?')) return;
    try {
      const res = await fetch(`/api/clients/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setClients(clients.filter(p => p.id !== id));
      } else {
          const errorData = await res.json();
          alert(`Failed to delete client: ${errorData.error || 'Unknown error'}`);
      }
    } catch (error) {
      console.error(error);
    }
  };

  const openModal = (client?: Client) => {
    if (client) {
      setEditingClient(client);
      setFormData({ name: client.name, email: client.email || '', phone: client.phone || '', company: client.company || '' });
    } else {
      setEditingClient(null);
      setFormData({ name: '', email: '', phone: '', company: '' });
    }
    setFormErrors({ name: '' });
    setIsModalOpen(true);
  };

  const filteredClients = clients.filter(c => 
    c.name.toLowerCase().includes(search.toLowerCase()) || 
    (c.company && c.company.toLowerCase().includes(search.toLowerCase())) ||
    (c.email && c.email.toLowerCase().includes(search.toLowerCase()))
  );

  const sortedClients = [...filteredClients].sort((a, b) => {
    const profitDifference = (b.total_profit || 0) - (a.total_profit || 0);
    if (profitDifference !== 0) {
      return profitDifference;
    }
    return (b.total_revenue || 0) - (a.total_revenue || 0);
  });

  const revenueValues = sortedClients
    .map((client) => client.total_revenue || 0)
    .filter((value) => value > 0)
    .sort((a, b) => a - b);

  const highValueThreshold = revenueValues.length > 0
    ? revenueValues[Math.max(0, Math.floor(revenueValues.length * 0.75) - 1)]
    : 0;

  const bestClient = sortedClients[0];
  const worstClient = [...sortedClients].sort((a, b) => (a.total_profit || 0) - (b.total_profit || 0))[0];

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-700 ease-out">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Clientes</h1>
          <p className="text-muted-foreground text-sm mt-1">Gestiona tu cartera de clientes y su información de contacto.</p>
        </div>
        <button 
          onClick={() => openModal()}
          className="bg-primary hover:bg-primary/90 text-primary-foreground px-4 py-2 rounded-lg font-medium shadow-lg shadow-primary/25 transition-all flex items-center gap-2 text-sm"
        >
          <Plus className="h-4 w-4" /> Crear cliente
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="glass rounded-xl p-5 border border-border/50">
          <div className="flex items-start justify-between mb-3">
            <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-500">
              <Trophy className="h-4 w-4" />
            </div>
            <span className="text-[11px] uppercase tracking-wide text-muted-foreground">Mejor cliente</span>
          </div>
          <p className="text-lg font-semibold tracking-tight">{bestClient?.name || 'N/D'}</p>
          <p className="text-sm text-muted-foreground mt-1">
            Utilidad {bestClient ? formatCurrency(bestClient.total_profit || 0) : formatCurrency(0)}
          </p>
        </div>

        <div className="glass rounded-xl p-5 border border-border/50">
          <div className="flex items-start justify-between mb-3">
            <div className="p-2 rounded-lg bg-destructive/10 text-destructive">
              <TrendingDown className="h-4 w-4" />
            </div>
            <span className="text-[11px] uppercase tracking-wide text-muted-foreground">Peor cliente</span>
          </div>
          <p className="text-lg font-semibold tracking-tight">{worstClient?.name || 'N/D'}</p>
          <p className="text-sm text-muted-foreground mt-1">
            Utilidad {worstClient ? formatCurrency(worstClient.total_profit || 0) : formatCurrency(0)}
          </p>
        </div>
      </div>

      <div className="glass rounded-xl p-4 sm:p-6 overflow-hidden relative">
        {/* Search */}
        <div className="flex flex-col sm:flex-row gap-4 mb-6">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input 
              type="text" 
              placeholder="Buscar clientes por nombre, empresa o correo..." 
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full h-10 rounded-lg bg-background/50 border border-border/50 pl-10 pr-4 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all"
            />
          </div>
        </div>

        {loadError && (
          <div className="mb-4 flex flex-col gap-3 rounded-lg border border-destructive/20 bg-destructive/5 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-medium text-destructive">No se pudo cargar la lista de clientes.</p>
              <p className="text-xs text-muted-foreground mt-1">{loadError}</p>
            </div>
            <button
              onClick={fetchClients}
              className="inline-flex items-center justify-center rounded-lg border border-border/50 bg-background px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted"
            >
              Reintentar
            </button>
          </div>
        )}

        {/* Table */}
        <div className="overflow-x-auto rounded-lg border border-border/50">
          <table className="w-full text-sm text-left">
            <thead className="bg-muted/50 text-muted-foreground uppercase text-xs font-semibold">
              <tr>
                <th className="px-6 py-4">Ranking</th>
                <th className="px-6 py-4">Nombre</th>
                <th className="px-6 py-4">Empresa</th>
                <th className="px-6 py-4">Ingresos</th>
                <th className="px-6 py-4">Costos</th>
                <th className="px-6 py-4">Utilidad</th>
                <th className="px-6 py-4">Margen prom.</th>
                <th className="px-6 py-4">Contacto</th>
                <th className="px-6 py-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {loading ? (
                <tr>
                  <td colSpan={9} className="px-6 py-12 text-center text-muted-foreground">
                    <Loader2 className="h-6 w-6 animate-spin mx-auto mb-2 text-primary" />
                    Cargando clientes...
                  </td>
                </tr>
              ) : loadError && clients.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-6 py-12 text-center">
                    <p className="text-sm font-medium text-destructive">No se pudo cargar la lista de clientes.</p>
                    <p className="text-xs text-muted-foreground mt-2">{loadError}</p>
                  </td>
                </tr>
              ) : clients.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-6 py-12 text-center text-muted-foreground">
                    Aún no hay clientes. Haz clic en "Crear cliente" para agregar uno.
                  </td>
                </tr>
              ) : filteredClients.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-6 py-12 text-center text-muted-foreground">
                    No se encontraron clientes.
                  </td>
                </tr>
              ) : (
                sortedClients.map((client, index) => {
                  const revenue = client.total_revenue || 0;
                  const costs = client.total_costs || 0;
                  const profit = client.total_profit || 0;
                  const averageMargin = client.average_margin || 0;
                  const isHighValue = revenue > 0 && revenue >= highValueThreshold;
                  const isLowMargin = revenue > 0 && averageMargin >= 0 && averageMargin < 20;
                  const isLossMaking = profit < 0;

                  return (
                  <tr key={client.id} className={cn(
                    "transition-colors group",
                    isLossMaking ? "bg-destructive/5 hover:bg-destructive/10" : "hover:bg-muted/20"
                  )}>
                    <td className="px-6 py-4">
                      <span className={cn(
                        "inline-flex min-w-[34px] justify-center rounded-full border px-2 py-1 text-xs font-semibold",
                        index === 0 ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-500" :
                        index === sortedClients.length - 1 ? "border-destructive/20 bg-destructive/10 text-destructive" :
                        "border-border/50 bg-background/50 text-muted-foreground"
                      )}>
                        #{index + 1}
                      </span>
                    </td>
                    <td className="px-6 py-4 font-medium text-foreground">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span>{client.name}</span>
                        {isHighValue && (
                          <span className="inline-flex items-center rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-500">
                            Alto valor
                          </span>
                        )}
                        {isLowMargin && (
                          <span className="inline-flex items-center rounded-full border border-amber-500/20 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-600">
                            Bajo margen
                          </span>
                        )}
                        {isLossMaking && (
                          <span className="inline-flex items-center rounded-full border border-destructive/20 bg-destructive/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-destructive">
                            Con pérdida
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-4 text-muted-foreground">{client.company || '-'}</td>
                    <td className="px-6 py-4 text-emerald-500 font-medium">{formatCurrency(revenue)}</td>
                    <td className="px-6 py-4 text-destructive font-medium">{formatCurrency(costs)}</td>
                    <td className="px-6 py-4">
                      <span className={cn(
                        "font-medium",
                        profit < 0 ? "text-destructive" : "text-emerald-500"
                      )}>
                        {formatCurrency(profit)}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2">
                        <span className={cn(
                          "inline-flex min-w-[76px] justify-center rounded-full border px-2.5 py-1 text-xs font-semibold",
                          getMarginTone(averageMargin)
                        )}>
                          {formatPercentage(averageMargin)}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {client.project_count || 0} {client.project_count === 1 ? 'proyecto' : 'proyectos'}
                        </span>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                        <div className="flex flex-col">
                            {client.email && <span className="text-xs text-muted-foreground">{client.email}</span>}
                            {client.phone && <span className="text-xs text-muted-foreground">{client.phone}</span>}
                            {!client.email && !client.phone && <span className="text-xs text-muted-foreground/50">N/D</span>}
                        </div>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex items-center justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button onClick={() => openModal(client)} className="p-1.5 text-muted-foreground hover:text-primary transition-colors">
                          <Edit className="h-4 w-4" />
                        </button>
                        <button onClick={() => handleDelete(client.id)} className="p-1.5 text-muted-foreground hover:text-destructive transition-colors">
                          <Trash className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                )})
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Overlay & Form */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="glass w-full max-w-md rounded-2xl shadow-2xl overflow-hidden border border-border/50 animate-in zoom-in-95 duration-200">
            <div className="p-6 border-b border-border/50 flex justify-between items-center bg-muted/20">
              <h2 className="text-lg font-semibold">{editingClient ? 'Editar cliente' : 'Crear cliente'}</h2>
              <button onClick={() => setIsModalOpen(false)} className="text-muted-foreground hover:text-foreground">
                <X className="h-5 w-5" />
              </button>
            </div>
            
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">Nombre del cliente *</label>
                <input 
                  type="text" 
                  value={formData.name}
                  onChange={(e) => setFormData({...formData, name: e.target.value})}
                  className={cn(
                    "w-full h-10 px-3 rounded-lg bg-background border text-sm focus:outline-none focus:ring-2 transition-all",
                    formErrors.name ? "border-destructive focus:ring-destructive/40" : "border-border/50 focus:ring-primary/40"
                  )}
                  placeholder="Ej. Juan Pérez"
                />
                {formErrors.name && <p className="text-xs text-destructive">{formErrors.name}</p>}
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">Empresa</label>
                <input 
                  type="text" 
                  value={formData.company}
                  onChange={(e) => setFormData({...formData, company: e.target.value})}
                  className="w-full h-10 px-3 rounded-lg bg-background border border-border/50 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all"
                  placeholder="Ej. Acme Corp"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-foreground">Correo</label>
                    <input 
                    type="email" 
                    value={formData.email}
                    onChange={(e) => setFormData({...formData, email: e.target.value})}
                    className="w-full h-10 px-3 rounded-lg bg-background border border-border/50 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all"
                    placeholder="john@example.com"
                    />
                  </div>
                  
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-foreground">Teléfono</label>
                    <input 
                    type="tel" 
                    value={formData.phone}
                    onChange={(e) => setFormData({...formData, phone: e.target.value})}
                    className="w-full h-10 px-3 rounded-lg bg-background border border-border/50 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all"
                    placeholder="(555) 123-4567"
                    />
                  </div>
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
                  {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Guardar cliente'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
