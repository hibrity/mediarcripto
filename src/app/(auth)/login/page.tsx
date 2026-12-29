'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { initializeSmartWallet } from '@/lib/smart-wallet';

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    try {
      if (mode === 'signup') {
        const { error: signUpError } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { business_name: businessName } },
        });
        if (signUpError) throw signUpError;
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
        if (signInError) throw signInError;
      }

      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error('Sessão não criada.');
      const walletAddress = await initializeSmartWallet(session);
      const { error: merchantError } = await supabase.from('merchants').upsert({
        id: session.user.id,
        business_name: businessName || session.user.user_metadata.business_name || 'Minha Loja',
        wallet_address: walletAddress,
        preferred_token: 'BRLA',
      });
      if (merchantError) throw merchantError;
      router.push('/pdv');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Falha no login.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <form onSubmit={handleSubmit} className="w-full max-w-md rounded-2xl bg-slate-900 p-6">
        <h1 className="text-2xl font-bold">MediarCripto PontePay</h1>
        <p className="mt-2 text-sm text-slate-400">Pix para stablecoin sem custódia.</p>
        {mode === 'signup' && (
          <label className="mt-4 block text-sm text-slate-300">Nome da loja<input value={businessName} onChange={(event) => setBusinessName(event.target.value)} required className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-white" /></label>
        )}
        <label className="mt-4 block text-sm text-slate-300">E-mail<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-white" /></label>
        <label className="mt-4 block text-sm text-slate-300">Senha<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} required className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-white" /></label>
        {error && <p className="mt-3 text-sm text-red-400">{error}</p>}
        <button type="submit" disabled={loading} className="mt-5 w-full rounded-lg bg-emerald-500 px-4 py-2 font-semibold text-slate-950 disabled:opacity-50">
          {mode === 'signup' ? 'Criar conta' : 'Entrar'}
        </button>
        <button type="button" onClick={() => setMode(mode === 'login' ? 'signup' : 'login')} className="mt-3 w-full text-sm text-emerald-400">
          {mode === 'login' ? 'Criar uma conta' : 'Já tenho uma conta'}
        </button>
      </form>
    </main>
  );
}
