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

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return jsonResponse(405, { error: "Method not allowed" });
  }

  const authorization = request.headers.get("Authorization");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const allowedEmails = (Deno.env.get("TELEGRAM_ALLOWED_EMAILS") || "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);

  if (!authorization || !supabaseUrl || !supabaseAnonKey) {
    return jsonResponse(503, { error: "Function is not configured" });
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user?.email) {
    return jsonResponse(403, { error: "Not authorized" });
  }
  if (allowedEmails.length > 0 && !allowedEmails.includes(user.email.toLowerCase())) {
    return jsonResponse(403, { error: "This account is not allowed to send Telegram messages" });
  }

  let payload: { text?: unknown };
  try {
    payload = await request.json();
  } catch {
    return jsonResponse(400, { error: "Invalid JSON body" });
  }

  if (typeof payload.text !== "string" || payload.text.trim().length === 0 || payload.text.length > 4096) {
    return jsonResponse(400, { error: "Message must be between 1 and 4096 characters" });
  }

  const botToken = Deno.env.get("TELEGRAM_BOT_TOKEN");
  const chatId = Deno.env.get("TELEGRAM_CHAT_ID");
  if (!botToken || !chatId) {
    return jsonResponse(503, { error: "Telegram is not configured" });
  }

  let telegramResponse: Response;
  try {
    telegramResponse = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: payload.text,
        parse_mode: "HTML",
        disable_web_page_preview: true,
      }),
    });
  } catch (error) {
    console.error("Telegram request failed:", error);
    return jsonResponse(502, { error: "Telegram request failed" });
  }

  if (!telegramResponse.ok) {
    const responseText = await telegramResponse.text();
    console.error("Telegram API rejected the message:", responseText);
    return jsonResponse(502, { error: "Telegram rejected the message" });
  }

  return jsonResponse(200, { ok: true });
});
