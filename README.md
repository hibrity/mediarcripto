# MediarCripto PontePay

Gateway **non-custodial Pix → stablecoin** para e-commerce e PDV. O repositório mantém o nome `mediarcripto`, mas agora segue o modelo PontePay: o cliente paga Pix em BRL e a liquida diretamente em BRLA/USDC/USDT na smart wallet do lojista.

## Stack

- Next.js 15 App Router, TypeScript estrito e Tailwind CSS
- Supabase PostgreSQL com RLS, Auth e Realtime
- Edge Functions `create-charge` e `webhook-onramp`
- GitHub Pages para export estático, sem Docker

## Estrutura

- `supabase/migrations/001_init_schema.sql`: `merchants`, `charges`, `api_keys`, RLS e Realtime
- `supabase/functions/create-charge`: autenticação JWT ou `x-api-key` e interface `OnRampProvider`
- `supabase/functions/webhook-onramp`: HMAC-SHA256, idempotência e webhook da loja
- `src/lib/smart-wallet.ts`: inicialização client-side da smart wallet
- `src/app`: login, PDV, checkout público `/checkout?id=...` e dashboard

## Deploy 100% pelo navegador

1. No Supabase, aplique `001_init_schema.sql`.
2. No GitHub, configure as secrets de Actions com os valores de `.env.example`.
3. No Supabase, cadastre as secrets das Edge Functions.
4. Cada push para `main` executa [deploy-pages.yml](.github/workflows/deploy-pages.yml) e [deploy-supabase.yml](.github/workflows/deploy-supabase.yml).

Nenhuma credencial real, private key, seed ou mnemônico deve ser versionada.
