import React, { useState, useEffect } from 'react';
import { User, Keo, CalculationLine } from '../types';
import { Plus, Trash2, ArrowRight } from 'lucide-react';

interface KeoFormProps {
  currentUser: User;
  users: User[];
  forwardingKeo?: Keo | null;
  forwardingCalcs?: { markup_percent: number; extra_costs: number; extra_lines: CalculationLine[] };
  onCancel: () => void;
  onSuccess: () => void;
}

export default function KeoForm({ currentUser, users, forwardingKeo, forwardingCalcs, onCancel, onSuccess }: KeoFormProps) {
  const [loading, setLoading] = useState(false);
  
  // UE/TUE can only send to TE. TE can only send to BH.
  const possibleReceivers = users.filter(u => {
    if (currentUser.role === 'UE' || currentUser.role === 'TUE') return u.role === 'TE';
    if (currentUser.role === 'TE') return u.role === 'BH';
    if (currentUser.role === 'BH') return u.role === 'TE';
    return false;
  });

  // Calculate default values based on forwarding context or fresh creation
  const defaultReceiverId = forwardingKeo 
    ? (possibleReceivers.find(u => u.role === 'BH')?.id || '') 
    : (possibleReceivers[0]?.id || '');

  const [formData, setFormData] = useState({
    receiver_id: defaultReceiverId.toString(),
    title: forwardingKeo ? `Videresendt: ${forwardingKeo.title}` : '',
    reference: forwardingKeo ? forwardingKeo.reference : '',
    time_days: forwardingKeo ? forwardingKeo.time_days.toString() : '0',
    description: forwardingKeo 
      ? `Opprinnelig krav fra ${forwardingKeo.sender_name} (EO-${forwardingKeo.id}):\n${forwardingKeo.description}` 
      : '',
    discipline: forwardingKeo?.discipline || (currentUser.disciplines?.[0] || 'Annet')
  });

  // Load subcontractor calculation lines or fallback
  const subLines = forwardingKeo 
    ? (forwardingKeo.calculation_lines && forwardingKeo.calculation_lines.length > 0 
        ? forwardingKeo.calculation_lines.filter(l => !l.isTeLine) 
        : [{ id: 'ue-flat', description: 'Opprinnelig sum', unit: 'stk', quantity: 1, unit_price: forwardingKeo.price, total: forwardingKeo.price }])
    : [];

  const initialTeLines = forwardingCalcs?.extra_lines || [];
  const initialMarkup = forwardingCalcs?.markup_percent || 0;

  // Calculation lines state for fresh KEOs or TE additional lines
  const [calcLines, setCalcLines] = useState<CalculationLine[]>(() => {
    if (forwardingKeo) {
      return initialTeLines;
    } else if (currentUser.role === 'BH') {
      return [];
    } else {
      // Start with one blank row for new KEO
      return [{ id: '1', description: 'Egen post', unit: 'Timer', quantity: 10, unit_price: 750, total: 7500 }];
    }
  });

  const [teMarkup, setTeMarkup] = useState<number>(initialMarkup);

  // Math calculations
  const subSum = subLines.reduce((sum, l) => sum + l.total, 0);
  const markupSum = subSum * (teMarkup / 100);
  const teLinesSum = calcLines.reduce((sum, l) => sum + l.total, 0);
  const grandTotal = forwardingKeo 
    ? (subSum + markupSum + teLinesSum) 
    : calcLines.reduce((sum, l) => sum + l.total, 0);

  // Sync if forwarding target changes
  useEffect(() => {
    if (forwardingKeo) {
      setFormData(prev => ({
        ...prev,
        receiver_id: (possibleReceivers.find(u => u.role === 'BH')?.id || '').toString(),
        title: `Videresendt: ${forwardingKeo.title}`,
        reference: forwardingKeo.reference,
        time_days: forwardingKeo.time_days.toString(),
        description: `Opprinnelig krav fra ${forwardingKeo.sender_name} (EO-${forwardingKeo.id}):\n${forwardingKeo.description}`,
        discipline: forwardingKeo.discipline || 'Annet'
      }));
      setCalcLines(forwardingCalcs?.extra_lines || []);
      setTeMarkup(forwardingCalcs?.markup_percent || 0);
    }
  }, [forwardingKeo, forwardingCalcs]);

  const handleAddLine = () => {
    const newLine: CalculationLine = {
      id: Date.now().toString(),
      description: '',
      unit: 'Timer',
      quantity: 1,
      unit_price: 0,
      total: 0
    };
    setCalcLines([...calcLines, newLine]);
  };

  const handleRemoveLine = (id: string) => {
    setCalcLines(calcLines.filter(l => l.id !== id));
  };

  const handleLineChange = (id: string, field: keyof CalculationLine, val: string | number) => {
    const updated = calcLines.map(line => {
      if (line.id === id) {
        const updatedLine = { ...line, [field]: val };
        
        // Recalculate total if qty or unit price changes
        if (field === 'quantity' || field === 'unit_price') {
          const qty = field === 'quantity' ? Number(val) : line.quantity;
          const price = field === 'unit_price' ? Number(val) : line.unit_price;
          updatedLine.total = qty * price;
        }
        return updatedLine;
      }
      return line;
    });
    setCalcLines(updated);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    
    // Assemble final calculation lines
    let finalCalculationLines: CalculationLine[] = [];
    
    if (forwardingKeo) {
      // Forwarded KEO combines sub-lines + TE markups + TE lines
      const mappedTeLines = calcLines.map(l => ({ ...l, isTeLine: true }));
      finalCalculationLines = [...subLines, ...mappedTeLines];
      if (teMarkup > 0) {
        finalCalculationLines.push({
          id: 'markup',
          description: `Totalentreprenør påslag (${teMarkup}%)`,
          unit: '%',
          quantity: 1,
          unit_price: markupSum,
          total: markupSum,
          isTeLine: true
        });
      }
    } else {
      finalCalculationLines = calcLines;
    }

    try {
      const res = await fetch('/api/keos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sender_id: currentUser.id,
          receiver_id: Number(formData.receiver_id),
          title: formData.title,
          reference: formData.reference,
          price: grandTotal,
          time_days: Number(formData.time_days),
          description: formData.description,
          parent_keo_id: forwardingKeo ? forwardingKeo.id : null,
          markup_percent: forwardingKeo ? teMarkup : 0,
          extra_costs: forwardingKeo ? teLinesSum : 0,
          discipline: formData.discipline,
          calculation_lines: finalCalculationLines,
          status: forwardingKeo ? 'Innsendt' : (currentUser.role === 'BH' ? 'Innsendt' : 'Utkast')
        })
      });
      
      if (res.ok) {
        // If forwarding, we also need to update the parent KEO status to 'Videresendt' or 'Under behandling'
        if (forwardingKeo) {
          await fetch(`/api/keos/${forwardingKeo.id}/status`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: 'Under behandling', userId: currentUser.id })
          });
        }
        onSuccess();
      }
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  const getButtonText = () => {
    if (forwardingKeo) return 'Videresend krav';
    if (currentUser.role === 'BH') return 'Utsted endringspålegg';
    return 'Lagre som utkast';
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4 text-xs select-none">
      
      {/* Title Header */}
      <div className="border-b border-stone-200 pb-2">
        <h2 className="text-sm font-bold text-stone-900">
          {forwardingKeo ? 'Videresend KEO til Byggherre' : (currentUser.role === 'BH' ? 'Utsted nytt endringspålegg' : 'Opprett nytt KEO')}
        </h2>
        <p className="text-xs text-stone-400 mt-0.5">
          {forwardingKeo ? 'Legg til egne poster og påslag før du sender kravet videre.' : (currentUser.role === 'BH' ? 'Beskriv endringspålegget du ønsker å utstede til totalentreprenøren.' : 'Bygg opp ditt endringskrav linje for linje.')}
        </p>
      </div>

      {/* Basic Metadata inputs */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 bg-stone-50 p-2.5 rounded border border-stone-200/50">
        <div>
          <label className="block text-xs font-bold text-stone-500">Mottaker</label>
          <select
            required
            className="mt-1 block w-full rounded border border-stone-300 py-1 pl-2 pr-8 text-stone-900 bg-white font-semibold focus:ring-1 focus:ring-emerald-500 focus:outline-none"
            value={formData.receiver_id}
            onChange={e => setFormData({...formData, receiver_id: e.target.value})}
          >
            {possibleReceivers.map(u => (
              <option key={u.id} value={u.id}>{u.name} ({u.company})</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-bold text-stone-500">Fagområde</label>
          <select
            required
            className="mt-1 block w-full rounded border border-stone-300 py-1 pl-2 pr-8 text-stone-900 bg-white font-semibold focus:ring-1 focus:ring-emerald-500 focus:outline-none"
            value={formData.discipline}
            onChange={e => setFormData({...formData, discipline: e.target.value})}
          >
            <option value="Bygg">Bygg</option>
            <option value="Elektro">Elektro</option>
            <option value="Rør">Rør</option>
            <option value="Ventilasjon">Ventilasjon</option>
            <option value="Grunnarbeid">Grunnarbeid</option>
            <option value="Annet">Annet</option>
          </select>
        </div>

        <div className="sm:col-span-2">
          <label className="block text-xs font-bold text-stone-500">Tittel</label>
          <input
            type="text"
            required
            className="mt-1 block w-full rounded border border-stone-300 px-2 py-1 text-stone-900 focus:ring-1 focus:ring-emerald-500 focus:outline-none bg-white font-medium"
            value={formData.title}
            onChange={e => setFormData({...formData, title: e.target.value})}
            placeholder="Kort beskrivelse av endringen"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-stone-500">Referanse (valgfritt)</label>
          <input
            type="text"
            className="mt-1 block w-full rounded border border-stone-300 px-2 py-1 text-stone-900 focus:ring-1 focus:ring-emerald-500 focus:outline-none bg-white"
            value={formData.reference}
            onChange={e => setFormData({...formData, reference: e.target.value})}
            placeholder="Tegningsnummer, varsel etc. (valgfritt)"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-stone-500">Konsekvens tid (dager)</label>
          <input
            type="number"
            required
            className="mt-1 block w-full rounded border border-stone-300 px-2 py-1 text-stone-900 focus:ring-1 focus:ring-emerald-500 focus:outline-none bg-white"
            value={formData.time_days}
            onChange={e => setFormData({...formData, time_days: e.target.value})}
            placeholder="0"
          />
        </div>
      </div>

      {/* Dynamic estimation lines editor */}
      <div>
        <div className="flex justify-between items-center mb-1.5">
          <span className="text-xs font-bold text-stone-500">
            {forwardingKeo ? 'Egne poster og påslag (TE)' : 'Kalkyleoppstilling (Poster)'}
          </span>
          <button
            type="button"
            onClick={handleAddLine}
            className="px-2 py-0.5 border border-stone-300 rounded hover:bg-stone-50 text-xs font-semibold text-stone-700 flex items-center gap-1 transition-colors"
          >
            <Plus className="h-3 w-3" /> Legg til post
          </button>
        </div>

        {/* Estimation sheet */}
        <div className="border border-stone-200 rounded overflow-hidden">
          <table className="min-w-full divide-y divide-stone-200 text-xs">
            <thead className="bg-stone-50 font-bold text-stone-500 text-xs">
              <tr>
                <th className="px-2 py-1.5 text-left">Beskrivelse</th>
                <th className="px-1.5 py-1.5 text-center w-12">Enh</th>
                <th className="px-1.5 py-1.5 text-right w-12">Ant</th>
                <th className="px-1.5 py-1.5 text-right w-20">Enhetspris</th>
                <th className="px-2 py-1.5 text-right w-20">Sum</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 bg-white">
              {/* Show subcontractor lines in read-only mode if forwarding */}
              {forwardingKeo && subLines.map((line, idx) => (
                <tr key={line.id || idx} className="bg-stone-50/50 text-stone-400">
                  <td className="px-2 py-1.5 font-medium truncate max-w-[100px]">{line.description}</td>
                  <td className="px-1.5 py-1.5 text-center">{line.unit}</td>
                  <td className="px-1.5 py-1.5 text-right">{line.quantity}</td>
                  <td className="px-1.5 py-1.5 text-right">{new Intl.NumberFormat('no-NO').format(line.unit_price)}</td>
                  <td className="px-2 py-1.5 text-right font-semibold">{new Intl.NumberFormat('no-NO', { style: 'currency', currency: 'NOK', maximumFractionDigits: 0 }).format(line.total)}</td>
                </tr>
              ))}

              {/* Subtotal for sub-contractor */}
              {forwardingKeo && (
                <tr className="bg-stone-50 text-xs font-bold text-stone-500">
                  <td colSpan={4} className="px-2 py-1 text-right">Sum UE:</td>
                  <td className="px-2 py-1 text-right text-stone-750">{new Intl.NumberFormat('no-NO', { style: 'currency', currency: 'NOK', maximumFractionDigits: 0 }).format(subSum)}</td>
                </tr>
              )}

              {/* Markup row if forwarding */}
              {forwardingKeo && (
                <tr className="bg-indigo-50/30 text-indigo-900">
                  <td className="px-2 py-1.5 font-semibold">Påslag TE</td>
                  <td className="px-1.5 py-1.5 text-center font-bold">%</td>
                  <td className="px-1.5 py-1.5 text-right">
                    <input 
                      type="number"
                      value={teMarkup}
                      onChange={(e) => setTeMarkup(Math.max(0, Number(e.target.value)))}
                      className="w-10 rounded border border-stone-300 py-0 text-right text-xs focus:outline-none"
                    />
                  </td>
                  <td className="px-1.5 py-1.5 text-right text-stone-400">{new Intl.NumberFormat('no-NO').format(markupSum)}</td>
                  <td className="px-2 py-1.5 text-right font-bold text-indigo-900">{new Intl.NumberFormat('no-NO', { style: 'currency', currency: 'NOK', maximumFractionDigits: 0 }).format(markupSum)}</td>
                </tr>
              )}

              {/* Dynamic rows for editor */}
              {calcLines.map((line) => (
                <tr key={line.id} className="hover:bg-stone-50/30">
                  <td className="px-2 py-1.5">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleRemoveLine(line.id)}
                        className="text-red-500 hover:text-red-750 p-0.5 rounded hover:bg-stone-100"
                        title="Slett linje"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                      <input
                        type="text"
                        required
                        className="w-full rounded border border-stone-300 px-1 py-0.5 text-xs text-stone-850"
                        value={line.description}
                        onChange={e => handleLineChange(line.id, 'description', e.target.value)}
                        placeholder="F.eks. Tømrerarbeid"
                      />
                    </div>
                  </td>
                  <td className="px-1.5 py-1.5">
                    <select
                      className="w-full rounded border border-stone-300 py-0.5 px-0 text-center text-xs bg-white"
                      value={line.unit}
                      onChange={e => handleLineChange(line.id, 'unit', e.target.value)}
                    >
                      <option value="Timer">Timer</option>
                      <option value="stk">stk</option>
                      <option value="m">m</option>
                      <option value="Sum">Sum</option>
                    </select>
                  </td>
                  <td className="px-1.5 py-1.5">
                    <input
                      type="number"
                      required
                      min="1"
                      className="w-full rounded border border-stone-300 px-1 py-0.5 text-right text-xs"
                      value={line.quantity}
                      onChange={e => handleLineChange(line.id, 'quantity', Number(e.target.value))}
                    />
                  </td>
                  <td className="px-1.5 py-1.5">
                    <input
                      type="number"
                      required
                      className="w-full rounded border border-stone-300 px-1 py-0.5 text-right text-xs"
                      value={line.unit_price}
                      onChange={e => handleLineChange(line.id, 'unit_price', Number(e.target.value))}
                    />
                  </td>
                  <td className="px-2 py-1.5 text-right font-bold text-stone-900">
                    {new Intl.NumberFormat('no-NO', { style: 'currency', currency: 'NOK', maximumFractionDigits: 0 }).format(line.total)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-stone-100 text-stone-950 font-bold text-xs border-t border-stone-200">
              <tr>
                <td colSpan={4} className="px-2 py-2 text-right text-xs">Totalpris:</td>
                <td className="px-2 py-2 text-right">{new Intl.NumberFormat('no-NO', { style: 'currency', currency: 'NOK', maximumFractionDigits: 0 }).format(grandTotal)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Description / justification */}
      <div>
        <label className="block text-xs font-bold text-stone-500">Beskrivelse / Begrunnelse</label>
        <textarea
          required
          rows={3}
          className="mt-1 block w-full rounded border border-stone-300 px-2 py-1 text-stone-900 focus:ring-1 focus:ring-emerald-500 focus:outline-none bg-white font-medium"
          value={formData.description}
          onChange={e => setFormData({...formData, description: e.target.value})}
          placeholder="Gi en begrunnelse for endringsarbeidet..."
        />
      </div>

      {/* Submit footer actions */}
      <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-200">
        <button
          type="button"
          onClick={onCancel}
          className="px-3 py-1.5 bg-white border border-stone-300 hover:bg-stone-50 text-stone-700 font-bold rounded shadow-sm transition-colors"
        >
          Avbryt
        </button>
        <button
          type="submit"
          disabled={loading || (!forwardingKeo && currentUser.role !== 'BH' && calcLines.length === 0 && teMarkup === 0)}
          className="inline-flex items-center gap-1 px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded shadow transition-colors disabled:opacity-50"
        >
          {getButtonText()}
        </button>
      </div>
    </form>
  );
}
