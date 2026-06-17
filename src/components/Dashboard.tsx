import { useState, useEffect } from 'react';
import { User, Keo, Discipline, CalculationLine } from '../types';
import KeoList from './KeoList';
import KeoForm from './KeoForm';
import KeoDetailPane from './KeoDetailPane';
import { Plus, Filter, TrendingUp, AlertCircle, CheckCircle2, ShieldAlert } from 'lucide-react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

interface DashboardProps {
  currentUser: User;
  users: User[];
}

type FilterStatus = 'Alle' | 'Utkast' | 'Til behandling' | 'Videresendt' | 'Godkjent' | 'Omstridt' | 'Avslått';

export default function Dashboard({ currentUser, users }: DashboardProps) {
  const [keos, setKeos] = useState<Keo[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [forwardingKeo, setForwardingKeo] = useState<Keo | null>(null);
  const [forwardingCalcs, setForwardingCalcs] = useState<{ markup_percent: number; extra_costs: number; extra_lines: CalculationLine[] } | undefined>(undefined);
  const [selectedKeo, setSelectedKeo] = useState<Keo | null>(null);
  const [loading, setLoading] = useState(true);
  
  const getDefaultFilter = (role: string): FilterStatus => {
    if (role === 'UE' || role === 'TUE') return 'Utkast';
    if (role === 'TE' || role === 'BH') return 'Til behandling';
    return 'Alle';
  };

  const [statusFilter, setStatusFilter] = useState<FilterStatus>(() => getDefaultFilter(currentUser.role));
  const [disciplineFilter, setDisciplineFilter] = useState<Discipline | 'Alle'>('Alle');

  const fetchKeos = () => {
    setLoading(true);
    fetch(`/api/keos?userId=${currentUser.id}&role=${currentUser.role}`)
      .then((res) => res.json())
      .then((data) => {
        setKeos(data);
        // Reselect current KEO if it exists to refresh details
        if (selectedKeo) {
          const updated = data.find((k: Keo) => k.id === selectedKeo.id);
          if (updated) setSelectedKeo(updated);
        }
        setLoading(false);
      });
  };

  useEffect(() => {
    setSelectedKeo(null);
    setShowForm(false);
    setForwardingKeo(null);
    setForwardingCalcs(undefined);
    setStatusFilter(getDefaultFilter(currentUser.role));
    fetchKeos();
  }, [currentUser]);

  // Rollestyrt sjekk for om et KEO er "til behandling" (pending)
  const isPendingFilter = (k: Keo) => {
    const isPending = k.status === 'Innsendt' || k.status === 'Under behandling';
    if (currentUser.role === 'UE' || currentUser.role === 'TUE') {
      return isPending && k.sender_id === currentUser.id;
    } else if (currentUser.role === 'TE') {
      // For TE: Hvis et mottatt krav er videresendt, ligger det til behandling hos BH, ikke oss!
      const hasBeenForwarded = keos.some(child => child.parent_keo_id === k.id);
      return isPending && k.receiver_id === currentUser.id && !hasBeenForwarded;
    } else {
      return isPending && k.receiver_id === currentUser.id;
    }
  };

  // Filtrering basert på disiplin/fag først, for å garantere 100% samsvar i alle tellere og KPIer
  const disciplineFilteredKeos = keos.filter(keo => 
    disciplineFilter === 'Alle' || keo.discipline === disciplineFilter
  );

  // Financial statistics basert på disiplinfiltrering
  const approvedSum = disciplineFilteredKeos.filter(k => k.status === 'Godkjent').reduce((sum, k) => sum + k.price, 0);
  const pendingActionSum = disciplineFilteredKeos.filter(isPendingFilter).reduce((sum, k) => sum + k.price, 0);
  const disputedSum = disciplineFilteredKeos.filter(k => k.status === 'Omstridt').reduce((sum, k) => sum + k.price, 0);
  const totalSum = disciplineFilteredKeos.reduce((sum, k) => sum + k.price, 0);
  const pendingActionCount = disciplineFilteredKeos.filter(isPendingFilter).length;

  const canCreateKeo = true; // Every role can create KEO/EO

  // Filter logic basert på status
  const filteredKeos = disciplineFilteredKeos.filter(keo => {
    if (statusFilter === 'Alle') return true;
    if (statusFilter === 'Utkast') {
      return keo.status === 'Utkast' && keo.sender_id === currentUser.id;
    }
    if (statusFilter === 'Godkjent') return keo.status === 'Godkjent';
    if (statusFilter === 'Omstridt') return keo.status === 'Omstridt';
    if (statusFilter === 'Avslått') return keo.status === 'Avslått';
    if (statusFilter === 'Til behandling') {
      return isPendingFilter(keo);
    }
    if (statusFilter === 'Videresendt') {
      const isUnderBehandling = keo.status === 'Innsendt' || keo.status === 'Under behandling';
      return isUnderBehandling && disciplineFilteredKeos.some(k => k.parent_keo_id === keo.id);
    }
    return true;
  });

  const filterButtons: { label: FilterStatus; count?: number }[] = [
    { label: 'Utkast', count: disciplineFilteredKeos.filter(k => k.status === 'Utkast' && k.sender_id === currentUser.id).length },
    { label: 'Til behandling', count: pendingActionCount },
    { 
      label: 'Videresendt', 
      count: disciplineFilteredKeos.filter(keo => {
        const isUnderBehandling = keo.status === 'Innsendt' || keo.status === 'Under behandling';
        return isUnderBehandling && disciplineFilteredKeos.some(k => k.parent_keo_id === keo.id);
      }).length 
    },
    { label: 'Godkjent', count: disciplineFilteredKeos.filter(k => k.status === 'Godkjent').length },
    { label: 'Omstridt', count: disciplineFilteredKeos.filter(k => k.status === 'Omstridt').length },
    { label: 'Avslått', count: disciplineFilteredKeos.filter(k => k.status === 'Avslått').length },
    { label: 'Alle', count: disciplineFilteredKeos.length },
  ];

  const disciplines: (Discipline | 'Alle')[] = ['Alle', 'Bygg', 'Elektro', 'Rør', 'Ventilasjon', 'Grunnarbeid', 'Annet'];

  return (
    <div className="h-full flex flex-col overflow-hidden select-none">
      
      {/* Filter status pills */}
      <div className="px-4 py-1.5 border-b border-stone-200/50 bg-white flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          {canCreateKeo && (
            <button
              title={currentUser.role === 'BH' ? 'Nytt endringspålegg' : 'Nytt KEO'}
              onClick={() => {
                setSelectedKeo(null);
                setForwardingKeo(null);
                setForwardingCalcs(undefined);
                setShowForm(true);
              }}
              className="inline-flex h-7 w-8 items-center justify-center rounded bg-[#6b9f67] text-xs font-semibold text-white transition-colors hover:bg-[#5f8f5c]"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          )}

          <div className="flex flex-wrap items-center gap-1.5">
            {filterButtons.map((btn) => {
              if (btn.label === 'Videresendt' && currentUser.role !== 'TE') return null;
              if (btn.label === 'Utkast' && currentUser.role === 'BH') return null;
              
              return (
                <button
                  key={btn.label}
                  onClick={() => setStatusFilter(btn.label)}
                  className={twMerge(
                    clsx(
                      'flex h-7 items-center gap-1.5 rounded px-2.5 text-xs font-semibold transition-colors',
                      statusFilter === btn.label 
                        ? 'bg-[#edf5ec] text-[#4f7f4c]' 
                        : 'bg-stone-200 hover:bg-stone-300 text-stone-700'
                    )
                  )}
                >
                  {btn.label}
                  {btn.count !== undefined && (
                    <span className={clsx(
                      'inline-flex h-3.5 min-w-3.5 items-center justify-center rounded-full px-1 text-[9px] leading-none font-normal',
                      statusFilter === btn.label ? 'bg-white text-stone-700' : 'bg-white text-stone-700'
                    )}>
                      {btn.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

        </div>

        <div className="flex items-center gap-2">
          <div className="flex h-7 items-center gap-1 bg-white border border-stone-300 rounded px-1.5">
            <Filter className="h-3 w-3 text-stone-500" />
            <select
              value={disciplineFilter}
              onChange={(e) => setDisciplineFilter(e.target.value as Discipline | 'Alle')}
              className="h-full text-xs border-0 py-0 pl-1 pr-6 text-stone-900 bg-white font-medium focus:ring-0 focus:outline-none"
            >
              {disciplines.map(d => (
                <option key={d} value={d}>{d === 'Alle' ? 'Alle fag' : d}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Main split-screen panel (Master-Detail) */}
      <div className="flex-1 flex overflow-hidden">
        
        {/* Left pane: Dense scrollable list */}
        <div className="w-[60%] h-full flex flex-col overflow-y-auto border-r border-stone-200">
          {loading ? (
            <div className="p-8 text-center text-xs text-stone-500">Laster endringsordrer...</div>
          ) : (
            <KeoList 
              keos={filteredKeos} 
              allKeos={keos}
              currentUser={currentUser} 
              selectedKeo={selectedKeo}
              onStatusChange={fetchKeos} 
              onForward={(keo, calcs) => {
                setSelectedKeo(null);
                setForwardingKeo(keo);
                setForwardingCalcs(calcs);
                setShowForm(true);
              }}
              onSelectKeo={(keo) => {
                setShowForm(false);
                setForwardingKeo(null);
                setForwardingCalcs(undefined);
                setSelectedKeo(keo);
              }}
            />
          )}
        </div>

        {/* Right pane: Details/Calculations pane OR Form OR Empty state dashboard */}
        <div className="w-[40%] h-full bg-white flex flex-col overflow-hidden">
          {showForm || forwardingKeo ? (
            <div className="h-full overflow-y-auto p-4">
              <KeoForm 
                currentUser={currentUser} 
                users={users} 
                forwardingKeo={forwardingKeo}
                forwardingCalcs={forwardingCalcs}
                onCancel={() => {
                  setShowForm(false);
                  setForwardingKeo(null);
                  setForwardingCalcs(undefined);
                }}
                onSuccess={() => {
                  setShowForm(false);
                  setForwardingKeo(null);
                  setForwardingCalcs(undefined);
                  fetchKeos();
                }}
              />
            </div>
          ) : selectedKeo ? (
            <KeoDetailPane 
              keo={selectedKeo} 
              allKeos={keos} 
              users={users} 
              currentUser={currentUser}
              onClose={() => setSelectedKeo(null)} 
              onStatusChange={fetchKeos}
              onForward={(keo, calcs) => {
                setSelectedKeo(null);
                setForwardingKeo(keo);
                setForwardingCalcs(calcs);
                setShowForm(true);
              }}
            />
          ) : (
            /* Premium Project Financial Summary when nothing is selected */
            <div className="h-full flex flex-col p-5 bg-stone-50/50 justify-between overflow-y-auto select-none">
              <div className="space-y-4">
                <div className="border-b border-stone-200 pb-2">
                  <h3 className="text-xs font-bold text-stone-400">Prosjektoppsummering</h3>
                  <h2 className="text-base font-bold text-stone-900 mt-0.5">Endringsordrer (EO)</h2>
                </div>

                {/* KPI Card Grid */}
                <div className="grid grid-cols-1 gap-3">
                  {/* Approved card */}
                  <div className="bg-white p-3 rounded-lg border border-stone-200 shadow-sm flex items-center justify-between">
                    <div className="space-y-0.5">
                      <span className="text-xs font-bold text-stone-500">Godkjente EO</span>
                      <p className="text-lg font-bold text-stone-950">
                        {new Intl.NumberFormat('no-NO', { style: 'currency', currency: 'NOK', maximumFractionDigits: 0 }).format(approvedSum)}
                      </p>
                    </div>
                    <div className="p-2 bg-emerald-50 rounded-full text-emerald-600">
                      <CheckCircle2 className="h-5 w-5" />
                    </div>
                  </div>

                  {/* Pending actions card */}
                  <div className="bg-white p-3 rounded-lg border border-stone-200 shadow-sm flex items-center justify-between">
                    <div className="space-y-0.5">
                      <span className="text-xs font-bold text-stone-500">Til behandling</span>
                      <p className="text-lg font-bold text-stone-950">
                        {new Intl.NumberFormat('no-NO', { style: 'currency', currency: 'NOK', maximumFractionDigits: 0 }).format(pendingActionSum)}
                      </p>
                    </div>
                    <div className="p-2 bg-amber-50 rounded-full text-amber-500">
                      <AlertCircle className="h-5 w-5" />
                    </div>
                  </div>

                  {/* Disputed card */}
                  <div className="bg-white p-3 rounded-lg border border-stone-200 shadow-sm flex items-center justify-between">
                    <div className="space-y-0.5">
                      <span className="text-xs font-bold text-stone-500">Omstridte krav (Tvistepotensial)</span>
                      <p className="text-lg font-bold text-stone-950">
                        {new Intl.NumberFormat('no-NO', { style: 'currency', currency: 'NOK', maximumFractionDigits: 0 }).format(disputedSum)}
                      </p>
                    </div>
                    <div className="p-2 bg-orange-50 rounded-full text-orange-600">
                      <ShieldAlert className="h-5 w-5 text-orange-600 shrink-0" />
                    </div>
                  </div>

                  {/* Total exposure card */}
                  <div className="bg-white p-3 rounded-lg border border-stone-200 shadow-sm flex items-center justify-between">
                    <div className="space-y-0.5">
                      <span className="text-xs font-bold text-stone-500">Samlet verdi (KEO/EO)</span>
                      <p className="text-lg font-bold text-stone-950">
                        {new Intl.NumberFormat('no-NO', { style: 'currency', currency: 'NOK', maximumFractionDigits: 0 }).format(totalSum)}
                      </p>
                    </div>
                    <div className="p-2 bg-indigo-50 rounded-full text-indigo-600">
                      <TrendingUp className="h-5 w-5" />
                    </div>
                  </div>
                </div>

                {/* Brief onboarding instructions */}
                <div className="bg-white p-3 rounded-lg border border-stone-200 text-xs text-stone-500 leading-relaxed space-y-2">
                  <p className="font-bold text-stone-700">💡 Hurtigtips for behandling:</p>
                  <ul className="list-disc pl-4 space-y-1">
                    <li>Klikk på en rad i venstre tabell for å åpne detaljer og kalkylen.</li>
                    <li>Som totalentreprenør kan du legge inn egne kalkyleposter og endre påslag under behandling.</li>
                    <li>Du kan godkjenne kravet direkte, eller videresende det til byggherre for endelig godkjenning.</li>
                  </ul>
                </div>
              </div>

              {/* Decorative branding element */}
              <div className="text-center text-xs text-stone-400 pt-6 border-t border-stone-200/50">
                KEO/EO Flyt v2.0 • Skrivebordsmodus aktivert
              </div>
            </div>
          )}
        </div>

      </div>
    </div>
  );
}
