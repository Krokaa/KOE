import React, { useState, useEffect } from 'react';
import { format } from 'date-fns';
import { Keo, User, CalculationLine, KeoStatus } from '../types';
import { X, FileText, Download, ArrowRight, Plus, Trash2, ShieldAlert } from 'lucide-react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

interface KeoDetailPaneProps {
  keo: Keo;
  allKeos: Keo[];
  users: User[];
  currentUser: User;
  onClose: () => void;
  onStatusChange: () => void;
  onForward: (keo: Keo, teCalculation?: { markup_percent: number; extra_costs: number; extra_lines: CalculationLine[] }) => void;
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

export default function KeoDetailPane({ keo, allKeos, users, currentUser, onClose, onStatusChange, onForward }: KeoDetailPaneProps) {
  const sender = users.find(u => u.id === keo.sender_id);
  const receiver = users.find(u => u.id === keo.receiver_id);
  
  const parentKeo = keo.parent_keo_id ? allKeos.find(k => k.id === keo.parent_keo_id) : null;
  const childKeos = allKeos.filter(k => k.parent_keo_id === keo.id);

  const getDecisionMaker = () => {
    if (keo.status !== 'Godkjent' && keo.status !== 'Avslått' && keo.status !== 'Omstridt') return null;

    // 1. If this is a child KEO (forwarded to BH)
    if (keo.parent_keo_id) {
      const bhUser = users.find(u => u.role === 'BH');
      return bhUser ? `${bhUser.name} (${bhUser.company})` : 'Byggherre';
    }

    // 2. If this has a child KEO (meaning it was forwarded to BH)
    const child = allKeos.find(k => k.parent_keo_id === keo.id);
    if (child) {
      const bhUser = users.find(u => u.role === 'BH');
      return bhUser ? `${bhUser.name} (${bhUser.company})` : 'Byggherre';
    }

    // 3. Otherwise, it was approved/rejected directly by the receiver of this KEO
    const decider = users.find(u => u.id === keo.receiver_id);
    return decider ? `${decider.name} (${decider.company})` : 'Mottaker';
  };

  // Parse existing calculation lines, or make a default one for compatibility
  const initialLines = keo.calculation_lines && keo.calculation_lines.length > 0 
    ? keo.calculation_lines 
    : [{ id: 'base', description: 'Opprinnelig sum', unit: 'stk', quantity: 1, unit_price: keo.price, total: keo.price }];

  // TE-specific processing states
  const [teMarkup, setTeMarkup] = useState<number>(keo.markup_percent || 0);
  const [teLines, setTeLines] = useState<CalculationLine[]>(
    initialLines.filter(l => l.isTeLine)
  );

  // Inline inputs for adding new TE lines
  const [newLineDesc, setNewLineDesc] = useState('');
  const [newLineUnit, setNewLineUnit] = useState('Timer');
  const [newLineQty, setNewLineQty] = useState('');
  const [newLinePrice, setNewLinePrice] = useState('');

  const [isProcessing, setIsProcessing] = useState(false);

  // Sync state if selected KEO changes
  useEffect(() => {
    setTeMarkup(keo.markup_percent || 0);
    setTeLines(
      (keo.calculation_lines || []).filter(l => l.isTeLine)
    );
  }, [keo]);

  const subcontractorLines = initialLines.filter(l => !l.isTeLine);
  const subSum = subcontractorLines.reduce((sum, l) => sum + l.total, 0);
  const teLinesSum = teLines.reduce((sum, l) => sum + l.total, 0);
  const markupSum = subSum * (teMarkup / 100);
  const grandTotal = subSum + markupSum + teLinesSum;

  const handleAddTeLine = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLineDesc || !newLineQty || !newLinePrice) return;

    const qty = Number(newLineQty);
    const uPrice = Number(newLinePrice);
    const newLine: CalculationLine = {
      id: Date.now().toString(),
      description: newLineDesc,
      unit: newLineUnit,
      quantity: qty,
      unit_price: uPrice,
      total: qty * uPrice,
      isTeLine: true
    };

    setTeLines([...teLines, newLine]);
    setNewLineDesc('');
    setNewLineQty('');
    setNewLinePrice('');
  };

  const handleRemoveTeLine = (id: string) => {
    setTeLines(teLines.filter(l => l.id !== id));
  };

  const handleDirectApprove = async () => {
    setIsProcessing(true);
    const finalLines = [...subcontractorLines, ...teLines];
    if (teMarkup > 0) {
      finalLines.push({
        id: 'markup',
        description: `Totalentreprenør påslag (${teMarkup}%)`,
        unit: '%',
        quantity: 1,
        unit_price: markupSum,
        total: markupSum,
        isTeLine: true
      });
    }

    try {
      const res = await fetch(`/api/keos/${keo.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          status: 'Godkjent',
          price: grandTotal,
          markup_percent: teMarkup,
          extra_costs: teLinesSum,
          calculation_lines: finalLines,
          userId: currentUser.id
        })
      });
      if (res.ok) {
        onStatusChange();
      }
    } catch (error) {
      console.error('Failed to approve KEO', error);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDirectReject = async () => {
    setIsProcessing(true);
    try {
      const res = await fetch(`/api/keos/${keo.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'Avslått', userId: currentUser.id })
      });
      if (res.ok) {
        onStatusChange();
      }
    } catch (error) {
      console.error('Failed to reject KEO', error);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDirectOmstridt = async () => {
    setIsProcessing(true);
    const finalLines = [...subcontractorLines, ...teLines];
    if (teMarkup > 0) {
      finalLines.push({
        id: 'markup',
        description: `Totalentreprenør påslag (${teMarkup}%)`,
        unit: '%',
        quantity: 1,
        unit_price: markupSum,
        total: markupSum,
        isTeLine: true
      });
    }

    try {
      const res = await fetch(`/api/keos/${keo.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          status: 'Omstridt',
          price: grandTotal,
          markup_percent: teMarkup,
          extra_costs: teLinesSum,
          calculation_lines: finalLines,
          userId: currentUser.id
        })
      });
      if (res.ok) {
        onStatusChange();
      }
    } catch (error) {
      console.error('Failed to mark KEO as disputed', error);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleStatusUpdate = async (newStatus: KeoStatus) => {
    setIsProcessing(true);
    try {
      const res = await fetch(`/api/keos/${keo.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus, userId: currentUser.id })
      });
      if (res.ok) {
        onStatusChange();
      }
    } catch (error) {
      console.error('Failed to update status', error);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleForwardToBh = () => {
    // Send calculations back to Dashboard to pop up prefilled KeoForm
    onForward(keo, {
      markup_percent: teMarkup,
      extra_costs: teLinesSum,
      extra_lines: teLines
    });
  };

  const hasBeenForwarded = allKeos.some(k => k.parent_keo_id === keo.id);
  const isReceiver = keo.receiver_id === currentUser.id;
  const isSender = keo.sender_id === currentUser.id;
  const canTeProcess = currentUser.role === 'TE' && isReceiver && (keo.status === 'Innsendt' || keo.status === 'Under behandling') && !hasBeenForwarded;

  return (
    <div className="h-full flex flex-col bg-stone-50 border-l border-stone-200 shadow-sm overflow-hidden select-none">
      {/* Header bar */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-stone-200 bg-stone-100">
        <div className="flex items-center gap-2 overflow-hidden">
          <FileText className="h-4 w-4 text-stone-500 shrink-0" />
          <div className="truncate">
            <h2 className="text-sm font-bold text-stone-900 truncate">{keo.title}</h2>
            <p className="text-xs text-stone-500 truncate">Endrings-ID: EO-{keo.id} · Ref: {keo.reference || '-'}</p>
          </div>
        </div>
        <button 
          onClick={onClose}
          className="p-1 text-stone-400 hover:text-stone-600 hover:bg-stone-200 rounded transition-colors"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Pane content - Scrollbar inside */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs bg-stone-50">
        
        {/* Sender / Receiver mini-card */}
        <div className="grid grid-cols-2 gap-4 border-b border-stone-200 pb-3">
          <div>
            <span className="font-bold text-stone-500">Fra</span>
            <p className="mt-1 font-bold text-stone-900 truncate">{sender?.company}</p>
            <p className="text-stone-500 truncate">{sender?.name}</p>
          </div>
          <div>
            <span className="font-bold text-stone-500">Til</span>
            <p className="mt-1 font-bold text-stone-900 truncate">{receiver?.company}</p>
            <p className="text-stone-500 truncate">{receiver?.name}</p>
          </div>
        </div>

        {/* Description */}
        <div>
          <h4 className="font-bold text-stone-600 mb-1.5">Beskrivelse / Begrunnelse</h4>
          <div className="text-stone-700 whitespace-pre-wrap leading-relaxed max-h-40 overflow-y-auto">
            {keo.description || 'Ingen beskrivelse oppgitt.'}
          </div>
        </div>

        {/* Calculation Lines Table */}
        <div>
          <h4 className="font-bold text-stone-600 mb-2">Kalkyle og kostnadsoppsett</h4>
          <div className="border border-stone-200 rounded overflow-hidden bg-white">
            <table className="min-w-full table-fixed divide-y divide-stone-200">
              <thead className="bg-stone-50 font-bold text-stone-500">
                <tr>
                  <th scope="col" className="px-3 py-2 text-left">Beskrivelse</th>
                  <th scope="col" className="px-2 py-2 text-center w-12">Enh</th>
                  <th scope="col" className="px-2 py-2 text-right w-12">Ant</th>
                  <th scope="col" className="px-2 py-2 text-right w-24">Enhetspris</th>
                  <th scope="col" className="px-3 py-2 text-right w-24">Sum</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 bg-white">
                {/* Subcontractor estimation rows */}
                {subcontractorLines.map((line, idx) => (
                  <tr key={line.id || idx} className="align-top">
                    <td className="px-3 py-2 text-stone-900 font-semibold break-words">{line.description}</td>
                    <td className="px-2 py-2 text-center text-stone-500">{line.unit}</td>
                    <td className="px-2 py-2 text-right text-stone-600 tabular-nums">{line.quantity}</td>
                    <td className="px-2 py-2 text-right text-stone-600 tabular-nums">{new Intl.NumberFormat('no-NO').format(line.unit_price)}</td>
                    <td className="px-3 py-2 text-right text-stone-900 font-bold tabular-nums">{new Intl.NumberFormat('no-NO', { style: 'currency', currency: 'NOK', maximumFractionDigits: 0 }).format(line.total)}</td>
                  </tr>
                ))}

                {/* Subtotal for Subcontractor */}
                {teMarkup > 0 || teLines.length > 0 ? (
                  <tr className="bg-stone-50 font-semibold text-stone-600">
                    <td colSpan={4} className="px-3 py-1.5 text-right">Sum UE:</td>
                    <td className="px-3 py-1.5 text-right text-stone-900 tabular-nums">{new Intl.NumberFormat('no-NO', { style: 'currency', currency: 'NOK', maximumFractionDigits: 0 }).format(subSum)}</td>
                  </tr>
                ) : null}

                {/* TE Markup row */}
                {teMarkup > 0 && (
                  <tr className="align-top">
                    <td className="px-3 py-2 font-semibold text-stone-900">Påslag TE ({teMarkup}%)</td>
                    <td className="px-2 py-2 text-center text-stone-500">%</td>
                    <td className="px-2 py-2 text-right text-stone-600 tabular-nums">1</td>
                    <td className="px-2 py-2 text-right text-stone-600 tabular-nums">{new Intl.NumberFormat('no-NO').format(markupSum)}</td>
                    <td className="px-3 py-2 text-right font-bold text-stone-900 tabular-nums">{new Intl.NumberFormat('no-NO', { style: 'currency', currency: 'NOK', maximumFractionDigits: 0 }).format(markupSum)}</td>
                  </tr>
                )}

                {/* TE Additional work lines */}
                {teLines.map((line) => (
                  <tr key={line.id} className="align-top">
                    <td className="px-3 py-2 font-semibold text-stone-900">
                      <div className="flex items-start gap-1">
                      {canTeProcess && (
                        <button 
                          onClick={() => handleRemoveTeLine(line.id)}
                          className="text-red-500 hover:text-red-700 p-0.5 rounded hover:bg-stone-100"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                      <span className="break-words">{line.description}</span>
                      </div>
                    </td>
                    <td className="px-2 py-2 text-center text-stone-500">{line.unit}</td>
                    <td className="px-2 py-2 text-right text-stone-600 tabular-nums">{line.quantity}</td>
                    <td className="px-2 py-2 text-right text-stone-600 tabular-nums">{new Intl.NumberFormat('no-NO').format(line.unit_price)}</td>
                    <td className="px-3 py-2 text-right font-bold text-stone-900 tabular-nums">{new Intl.NumberFormat('no-NO', { style: 'currency', currency: 'NOK', maximumFractionDigits: 0 }).format(line.total)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-stone-50 text-stone-950 border-t border-stone-200 font-bold">
                <tr>
                  <td colSpan={4} className="px-3 py-2 text-right">Totalpris:</td>
                  <td className="px-3 py-2 text-right text-sm tabular-nums">{new Intl.NumberFormat('no-NO', { style: 'currency', currency: 'NOK', maximumFractionDigits: 0 }).format(grandTotal)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          {keo.time_days > 0 && (
            <p className="text-right text-stone-500 mt-1.5">Konsekvens for tid: <span className="font-bold text-stone-900">{keo.time_days} dager</span></p>
          )}
        </div>

        {/* Decision display block */}
        {getDecisionMaker() && (
          <div>
            <h4 className="font-bold text-stone-600 mb-1.5">
              {keo.status === 'Godkjent' ? 'Godkjenningsvedtak' : keo.status === 'Omstridt' ? 'Omstridt vedtak' : 'Avslagsvedtak'}
            </h4>
            <div className="rounded border border-stone-200 bg-white p-3 shadow-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="font-bold text-stone-900">
                  {keo.status === 'Godkjent' ? 'Godkjent' : keo.status === 'Omstridt' ? 'Omstridt / hoppeplikt' : 'Avslått'}
                </span>
                <span className="text-stone-500 tabular-nums">
                  {keo.updated_at ? format(new Date(keo.updated_at), 'dd.MM.yyyy HH:mm') : ''}
                </span>
              </div>
              <p className="mt-1.5 text-stone-600">
                Beslutning tatt av <span className="font-bold text-stone-900">{getDecisionMaker()}</span>
              </p>
            </div>
          </div>
        )}

        {/* Status indicator row */}
        {!getDecisionMaker() && (
          <div className="flex flex-wrap items-start justify-between gap-3 rounded border border-stone-200 bg-stone-50/60 p-3">
            {(() => {
              const display = getStatusDisplay(keo, hasBeenForwarded, currentUser.role, currentUser.id);
              return (
                <span className={twMerge(clsx(
                  'rounded px-2 py-0.5 text-xs font-bold', 
                  display.className
                ))}>
                  {display.text}
                </span>
              );
            })()}
            <div className="grid grid-cols-[auto_auto] gap-x-2 gap-y-1 text-right text-xs text-stone-500 leading-tight tabular-nums">
              <span className="text-stone-400">Opprettet:</span>
              <span>{format(new Date(keo.created_at), 'dd.MM.yyyy HH:mm')}</span>
              {keo.updated_at && keo.updated_at !== keo.created_at && (
                <>
                  <span className="text-stone-400">Sist endret:</span>
                  <span>{format(new Date(keo.updated_at), 'dd.MM.yyyy HH:mm')}</span>
                </>
              )}
            </div>
          </div>
        )}

        {/* TE Interactive calculation builder (Only shown if role is TE and under consideration) */}
        {canTeProcess && (
          <div className="bg-stone-50 rounded border border-indigo-150 p-3 space-y-3">
            <h5 className="text-xs font-bold text-indigo-900 flex items-center gap-1">
              <span>Legg til kalkyleregnskap (TE)</span>
            </h5>
            
            {/* Markup slider/number */}
            <div className="flex items-center justify-between gap-4 text-xs">
              <label className="font-medium text-stone-600">Påslag på UE-del (%):</label>
              <div className="flex items-center gap-1.5">
                <input 
                  type="number" 
                  min="0"
                  max="100"
                  value={teMarkup} 
                  onChange={(e) => setTeMarkup(Math.max(0, Number(e.target.value)))}
                  className="w-16 rounded border border-stone-300 px-1.5 py-0.5 text-right font-semibold text-stone-900"
                />
                <span className="text-stone-400 font-medium">%</span>
              </div>
            </div>

            {/* Custom line builder */}
            <form onSubmit={handleAddTeLine} className="space-y-2 pt-2 border-t border-stone-200">
              <p className="text-xs font-bold text-stone-500">Legg til egne poster (arbeid, rigg/drift):</p>
              <div className="grid grid-cols-2 gap-2">
                <input 
                  type="text" 
                  placeholder="Beskrivelse" 
                  value={newLineDesc}
                  onChange={(e) => setNewLineDesc(e.target.value)}
                  className="rounded border border-stone-300 px-2 py-1 text-xs col-span-2 bg-white"
                  required
                />
                <select 
                  value={newLineUnit}
                  onChange={(e) => setNewLineUnit(e.target.value)}
                  className="rounded border border-stone-300 px-1 py-1 text-xs bg-white"
                >
                  <option value="Timer">Timer</option>
                  <option value="stk">stk</option>
                  <option value="m">meter</option>
                  <option value="Sum">Sum</option>
                </select>
                <div className="flex gap-1">
                  <input 
                    type="number" 
                    placeholder="Ant" 
                    value={newLineQty}
                    onChange={(e) => setNewLineQty(e.target.value)}
                    className="w-1/2 rounded border border-stone-300 px-1.5 py-1 text-xs text-right bg-white"
                    required
                  />
                  <input 
                    type="number" 
                    placeholder="Pris" 
                    value={newLinePrice}
                    onChange={(e) => setNewLinePrice(e.target.value)}
                    className="w-1/2 rounded border border-stone-300 px-1.5 py-1 text-xs text-right bg-white"
                    required
                  />
                </div>
              </div>
              <button 
                type="submit"
                className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1 bg-white hover:bg-stone-100 border border-stone-300 text-stone-700 text-xs font-semibold rounded shadow-sm transition-colors"
              >
                <Plus className="h-3.5 w-3.5" /> Legg til kalkylelinje
              </button>
            </form>
          </div>
        )}

        {/* Relaterte endringer (Parent/Child relations) */}
        {(parentKeo || childKeos.length > 0) && (
          <div className="border-t border-stone-200 pt-4">
            <h4 className="font-bold text-stone-600 mb-2">Relaterte endringer</h4>
            <div className="space-y-1.5">
              {parentKeo && (
                <div className="flex items-center gap-2 rounded border border-stone-200 bg-white px-2 py-1.5">
                  <ArrowRight className="h-3.5 w-3.5 text-stone-400 rotate-180 shrink-0" />
                  <span className="text-stone-500 shrink-0">Basert på:</span>
                  <span className="font-bold text-stone-900 truncate">EO-{parentKeo.id} - {parentKeo.title}</span>
                </div>
              )}
              {childKeos.map(child => (
                <div key={child.id} className="flex items-center gap-2 rounded border border-stone-200 bg-white px-2 py-1.5">
                  <ArrowRight className="h-3.5 w-3.5 text-stone-400 shrink-0" />
                  <span className="text-stone-500 shrink-0">Videresendt som:</span>
                  <span className="font-bold text-stone-900 truncate">EO-{child.id} - {child.title}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Hendelseslogg / Audit Trail */}
        <div className="border-t border-stone-200 pt-4 select-none">
          <h4 className="font-bold text-stone-600 mb-3">Hendelseslogg</h4>
          {keo.history && keo.history.length > 0 ? (
            <div className="relative border-l border-stone-200 ml-2.5 pl-4 space-y-4 py-1">
              {keo.history.map((event, idx) => {
                const isSystem = event.action.includes('Automatisk');
                
                return (
                  <div key={idx} className="relative">
                    {/* Circle bullet node */}
                    <div className={clsx(
                      "absolute -left-[21.5px] top-1.5 rounded-full h-3 w-3 border-2 border-white shadow-sm shrink-0",
                      event.action.includes('Godkjent') 
                        ? "bg-emerald-600" 
                        : event.action.includes('Avslått') 
                          ? "bg-red-500" 
                          : event.action.includes('Omstridt') 
                            ? "bg-orange-500 animate-pulse" 
                            : "bg-stone-400"
                    )} />
                    
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-stone-900">{event.action}</span>
                        {isSystem && (
                          <span className="bg-stone-100 text-stone-400 text-xs font-medium px-1 rounded">
                            System
                          </span>
                        )}
                      </div>
                      
                      <div className="flex items-center gap-1.5 text-stone-500">
                        <span className="font-semibold text-stone-500">{event.user_name}</span>
                        <span>•</span>
                        <span className="tabular-nums">{format(new Date(event.timestamp), 'dd.MM.yyyy HH:mm')}</span>
                      </div>
                      
                      {event.comment && (
                        <p className="text-stone-500 italic mt-0.5 leading-relaxed whitespace-pre-wrap">
                          {event.comment}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* Fallback when no history is stored yet (e.g. for old seed data) */
            <div className="relative border-l border-stone-200 ml-2.5 pl-4 space-y-4 py-1">
               {/* Siste vedtak/bevegelse-innslag hvis status er endret */}
               {keo.status !== 'Utkast' && keo.updated_at && keo.updated_at !== keo.created_at && (
                 <div className="relative">
                   <div className={clsx(
                     "absolute -left-[21.5px] top-1.5 rounded-full h-3 w-3 border-2 border-white shadow-sm shrink-0",
                     keo.status === 'Godkjent' 
                       ? "bg-emerald-600" 
                       : keo.status === 'Omstridt' 
                         ? "bg-orange-500 animate-pulse" 
                         : "bg-red-500"
                   )} />
                   <div className="space-y-0.5">
                     <div className="font-bold text-stone-800 text-xs">
                       {keo.status === 'Godkjent' 
                         ? 'Vedtak: Godkjent' 
                         : keo.status === 'Omstridt' 
                           ? 'Omstridt / Hoppeplikt iverksatt' 
                           : 'Vedtak: Avslått'}
                     </div>
                     <div className="text-stone-500 font-semibold">
                       {getDecisionMaker() || 'Saksbehandler'} • {format(new Date(keo.updated_at), 'dd.MM.yyyy HH:mm')}
                     </div>
                     <p className="text-stone-500 italic mt-0.5">Historisk handling før v2.0-loggoppdatering.</p>
                   </div>
                 </div>
               )}

               <div className="relative">
                 <div className="absolute -left-[21.5px] top-1.5 rounded-full h-3 w-3 border-2 border-white shadow-sm bg-stone-400" />
                 <div className="space-y-0.5">
                   <div className="font-bold text-stone-900">Krav registrert</div>
                   <div className="text-stone-500 font-semibold">{sender?.name || 'Avsender'} • {format(new Date(keo.created_at), 'dd.MM.yyyy HH:mm')}</div>
                   <p className="text-stone-500 italic mt-0.5">Opprinnelig opprettelse registrert i systemet.</p>
                 </div>
               </div>
             </div>
          )}
        </div>

      </div>

      {/* Action Footer (Sticky bottom) */}
      <div className="px-4 py-3 bg-stone-100 border-t border-stone-200 flex flex-wrap gap-2 shrink-0 justify-between items-center select-none">
        
        {/* Simple sender actions */}
        {isSender && keo.status === 'Utkast' && (
          <button 
            onClick={() => handleStatusUpdate('Innsendt')}
            disabled={isProcessing}
            className="w-full px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded shadow transition-colors disabled:opacity-50"
          >
            Send inn endringskrav
          </button>
        )}

        {/* Simple receiver non-TE actions */}
        {isReceiver && keo.status === 'Innsendt' && currentUser.role !== 'TE' && (
          <button 
            onClick={() => handleStatusUpdate('Under behandling')}
            disabled={isProcessing}
            className="w-full px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold rounded shadow transition-colors disabled:opacity-50"
          >
            Sett under behandling
          </button>
        )}

        {/* Under review non-TE actions */}
        {isReceiver && keo.status === 'Under behandling' && currentUser.role !== 'TE' && (
          <div className="w-full flex flex-col gap-2">
            <div className="flex gap-2">
              <button 
                onClick={() => handleStatusUpdate('Godkjent')}
                disabled={isProcessing}
                className="w-1/2 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded shadow transition-colors disabled:opacity-50"
              >
                Godkjenn
              </button>
              <button 
                onClick={() => handleStatusUpdate('Avslått')}
                disabled={isProcessing}
                className="w-1/2 px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded shadow transition-colors disabled:opacity-50"
              >
                Avslå helt
              </button>
            </div>
            <button 
              onClick={() => handleStatusUpdate('Omstridt')}
              disabled={isProcessing}
              className="w-full px-3 py-1.5 bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold rounded shadow transition-colors disabled:opacity-50 flex items-center justify-center gap-1"
            >
              <ShieldAlert className="h-3.5 w-3.5 text-orange-100" /> Avvis, men krev utførelse (Omstridt / Hoppeplikt)
            </button>
          </div>
        )}

        {/* TE Action Panel (Can approve directly OR forward OR dispute) */}
        {canTeProcess && (
          <div className="w-full flex flex-col gap-2">
            <div className="grid grid-cols-3 gap-2">
              <button 
                onClick={handleDirectApprove}
                disabled={isProcessing}
                className="px-2 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded shadow-md transition-colors disabled:opacity-50"
              >
                Godkjenn
              </button>
              <button 
                onClick={handleDirectReject}
                disabled={isProcessing}
                className="px-2 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-bold rounded shadow-md transition-colors disabled:opacity-50"
              >
                Avslå helt
              </button>
              <button 
                onClick={handleDirectOmstridt}
                disabled={isProcessing}
                className="px-2 py-2 bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold rounded shadow-md transition-colors disabled:opacity-50"
              >
                Omstridt
              </button>
            </div>
            
            <button 
              onClick={handleForwardToBh}
              disabled={isProcessing}
              className="w-full px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded shadow-md transition-colors disabled:opacity-50 flex items-center justify-center gap-1"
            >
              {hasBeenForwarded ? 'Oppdater og videresend til byggherre' : 'Videresend til byggherre'} <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Approved state actions */}
        {keo.status === 'Godkjent' && (
          <div className="w-full flex items-center justify-between">
            <span className="text-xs text-stone-500 font-bold">EO godkjent</span>
            <button 
              onClick={() => alert(`Laster ned EO-${keo.id} som PDF...`)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-stone-300 hover:bg-stone-100 text-stone-700 text-xs font-semibold rounded shadow-sm transition-colors"
            >
              <Download className="h-3.5 w-3.5" /> Last ned PDF
            </button>
          </div>
        )}

        {/* Rejected state marker with Protest / Hoppeplikt Option */}
        {keo.status === 'Avslått' && (
          <div className="w-full flex flex-col gap-2">
            <div className="py-1.5 bg-rose-100 text-stone-950 font-semibold text-center rounded text-xs flex items-center justify-center gap-1">
              <ShieldAlert className="h-3.5 w-3.5 text-stone-600" /> Endringskravet er avslått
            </div>
            {isSender && (
              <button 
                onClick={() => handleStatusUpdate('Omstridt')}
                disabled={isProcessing}
                className="w-full px-3 py-1.5 bg-orange-650 hover:bg-orange-700 text-white text-xs font-bold rounded shadow transition-colors disabled:opacity-50 flex items-center justify-center gap-1"
              >
                <ShieldAlert className="h-3.5 w-3.5 text-orange-100" /> Iverksett under protest (Marker som omstridt / Hoppeplikt)
              </button>
            )}
            {isReceiver && (
              <button 
                onClick={() => handleStatusUpdate('Omstridt')}
                disabled={isProcessing}
                className="w-full px-3 py-1.5 bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold rounded shadow transition-colors disabled:opacity-50 flex items-center justify-center gap-1"
              >
                <ShieldAlert className="h-3.5 w-3.5 text-orange-100" /> Krev utførelse under hoppeplikt (Marker som omstridt)
              </button>
            )}
          </div>
        )}

        {/* Omstridt state marker */}
        {keo.status === 'Omstridt' && (
          <div className="w-full flex flex-col gap-1 select-none">
            <div className="py-1.5 bg-orange-100 text-stone-950 font-bold text-center rounded text-xs flex items-center justify-center gap-1">
              <ShieldAlert className="h-3.5 w-3.5 text-stone-600 animate-pulse" /> Kravet er omstridt – utføres under protest
            </div>
            <p className="text-xs text-stone-500 text-center italic mt-0.5">
              Entreprenøren plikter å utføre arbeidet (hoppeplikt etter NS 8407 / 8417). Tvisten avgjøres i etterkant.
            </p>
          </div>
        )}
      </div>

    </div>
  );
}
