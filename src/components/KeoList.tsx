import React, { useState } from 'react';
import { format } from 'date-fns';
import { Keo, User, CalculationLine } from '../types';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { FileText, ChevronUp, ChevronDown, CornerDownRight } from 'lucide-react';

interface KeoListProps {
  keos: Keo[];
  allKeos: Keo[];
  currentUser: User;
  onStatusChange: () => void;
  onForward?: (keo: Keo, calcs?: { markup_percent: number; extra_costs: number; extra_lines: CalculationLine[] }) => void;
  onSelectKeo?: (keo: Keo) => void;
  selectedKeo?: Keo | null;
}

const getStatusDisplay = (keo: Keo, hasBeenForwarded: boolean, currentRole: string, currentUserId: number) => {
  if (keo.status === 'Utkast') {
    return { text: 'Utkast (Kladd)', className: 'bg-stone-200 text-stone-950' };
  }
  if (keo.status === 'Godkjent') {
    const isBhDecider = keo.parent_keo_id || hasBeenForwarded || keo.receiver_id === 4;
    const deciderLabel = isBhDecider ? 'av BH' : 'av TE';
    return { text: `Godkjent ${deciderLabel}`, className: 'bg-emerald-100 text-stone-950' };
  }
  if (keo.status === 'Avslått') {
    const isBhDecider = keo.parent_keo_id || hasBeenForwarded || keo.receiver_id === 4;
    const deciderLabel = isBhDecider ? 'av BH' : 'av TE';
    return { text: `Avslått ${deciderLabel}`, className: 'bg-rose-100 text-stone-950' };
  }
  if (keo.status === 'Omstridt') {
    const isBhDecider = keo.parent_keo_id || hasBeenForwarded || keo.receiver_id === 4;
    const deciderLabel = isBhDecider ? 'av BH' : 'av TE';
    return { text: `Omstridt ${deciderLabel}`, className: 'bg-orange-100 text-stone-950' };
  }
  
  if (hasBeenForwarded && keo.status === 'Under behandling') {
    return { text: 'Til behandling hos Byggherre', className: 'bg-indigo-100 text-stone-950' };
  }

  const isSender = keo.sender_id === currentUserId;
  if (keo.status === 'Innsendt' || keo.status === 'Under behandling') {
    if (isSender) {
      const receiverRole = keo.receiver_role || (keo.receiver_id === 3 ? 'TE' : keo.receiver_id === 4 ? 'BH' : 'Mottaker');
      const receiverText = receiverRole === 'TE' ? 'Totalentreprenør' : receiverRole === 'BH' ? 'Byggherre' : 'Mottaker';
      return { 
        text: `Til behandling hos ${receiverText}`, 
        className: 'bg-amber-100 text-stone-950' 
      };
    } else {
      return { 
        text: 'Mottatt - Må behandles', 
        className: 'bg-blue-100 text-stone-950' 
      };
    }
  }

  return { text: keo.status, className: 'bg-stone-200 text-stone-950' };
};

// Mappings of discipline to premium tag colors
const disciplineColors: Record<string, string> = {
  'Bygg': 'bg-amber-400',
  'Elektro': 'bg-sky-400',
  'Rør': 'bg-indigo-400',
  'Ventilasjon': 'bg-teal-400',
  'Grunnarbeid': 'bg-stone-400',
  'Annet': 'bg-stone-300',
};

const statusMarkerColors: Record<string, string> = {
  'Utkast': 'bg-stone-400',
  'Innsendt': 'bg-amber-400',
  'Under behandling': 'bg-amber-400',
  'Godkjent': 'bg-emerald-500',
  'Avslått': 'bg-rose-500',
  'Omstridt': 'bg-orange-500',
};

type SortColumn = 'id' | 'title' | 'discipline' | 'price' | 'time_days' | 'status' | 'created_at' | 'updated_at';

export default function KeoList({ keos, allKeos, currentUser, onStatusChange, onSelectKeo, selectedKeo }: KeoListProps) {
  const [sortCol, setSortCol] = useState<SortColumn>('created_at');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const handleSort = (col: SortColumn) => {
    if (sortCol === col) {
      setSortDir(sortDir === 'asc' ? 'desc' : 'asc');
    } else {
      setSortCol(col);
      setSortDir('asc');
    }
  };

  const sortedKeos = [...keos].sort((a, b) => {
    const aVal = a[sortCol];
    const bVal = b[sortCol];
    if (aVal === bVal) return 0;
    const isAsc = sortDir === 'asc' ? 1 : -1;
    if (typeof aVal === 'string' && typeof bVal === 'string') {
      return aVal.localeCompare(bVal) * isAsc;
    }
    return ((aVal as number) < (bVal as number) ? -1 : 1) * isAsc;
  });

  const totalPrice = sortedKeos.reduce((sum, keo) => sum + keo.price, 0);
  const totalDays = sortedKeos.reduce((sum, keo) => sum + keo.time_days, 0);

  if (keos.length === 0) {
    return (
      <div className="p-12 text-center select-none flex-1 flex flex-col items-center justify-center bg-white">
        <FileText className="mx-auto h-10 w-10 text-stone-300" />
        <h3 className="mt-2 text-xs font-bold text-stone-800">Ingen endringskrav</h3>
        <p className="mt-1 text-xs text-stone-400">Fant ingen endringer som matcher det aktive filteret.</p>
      </div>
    );
  }

  const SortIcon = ({ col }: { col: SortColumn }) => {
    if (sortCol !== col) return <ChevronDown className="h-3 w-3 text-stone-300 opacity-0 group-hover:opacity-100" />;
    return sortDir === 'asc' ? <ChevronUp className="h-3 w-3 text-stone-900" /> : <ChevronDown className="h-3 w-3 text-stone-900" />;
  };

  const HeaderCell = ({ col, label, align = 'left' }: { col: SortColumn, label: string, align?: 'left' | 'right' }) => (
    <th 
      scope="col" 
      className={clsx(
        "px-2 py-2 text-xs font-bold text-stone-500 select-none",
        align === 'right' ? "text-right" : "text-left"
      )}
    >
      <div 
        className={clsx(
          "group flex w-full cursor-pointer items-center gap-1 hover:text-stone-800",
          align === 'right' ? "justify-end flex-row-reverse" : "justify-start"
        )}
        onClick={() => handleSort(col)}
      >
        {label}
        <span className="flex-none rounded">
          <SortIcon col={col} />
        </span>
      </div>
    </th>
  );

  return (
    <div className="flex-1 flex flex-col bg-white overflow-hidden select-none">
      <div className="flex-1 overflow-y-auto">
        <table className="min-w-full divide-y divide-stone-200">
          <thead className="bg-stone-200 sticky top-0 z-10 border-b border-stone-300">
            <tr>
              <HeaderCell col="id" label="KEO" />
              <HeaderCell col="title" label="Tittel" />
              <HeaderCell col="discipline" label="Fag" />
              <HeaderCell col="created_at" label="Opprettet" />
              <HeaderCell col="updated_at" label="Endret" />
              <HeaderCell col="price" label="Pris" align="right" />
              <HeaderCell col="time_days" label="Tid" align="right" />
              <HeaderCell col="status" label="Status" />
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-200 bg-white">
            {sortedKeos.map((keo) => {
              const isSelected = selectedKeo?.id === keo.id;
              const hasParent = !!keo.parent_keo_id;
              const hasBeenForwarded = allKeos.some(k => k.parent_keo_id === keo.id);

              return (
                <tr 
                  key={keo.id} 
                  className={twMerge(
                    clsx(
                      "border-l-2 transition-colors cursor-pointer",
                      isSelected
                        ? "bg-[#edf5ec] border-l-[#6b9f67] hover:bg-[#e4f0e2]"
                        : "odd:bg-white even:bg-stone-50 border-l-transparent hover:bg-stone-100"
                    )
                  )}
                  onClick={() => onSelectKeo?.(keo)}
                >
                  {/* Column 1: ID and Ref */}
                  <td className="px-3 py-2">
                    <div className="flex items-start gap-1.5">
                      {hasParent && <CornerDownRight className="h-3.5 w-3.5 text-stone-400 mt-0.5 shrink-0" />}
                      <div>
                        <div className={clsx(
                          "text-xs font-bold shrink-0",
                          "text-stone-950"
                        )}>
                          EO-{keo.id}
                        </div>
                      </div>
                    </div>
                  </td>

                  {/* Column 2: Title */}
                  <td className="px-2 py-2">
                    <div className="text-xs text-stone-700 font-medium line-clamp-2 max-w-[240px]" title={keo.title}>
                      {keo.title}
                    </div>
                  </td>

                  {/* Column 3: Fag */}
                  <td className="px-2 py-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-800 whitespace-nowrap">
                      <span className={clsx(
                        "h-2 w-2 rounded-[2px] shrink-0",
                        disciplineColors[keo.discipline || 'Annet']
                      )} />
                      <span>{keo.discipline || 'Annet'}</span>
                    </div>
                  </td>

                  {/* Column 4: Opprettet */}
                  <td className="px-2 py-2">
                    <div className="text-xs text-stone-600 whitespace-nowrap tabular-nums">
                      {format(new Date(keo.created_at), 'dd.MM.yyyy')}
                    </div>
                  </td>

                  {/* Column 5: Endret */}
                  <td className="px-2 py-2">
                    <div className="text-xs text-stone-600 whitespace-nowrap tabular-nums">
                      {keo.updated_at ? format(new Date(keo.updated_at), 'dd.MM.yyyy') : '-'}
                    </div>
                  </td>

                  {/* Column 6: Pris */}
                  <td className="px-2 py-2 text-right font-medium">
                    <div className="text-xs text-stone-950 font-bold whitespace-nowrap tabular-nums">
                      {new Intl.NumberFormat('no-NO', { style: 'currency', currency: 'NOK', maximumFractionDigits: 0 }).format(keo.price)}
                    </div>
                  </td>

                  {/* Column 7: Tid */}
                  <td className="px-2 py-2 text-right font-medium">
                    <div className="text-xs text-stone-600 whitespace-nowrap tabular-nums">
                      {keo.time_days > 0 ? `+${keo.time_days} dg` : '0 dg'}
                    </div>
                  </td>

                  {/* Column 8: Status */}
                  <td className="px-2 py-2 align-middle">
                    {(() => {
                      const display = getStatusDisplay(keo, hasBeenForwarded, currentUser.role, currentUser.id);
                      const statusColor = statusMarkerColors[keo.status] || 'bg-stone-400';
                      return (
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-800 whitespace-nowrap">
                          <span className={clsx("h-2 w-2 rounded-[2px] shrink-0", statusColor)} />
                          <span>{display.text}</span>
                        </div>
                      );
                    })()}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Dense total sum bar */}
      <div className="bg-stone-100 border-t border-stone-300 px-3 py-2 flex justify-between items-center text-xs shrink-0 select-none">
        <span className="font-bold text-stone-600 text-xs">Sum ({sortedKeos.length} rader):</span>
        <div className="flex gap-4">
          <div>
            <span className="text-stone-500 text-xs mr-1">Pris:</span>
            <span className="font-bold text-stone-950">{new Intl.NumberFormat('no-NO', { style: 'currency', currency: 'NOK', maximumFractionDigits: 0 }).format(totalPrice)}</span>
          </div>
          {totalDays > 0 && (
            <div>
              <span className="text-stone-500 text-xs mr-1">Tid:</span>
              <span className="font-bold text-stone-950">{totalDays} dager</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
