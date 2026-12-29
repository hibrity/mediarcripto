'use client';

import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { CheckCircle2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';

type Charge = {
  id: string;
  amount_brl: number;
  amount_token: number;
  pix_emv: string;
  status: string;
  tx_hash: string | null;
  created_at: string;
  merchant_wallet: string;
  preferred_token: string;
};

export default function CheckoutPage() {
  const [chargeId, setChargeId] = useState('');
  useEffect(() => {
    setChargeId(new URLSearchParams(window.location.search).get('id') ?? '');
  }, []);
  const [charge, setCharge] = useState<Charge | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [remaining, setRemaining] = useState(900);

  async function loadCharge() {
    if (!chargeId) {
      setError('Cobrança não informada.');
      return;
    }
    const { data, error: rpcError } = await supabase.rpc('get_charge', { p_charge_id: chargeId });
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    if (!data) {
      setError('Cobrança não encontrada.');
      return;
    }
    setCharge(data as Charge);
    setError(null);
  }

  useEffect(() => {
    if (!chargeId) return;
    void loadCharge();
    const channel = supabase
      .channel(`checkout-charge-${chargeId}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'charges', filter: `id=eq.${chargeId}` }, (payload) => {
        const next = payload.new as Partial<Charge>;
        setCharge((previous) => previous ? { ...previous, ...next } as Charge : previous);
      })
      .subscribe();
    const interval = window.setInterval(() => void loadCharge(), 15000);
    return () => {
      void supabase.removeChannel(channel);
      window.clearInterval(interval);
    };
  }, [chargeId]);

  useEffect(() => {
    const interval = window.setInterval(() => setRemaining((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearInterval(interval);
  }, []);

  if (error) {
    return <div className="flex min-h-screen items-center justify-center px-4 text-red-400">{error}</div>;
  }
  if (!charge) {
    return <div className="flex min-h-screen items-center justify-center">Carregando checkout...</div>;
  }

  const paid = charge.status === 'paid';
  const minutes = Math.floor(remaining / 60).toString().padStart(2, '0');
  const seconds = (remaining % 60).toString().padStart(2, '0');

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-md rounded-2xl bg-slate-900 p-6">
        <h1 className="text-xl font-bold">Checkout PontePay</h1>
        <p className="mt-2 text-sm text-slate-400">Pix → {charge.preferred_token}</p>
        {paid ? (
          <div className="mt-6 rounded-xl bg-emerald-950 p-4 text-center text-emerald-300">
            <CheckCircle2 className="mx-auto h-10 w-10" />
            <p className="mt-2 font-semibold">Pagamento Aprovado</p>
            {charge.tx_hash && <code className="mt-2 block break-all text-xs">{charge.tx_hash}</code>}
          </div>
        ) : (
          <>
            <div className="mt-4 flex justify-center rounded-xl bg-slate-950 p-4">
              <QRCodeSVG value={charge.pix_emv} size={220} bgColor="#020617" fgColor="#f8fafc" />
            </div>
            <p className="mt-4 text-2xl font-bold text-emerald-400">R$ {Number(charge.amount_brl).toFixed(2)}</p>
            <p className="mt-1 text-sm text-slate-400">Recebe aproximadamente {charge.amount_token} {charge.preferred_token}</p>
            <p className="mt-3 text-sm text-slate-400">Expira em {minutes}:{seconds}</p>
          </>
        )}
      </div>
    </main>
  );
}
