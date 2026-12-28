# MediarCripto

Módulo próprio de pagamentos Cripto do Mediarpay, com landing page, checkout público, carteiras Non-Custodial e integração com BTCPay Server/Bitcart. Roda com **GitHub Pages + Supabase**, sem Docker.

## Integração com Mediarpay

O MediarCripto usa o mesmo projeto Supabase do Mediarpay. Aplique primeiro a migration base do Mediarpay e depois `supabase/migrations/20260101000001_crypto.sql`. As tabelas `tenants`, `tenant_gateways` e `ledger_entries` são reutilizadas para isolar tenants, guardar keys no Vault e registrar as movimentações no ledger.

## Funcionalidades

- `/crypto`: landing page para aceitar USDT TRC-20/Polygon, USDC e Bitcoin.
- `/checkout/crypto/:chargeId`: checkout público com QR Code, endereço copiável, cotação de 15 minutos e atualização via Realtime.
- Painel de gestão: carteiras públicas, links avulsos, API Key, webhook secret e snippet de integração.
- Modo **Direto**: endereços públicos On-Chain.
- Modo **Motor Dedicado**: BTCPay Server ou Bitcart com URL, Store ID, API Key e Lightning.
- `crypto-create-charge` e `crypto-verify-worker`, com webhooks `InvoiceSettled` e `invoice_paid`.

## Deploy 100% pelo navegador

1. No Supabase, aplique a migration base do Mediarpay e depois a migration Cripto.
2. No GitHub, configure as secrets de Actions com os valores de `.env.example`.
3. No Supabase, cadastre as secrets das Edge Functions `crypto-create-charge` e `crypto-verify-worker`.
4. Cada push para `main` executa [deploy-pages.yml](.github/workflows/deploy-pages.yml) e [deploy-supabase.yml](.github/workflows/deploy-supabase.yml).

Nenhuma credencial real deve ser versionada. A configuração do Supabase será feita depois, conforme combinado.
