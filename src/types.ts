export type Role = 'UE' | 'TUE' | 'TE' | 'BH';

export interface User {
  id: number;
  name: string;
  role: Role;
  company: string;
  disciplines?: Discipline[];
}

export type KeoStatus = 'Utkast' | 'Innsendt' | 'Under behandling' | 'Godkjent' | 'Avslått' | 'Omstridt';

export type Discipline = 'Bygg' | 'Elektro' | 'Rør' | 'Ventilasjon' | 'Grunnarbeid' | 'Annet';

export interface CalculationLine {
  id: string;
  description: string;
  unit: string;
  quantity: number;
  unit_price: number;
  total: number;
  isTeLine?: boolean; // True if added by TE as part of processing
}

export interface KeoHistoryEntry {
  timestamp: string;
  user_id: number;
  user_name: string;
  user_role: Role;
  action: string;
  comment?: string;
}

export interface Keo {
  id: number;
  sender_id: number;
  receiver_id: number;
  title: string;
  reference: string;
  price: number;
  time_days: number;
  description: string;
  status: KeoStatus;
  discipline?: Discipline;
  created_at: string;
  updated_at: string;
  
  parent_keo_id?: number;
  markup_percent?: number;
  extra_costs?: number;
  calculation_lines?: CalculationLine[];
  history?: KeoHistoryEntry[];
  
  // Joined fields
  sender_name?: string;
  sender_role?: string;
  receiver_name?: string;
  receiver_role?: string;
}
