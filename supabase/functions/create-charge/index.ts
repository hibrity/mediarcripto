import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-api-key',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

type PixPaymentInput = {
  amount_brl: number;
  payer_name?: string;
  payer_cpf?: string;
  destination_wallet: string;
  token: string;
};

type PixPaymentResult = {
  pix_emv: string;
  external_id: string;
  estimated_token: number;
};

interface OnRampProvider {
  createPixPayment(input: PixPaymentInput): Promise<PixPaymentResult>;
}

class HttpOnRampProvider implements OnRampProvider {
  constructor(private readonly baseUrl: string, private readonly apiKey: string) {}

  async createPixPayment(input: PixPaymentInput): Promise<PixPaymentResult> {
    const response = await fetch(`${this.baseUrl.replace(/\/$/, '')}/pix`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify(input),
    });
    if (!response.ok) {
      throw new Error(`On-Ramp failed: ${response.status} ${await response.text()}`);
    }
    return await response.json() as PixPaymentResult;
  }
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'content-type': 'application/json' },
  });
}

function requiredEnv(name: string) {
  const value = Deno.env.get(name);
  if (!value) {
    throw new Error(`Missing environment variable: ${name}`);
  }
  return value;
}

async function sha256Hex(value: string) {
  const data = new TextEncoder().encode(value);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hash))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    if (request.method !== 'POST') {
      return jsonResponse({ error: 'Method not allowed' }, 405);
    }

    const body = await request.json() as {
      amount_brl?: number;
      payer_name?: string;
      payer_cpf?: string;
      destination_wallet?: string;
      token?: string;
    };
    const amountBrl = Number(body.amount_brl);
    if (!Number.isFinite(amountBrl) || amountBrl <= 0) {
      return jsonResponse({ error: 'Invalid amount_brl' }, 400);
    }

    const supabase = createClient(
      requiredEnv('SUPABASE_URL'),
      requiredEnv('SUPABASE_SERVICE_ROLE_KEY'),
      { auth: { persistSession: false } },
    );

    const apiKey = request.headers.get('x-api-key');
    let merchantId: string | null = null;
    if (apiKey) {
      const keyHash = await sha256Hex(apiKey);
      const { data: key, error } = await supabase
        .from('api_keys')
        .select('merchant_id')
        .eq('key_hash', keyHash)
        .maybeSingle();
      if (error) {
        throw error;
      }
      merchantId = key?.merchant_id ?? null;
    } else {
      const authorization = request.headers.get('Authorization') ?? '';
      const userClient = createClient(requiredEnv('SUPABASE_URL'), requiredEnv('SUPABASE_ANON_KEY'), {
        global: { headers: { Authorization: authorization } },
      });
      const { data: userData, error } = await userClient.auth.getUser();
      if (error) {
        throw error;
      }
      merchantId = userData.user?.id ?? null;
    }
    if (!merchantId) {
      return jsonResponse({ error: 'Unauthorized' }, 401);
    }

    const { data: merchant, error: merchantError } = await supabase
      .from('merchants')
      .select('wallet_address')
      .eq('id', merchantId)
      .single();
    if (merchantError || !merchant) {
      return jsonResponse({ error: 'Merchant not found' }, 404);
    }

    const provider: OnRampProvider = new HttpOnRampProvider(
      requiredEnv('ONRAMP_BASE_URL'),
      requiredEnv('ONRAMP_API_KEY'),
    );
    const payment = await provider.createPixPayment({
      amount_brl: amountBrl,
      payer_name: body.payer_name,
      payer_cpf: body.payer_cpf,
      destination_wallet: body.destination_wallet ?? merchant.wallet_address,
      token: body.token ?? 'BRLA',
    });

    const { data: charge, error: chargeError } = await supabase
      .from('charges')
      .insert({
        merchant_id: merchantId,
        amount_brl: amountBrl,
        amount_token: payment.estimated_token,
        payer_name: body.payer_name ?? null,
        payer_cpf: body.payer_cpf ?? null,
        pix_emv: payment.pix_emv,
        external_id: payment.external_id,
        status: 'pending',
      })
      .select('id')
      .single();
    if (chargeError) {
      throw chargeError;
    }

    return jsonResponse({ charge_id: charge.id, pix_emv: payment.pix_emv, status: 'pending' }, 201);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return jsonResponse({ error: message }, 500);
  }
});
