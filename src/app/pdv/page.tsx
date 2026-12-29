'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { CheckCircle2, Copy } from 'lucide-react';
import { supabase } from '@/lib/supabase';

type Charge = {
  id: string;
  pix_emv: string;
  status: string;
  amount_brl: number;
};

export default function PdvPage() {
  const [amount, setAmount] = useState('');
  const [payerName, setPayerName] = useState('');
  const [payerCpf, setPayerCpf] = useState('');
  const [charge, setCharge] = useState<Charge | null>(null);
  const [paid, setPaid] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!charge) return;
    const channel = supabase
      .channel(`pdv-charge-${charge.id}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'charges', filter: `id=eq.${charge.id}` }, (payload) => {
        const next = payload.new as { status?: string };
        if (next.status === 'paid') setPaid(true);
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [charge]);

  async function handleCharge(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const { data, error: functionError } = await supabase.functions.invoke('create-charge', {
        body: { amount_brl: Number(amount), payer_name: payerName, payer_cpf: payerCpf },
      });
      if (functionError) throw functionError;
      const result = data as { charge_id: string; pix_emv: string; status: string; amount_brl: number };
      setCharge({ id: result.charge_id, pix_emv: result.pix_emv, status: result.status, amount_brl: Number(amount) });
      setPaid(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Falha ao criar cobrança.');
    } finally {
      setLoading(false);
    }
  }

  async function copyPix() {
    if (!charge) return;
    await navigator.clipboard.writeText(charge.pix_emv);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  return (
    <main className="mx-auto max-w-xl px-4 py-10">
      <h1 className="text-2xl font-bold">PDV PontePay</h1>
      {paid ? (
        <div className="mt-6 rounded-2xl bg-emerald-950 p-6 text-center">
          <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-400" />
          <h2 className="mt-4 text-xl font-bold">Pagamento Aprovado</h2>
          <p className="mt-2 text-emerald-300">Pix confirmado via Realtime.</p>
        </div>
      ) : charge ? (
        <div className="mt-6 rounded-2xl bg-slate-900 p-6">
          <p className="text-sm text-slate-400">Valor</p>
          <p className="text-3xl font-bold text-emerald-400">R$ {charge.amount_brl.toFixed(2)}</p>
          <div className="mt-4 flex justify-center rounded-xl bg-slate-950 p-4">
            <QRCodeSVG value={charge.pix_emv} size={220} bgColor="#020617" fgColor="#f8fafc" />
          </div>
          <button onClick={() => void copyPix()} className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-slate-800 px-4 py-2 text-sm">
            <Copy className="h-4 w-4" /> {copied ? 'Copiado' : 'Copiar Pix Copia e Cola'}
          </button>
          <p className="mt-3 text-center text-sm text-slate-400">Aguardando pagamento...</p>
        </div>
      ) : (
        <form onSubmit={handleCharge} className="mt-6 rounded-2xl bg-slate-900 p-6">
          <label className="block text-sm text-slate-300">Valor em R$<input type="number" min="1" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} required className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-800 px-4 py-4 text-2xl text-white" /></label>
          <label className="mt-4 block text-sm text-slate-300">Nome do pagador<input value={payerName} onChange={(event) => setPayerName(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-white" /></label>
          <label className="mt-4 block text-sm text-slate-300">CPF do pagador<input value={payerCpf} onChange={(event) => setPayerCpf(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-white" /></label>
          {error && <p className="mt-3 text-sm text-red-400">{error}</p>}
          <button type="submit" disabled={loading} className="mt-5 w-full rounded-lg bg-emerald-500 px-4 py-3 text-lg font-bold text-slate-950 disabled:opacity-50">Cobrar</button>
        </form>
      )}
    </main>
  );
}
