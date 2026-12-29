import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-onramp-signature',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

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

async function hmacSha256(secret: string, body: string) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(body));
  return Array.from(new Uint8Array(signature))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

function safeEqual(left: string, right: string) {
  if (left.length !== right.length) {
    return false;
  }
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    if (request.method !== 'POST') {
      return jsonResponse({ error: 'Method not allowed' }, 405);
    }

    const rawBody = await request.text();
    const body = JSON.parse(rawBody) as {
      external_id?: string;
      status?: string;
      tx_hash?: string;
      amount_token?: number;
    };
    if (!body.external_id) {
      return jsonResponse({ error: 'external_id is required' }, 400);
    }

    const signature = request.headers.get('x-onramp-signature');
    if (!signature) {
      return jsonResponse({ error: 'Missing signature' }, 401);
    }
    const expected = await hmacSha256(requiredEnv('ONRAMP_WEBHOOK_SECRET'), rawBody);
    if (!safeEqual(signature.replace(/^sha256=/, ''), expected)) {
      return jsonResponse({ error: 'Invalid signature' }, 403);
    }

    const supabase = createClient(
      requiredEnv('SUPABASE_URL'),
      requiredEnv('SUPABASE_SERVICE_ROLE_KEY'),
      { auth: { persistSession: false } },
    );
    const { data: charge, error: chargeError } = await supabase
      .from('charges')
      .select('*')
      .eq('external_id', body.external_id)
      .single();
    if (chargeError || !charge) {
      return jsonResponse({ error: 'Charge not found' }, 404);
    }
    if (charge.status === 'paid') {
      return jsonResponse({ duplicate: true, charge_id: charge.id });
    }
    if (body.status && body.status !== 'paid') {
      return jsonResponse({ ignored: true, status: charge.status });
    }

    const { error: updateError } = await supabase
      .from('charges')
      .update({
        status: 'paid',
        amount_token: body.amount_token ?? charge.amount_token,
        tx_hash: body.tx_hash ?? null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', charge.id);
    if (updateError) {
      throw updateError;
    }

    const { data: merchant, error: merchantError } = await supabase
      .from('merchants')
      .select('webhook_url')
      .eq('id', charge.merchant_id)
      .single();
    if (merchantError) {
      throw merchantError;
    }

    if (merchant.webhook_url) {
      try {
        const payload = JSON.stringify({
          event: 'charge.paid',
          charge_id: charge.id,
          status: 'paid',
          tx_hash: body.tx_hash ?? null,
          amount_token: body.amount_token ?? charge.amount_token,
        });
        const storeSignature = await hmacSha256(requiredEnv('ONRAMP_WEBHOOK_SECRET'), payload);
        await fetch(merchant.webhook_url, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-mediarcripto-signature': storeSignature,
            'x-mediarcripto-event': 'charge.paid',
          },
          body: payload,
        });
      } catch {
      }
    }

    return jsonResponse({ status: 'paid', charge_id: charge.id });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return jsonResponse({ error: message }, 500);
  }
});
