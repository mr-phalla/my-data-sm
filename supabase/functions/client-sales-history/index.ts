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

  let payload: { action?: unknown; customerName?: unknown; phone?: unknown };
  try {
    payload = await request.json();
  } catch {
    return jsonResponse(400, { error: "Invalid JSON body" });
  }
  const listCustomers = payload.action === "list_customers";
  const customerName = typeof payload.customerName === "string"
    ? payload.customerName.trim()
    : "";
  const phone = typeof payload.phone === "string"
    ? normalizePhone(payload.phone)
    : "";
  if (!listCustomers && !customerName && !/^\d{8,9}$/.test(phone)) {
    return jsonResponse(400, { error: "Enter a customer name or valid phone number" });
  }
  if (customerName.length > 100) {
    return jsonResponse(400, { error: "Customer name is too long" });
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

  if (listCustomers) {
    const customers: string[] = [];
    const pageSize = 1000;
    let from = 0;
    while (true) {
      const { data, error: customersError } = await supabase
        .from("customer_name")
        .select("customer_name")
        .order("customer_name")
        .range(from, from + pageSize - 1);
      if (customersError) {
        console.error("Client portal customer names lookup failed:", customersError.message);
        return jsonResponse(500, { error: "Could not load customer names" });
      }

      (data || []).forEach((customer) => {
        if (typeof customer.customer_name === "string" && customer.customer_name.trim()) {
          customers.push(customer.customer_name.trim());
        }
      });
      if (!data || data.length < pageSize) break;
      from += pageSize;
    }
    return jsonResponse(200, { customers: Array.from(new Set(customers)) });
  }

  const lookupName = customerName.length > 0;
  const { data: sales, error: lookupError } = await supabase.rpc(
    lookupName ? "client_sales_history_by_name" : "client_sales_history_by_phone",
    lookupName ? { p_customer_name: customerName } : { p_phone: phone },
  );
  if (lookupError) {
    console.error("Client portal history lookup failed:", lookupError.message);
    return jsonResponse(500, { error: "Could not load purchase history" });
  }

  return jsonResponse(200, { sales: Array.isArray(sales) ? sales : [] });
});
