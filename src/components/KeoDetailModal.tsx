import React from 'react';
import { Keo, User } from '../types';
import { format } from 'date-fns';
import { X, FileText, Download, ArrowRight } from 'lucide-react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

interface KeoDetailModalProps {
  keo: Keo;
  allKeos: Keo[];
  users: User[];
  onClose: () => void;
}

const statusColors: Record<string, string> = {
  'Utkast': 'bg-stone-100 text-stone-950',
  'Innsendt': 'bg-blue-100 text-stone-950',
  'Under behandling': 'bg-amber-100 text-stone-950',
  'Godkjent': 'bg-emerald-100 text-stone-950',
  'Avslått': 'bg-rose-100 text-stone-950',
};

export default function KeoDetailModal({ keo, allKeos, users, onClose }: KeoDetailModalProps) {
  const sender = users.find(u => u.id === keo.sender_id);
  const receiver = users.find(u => u.id === keo.receiver_id);
  
  const parentKeo = keo.parent_keo_id ? allKeos.find(k => k.id === keo.parent_keo_id) : null;
  const childKeos = allKeos.filter(k => k.parent_keo_id === keo.id);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/50 backdrop-blur-sm p-4 sm:p-6">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-3xl max-h-[90vh] overflow-y-auto flex flex-col">
        
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-stone-100 sticky top-0 bg-white z-10">
          <div className="flex items-center gap-3">
            <div className="bg-stone-100 p-2 rounded-lg">
              <FileText className="h-5 w-5 text-stone-600" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-stone-900">{keo.title}</h2>
              <p className="text-xs text-stone-400">Ref: {keo.reference || '–'}</p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="p-2 text-stone-400 hover:text-stone-600 hover:bg-stone-100 rounded-full transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-8">
          
          {/* Status & Meta */}
          <div className="flex flex-wrap items-center gap-4">
            <span className={twMerge(clsx('rounded px-2 py-0.5 text-xs font-semibold', statusColors[keo.status]))}>
              {keo.status === 'Godkjent' ? 'EO (Godkjent)' : keo.status}
            </span>
            <span className="text-xs text-stone-400">
              Opprettet: <span className="text-stone-600">{format(new Date(keo.created_at), 'dd.MM.yyyy HH:mm')}</span>
            </span>
            <span className="text-xs text-stone-400">
              Fag: <span className="font-semibold text-stone-600">{keo.discipline || 'Annet'}</span>
            </span>
          </div>

          {/* Parties */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 bg-stone-50 p-4 rounded-xl border border-stone-100">
            <div>
              <h3 className="text-xs font-semibold text-stone-500 mb-1">Fra (Avsender)</h3>
              <p className="font-medium text-stone-900">{sender?.company}</p>
              <p className="text-sm text-stone-500">{sender?.name} ({sender?.role})</p>
            </div>
            <div>
              <h3 className="text-xs font-semibold text-stone-500 mb-1">Til (Mottaker)</h3>
              <p className="font-medium text-stone-900">{receiver?.company}</p>
              <p className="text-sm text-stone-500">{receiver?.name} ({receiver?.role})</p>
            </div>
          </div>

          {/* Details */}
          <div>
            <h3 className="text-sm font-semibold text-stone-900 mb-2">Beskrivelse</h3>
            <div className="bg-stone-50 p-4 rounded-xl border border-stone-100 text-stone-700 whitespace-pre-wrap text-sm">
              {keo.description || 'Ingen beskrivelse oppgitt.'}
            </div>
          </div>

          {/* Financials & Time */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="bg-white p-4 rounded-xl border border-stone-200 shadow-sm">
              <h3 className="text-xs font-semibold text-stone-500 mb-1">Pris (Eks. mva)</h3>
              <p className="text-lg font-semibold text-stone-900">
                {new Intl.NumberFormat('no-NO', { style: 'currency', currency: 'NOK' }).format(keo.price)}
              </p>
            </div>
            <div className="bg-white p-4 rounded-xl border border-stone-200 shadow-sm">
              <h3 className="text-xs font-semibold text-stone-500 mb-1">Tidskonsekvens</h3>
              <p className="text-lg font-semibold text-stone-900">{keo.time_days} dager</p>
            </div>
            {keo.markup_percent !== undefined && keo.markup_percent > 0 && (
              <div className="bg-white p-4 rounded-xl border border-stone-200 shadow-sm">
                <h3 className="text-xs font-semibold text-stone-500 mb-1">Påslag</h3>
                <p className="text-lg font-semibold text-stone-900">{keo.markup_percent} %</p>
              </div>
            )}
            {keo.extra_costs !== undefined && keo.extra_costs > 0 && (
              <div className="bg-white p-4 rounded-xl border border-stone-200 shadow-sm">
                <h3 className="text-xs font-semibold text-stone-500 mb-1">Rigg/Drift</h3>
                <p className="text-lg font-semibold text-stone-900">
                  {new Intl.NumberFormat('no-NO', { style: 'currency', currency: 'NOK' }).format(keo.extra_costs)}
                </p>
              </div>
            )}
          </div>

          {/* Relations */}
          {(parentKeo || childKeos.length > 0) && (
            <div className="border-t border-stone-100 pt-6">
              <h3 className="text-sm font-semibold text-stone-900 mb-4">Relaterte endringer</h3>
              <div className="space-y-3">
                {parentKeo && (
                  <div className="flex items-center gap-3 text-sm p-3 bg-stone-50 rounded-lg border border-stone-100">
                    <ArrowRight className="h-4 w-4 text-stone-400 rotate-180" />
                    <span className="text-stone-500">Basert på:</span>
                    <span className="font-medium text-stone-900">{parentKeo.reference} - {parentKeo.title}</span>
                  </div>
                )}
                {childKeos.map(child => (
                  <div key={child.id} className="flex items-center gap-3 text-sm p-3 bg-stone-50 rounded-lg border border-stone-100">
                    <ArrowRight className="h-4 w-4 text-stone-400" />
                    <span className="text-stone-500">Videresendt som:</span>
                    <span className="font-medium text-stone-900">{child.reference} - {child.title}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-stone-100 bg-stone-50 rounded-b-2xl flex justify-end">
          <button 
            onClick={onClose}
            className="px-4 py-2 bg-white border border-stone-200 text-stone-700 text-sm font-medium rounded-lg hover:bg-stone-50 transition-colors"
          >
            Lukk
          </button>
        </div>

      </div>
    </div>
  );
}
