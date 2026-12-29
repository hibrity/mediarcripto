'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';

type Merchant = {
  id: string;
  business_name: string;
  wallet_address: string;
  preferred_token: string;
};

type Charge = {
  id: string;
  amount_brl: number;
  amount_token: number;
  status: string;
  created_at: string;
};

export default function DashboardPage() {
  const [merchant, setMerchant] = useState<Merchant | null>(null);
  const [charges, setCharges] = useState<Charge[]>([]);
  const [apiKey, setApiKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      const [merchantResult, chargesResult] = await Promise.all([
        supabase.from('merchants').select('*').eq('id', session.user.id).single(),
        supabase.from('charges').select('*').order('created_at', { ascending: false }).limit(20),
      ]);
      if (merchantResult.error || chargesResult.error) {
        setError(merchantResult.error?.message ?? chargesResult.error?.message ?? 'Erro ao carregar dashboard.');
        return;
      }
      setMerchant(merchantResult.data as Merchant);
      setCharges(chargesResult.data as Charge[]);
    }
    void load();
  }, []);

  async function generateApiKey() {
    const { data, error: rpcError } = await supabase.rpc('rotate_api_key', { p_label: 'E-commerce' });
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    setApiKey(data as string);
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-10">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Dashboard {merchant?.business_name ?? ''}</h1>
        <Link href="/pdv" className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950">Abrir PDV</Link>
      </div>
      {error && <p className="mt-4 text-sm text-red-400">{error}</p>}
      {merchant && (
        <section className="mt-6 rounded-2xl bg-slate-900 p-6">
          <h2 className="font-semibold">Smart Wallet</h2>
          <code className="mt-2 block break-all text-sm text-emerald-300">{merchant.wallet_address}</code>
          <p className="mt-2 text-sm text-slate-400">Token preferido: {merchant.preferred_token}</p>
        </section>
      )}
      <section className="mt-6 rounded-2xl bg-slate-900 p-6">
        <h2 className="font-semibold">Gerar API Key para e-commerce</h2>
        <button onClick={() => void generateApiKey()} className="mt-3 rounded-lg bg-slate-700 px-4 py-2 text-sm">Gerar API Key</button>
        {apiKey && <p className="mt-3 break-all rounded-lg bg-slate-950 p-3 text-xs text-emerald-300">{apiKey}</p>}
      </section>
      <section className="mt-6 rounded-2xl bg-slate-900 p-6">
        <h2 className="font-semibold">Vendas em tempo real</h2>
        <ul className="mt-4 space-y-3 text-sm">
          {charges.map((charge) => (
            <li key={charge.id} className="flex items-center justify-between border-b border-slate-800 pb-3">
              <span>R$ {Number(charge.amount_brl).toFixed(2)} · {charge.amount_token} {merchant?.preferred_token}</span>
              <span className={charge.status === 'paid' ? 'text-emerald-400' : 'text-slate-400'}>{charge.status}</span>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
