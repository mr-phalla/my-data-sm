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
  const listStaffCustomerNames = payload.action === "list_staff_customer_names";
  const staffCustomerDetails = payload.action === "staff_customer_details";
  const customerName = typeof payload.customerName === "string"
    ? payload.customerName.trim()
    : "";
  const phone = typeof payload.phone === "string"
    ? normalizePhone(payload.phone)
    : "";
  if (staffCustomerDetails && (customerName.length < 1 || customerName.length > 100)) {
    return jsonResponse(400, { error: "Enter a valid customer name" });
  }
  if (!listStaffCustomerNames && !staffCustomerDetails && !/^\d{8,9}$/.test(phone)) {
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

  if (listStaffCustomerNames) {
    const customers: string[] = [];
    const pageSize = 1000;
    let from = 0;
    while (true) {
      const { data, error: namesError } = await supabase
        .from("customer_name")
        .select("customer_name")
        .order("customer_name")
        .range(from, from + pageSize - 1);
      if (namesError) {
        console.error("Staff customer names lookup failed:", namesError.message);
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

  if (staffCustomerDetails) {
    const { data: customers, error: detailsError } = await supabase.rpc(
      "client_staff_customer_details",
      { p_customer_name: customerName },
    );
    if (detailsError) {
      console.error("Staff customer details lookup failed:", detailsError.message);
      return jsonResponse(500, { error: "Could not load customer details" });
    }
    return jsonResponse(200, { customers: Array.isArray(customers) ? customers : [] });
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
