import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function normalizePhone(phone: string) {
  let digits = phone.replace(/\D/g, "");
  if (digits.startsWith("855") && digits.length > 9) digits = digits.slice(3);
  if (digits.startsWith("0")) digits = digits.slice(1);
  return digits;
}

async function hashKey(value: string) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return jsonResponse(405, { error: "Method not allowed" });
  }

  let payload: { phone?: unknown };
  try {
    payload = await request.json();
  } catch {
    return jsonResponse(400, { error: "Invalid JSON body" });
  }
  if (typeof payload.phone !== "string") {
    return jsonResponse(400, { error: "A phone number is required" });
  }

  const phone = normalizePhone(payload.phone);
  if (!/^\d{8,9}$/.test(phone)) {
    return jsonResponse(400, { error: "Enter a valid phone number" });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse(503, { error: "Function is not configured" });
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const clientIp = request.headers.get("cf-connecting-ip")
    || request.headers.get("x-real-ip")
    || request.headers.get("x-forwarded-for")?.split(",")[0].trim()
    || "unknown";
  const { data: allowed, error: rateLimitError } = await supabase.rpc(
    "allow_client_portal_lookup",
    { p_key_hash: await hashKey(`${clientIp}:${serviceRoleKey}`) },
  );
  if (rateLimitError) {
    console.error("Client portal rate limit check failed:", rateLimitError.message);
    return jsonResponse(503, { error: "Search is temporarily unavailable" });
  }
  if (!allowed) {
    return jsonResponse(429, { error: "Too many searches. Try again in a minute." });
  }

  const { data: sales, error: lookupError } = await supabase.rpc(
    "client_sales_history_by_phone",
    { p_phone: phone },
  );
  if (lookupError) {
    console.error("Client portal history lookup failed:", lookupError.message);
    return jsonResponse(500, { error: "Could not load purchase history" });
  }

  return jsonResponse(200, { sales: Array.isArray(sales) ? sales : [] });
});
