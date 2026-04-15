export type Project = {
  id: string;
  name: string;
  client_id?: string; // Relation to clients
  description?: string;
  status: 'active' | 'completed' | 'on-hold';
  total_revenue?: number;
  macmovil_commission?: number;
  distributable_amount?: number;
  total_expenses?: number;
  final_margin?: number;
  partner_1_share?: number;
  partner_2_share?: number;
  total_costs?: number;
  profit?: number;
  margin_percentage?: number;
  created_at?: string;
};

export type Client = {
    id: string;
    name: string;
    company?: string;
    email?: string;
    phone?: string;
    total_revenue?: number;
    total_costs?: number;
    total_profit?: number;
    average_margin?: number;
    project_count?: number;
    created_at?: string;
};

export type Invoice = {
  id: string;
  project_id: string;
  amount: number;
  status: 'pending' | 'paid' | 'overdue';
  issued_at: string;
  issue_date?: string;
  due_date: string;
  description?: string;
  is_overdue?: boolean;
  deleted_at?: string | null;
  created_at?: string;
};

export type Cost = {
  id: string;
  project_id: string;
  description?: string | null;
  type?: string | null;
  amount: number;
  currency?: 'CLP' | 'USD' | null;
  amount_usd?: number | null;
  exchange_rate?: number | null;
  file_url?: string | null;
  is_recurring?: boolean;
  recurring_interval?: string | null;
  recurring_parent_id?: string | null;
  generated_for_month?: string | null;
  created_at?: string;
};
