import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

interface TelegramChat {
  id?: number;
}

interface TelegramMessage {
  chat?: TelegramChat;
  text?: string;
}

interface TelegramCallbackQuery {
  id?: string;
  data?: string;
  message?: TelegramMessage;
}

interface TelegramUpdate {
  message?: TelegramMessage;
  callback_query?: TelegramCallbackQuery;
}

interface SaleRow {
  id?: number;
  invoice_no?: string;
  date?: string;
  customer_name?: string;
  phone?: string;
  item?: string;
  unit?: string;
  package_type?: string;
  qty?: number;
  price?: number;
  total?: number;
  status?: string;
  paid_amount?: number;
}

interface SessionRow {
  state?: string;
  context?: string;
}

type BotSupabaseClient = SupabaseClient<any>;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-telegram-bot-api-secret-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function escapeHtml(value: unknown) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function parseNumber(value: unknown) {
  const number = Number(String(value ?? 0).replace(/,/g, ""));
  return Number.isFinite(number) ? number : 0;
}

function normalizePhone(value: unknown) {
  let digits = String(value ?? "").replace(/\D/g, "");
  if (digits.startsWith("855") && digits.length > 9) digits = digits.slice(3);
  if (digits.startsWith("0")) digits = digits.slice(1);
  return digits;
}

function formatMoney(value: number) {
  return `${Math.round(value).toLocaleString("en-US")}៛`;
}

function toCambodiaDate(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Phnom_Penh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function currentMonthRange() {
  const today = toCambodiaDate();
  const [year, month] = today.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    start: `${year}-${String(month).padStart(2, "0")}-01`,
    end: `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`,
  };
}

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function parseHistoryInput(text: string) {
  const parts = text.split("|").map((part) => part.trim());
  const query = parts[0] || "";
  const start = parts[1] || "";
  const end = parts[2] || "";
  if (!query) return null;
  if (start && !validDate(start)) return null;
  if (end && !validDate(end)) return null;
  if (start && end && start > end) return null;
  return { query, start, end };
}

function mainMenu() {
  return {
    inline_keyboard: [
      [{ text: "📋 ប្រវត្តិអតិថិជន", callback_data: "customer_history" }],
      [{ text: "📊 របាយការណ៍លក់ថ្ងៃនេះ", callback_data: "daily_sales" }],
      [{ text: "💰 សរុបបំណុល", callback_data: "debt_summary" }],
      [{ text: "🔎 ស្វែងរកអតិថិជន", callback_data: "customer_lookup" }],
      [{ text: "🗓 របាយការណ៍លក់ប្រចាំខែ", callback_data: "monthly_sales" }],
    ],
  };
}

function backMenu() {
  return {
    inline_keyboard: [[{ text: "⬅️ មីនុយមេ", callback_data: "menu" }]],
  };
}

function splitMessage(message: string, maxLength = 3900) {
  const chunks: string[] = [];
  let remaining = message;
  while (remaining.length > maxLength) {
    let cut = remaining.lastIndexOf("\n", maxLength);
    if (cut < 0) cut = maxLength;
    chunks.push(remaining.slice(0, cut));
    remaining = remaining.slice(cut).replace(/^\n/, "");
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

async function sendTelegramMessage(
  botToken: string,
  chatId: number,
  text: string,
  replyMarkup?: Record<string, unknown>,
) {
  const chunks = splitMessage(text);
  for (const chunk of chunks) {
    const response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: chunk,
        parse_mode: "HTML",
        disable_web_page_preview: true,
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      }),
    });
    if (!response.ok) {
      const errorText = await response.text();
      console.error("Telegram sendMessage failed:", errorText);
      throw new Error("Telegram sendMessage failed");
    }
  }
}

async function answerCallback(botToken: string, callbackId: string) {
  await fetch(`https://api.telegram.org/bot${botToken}/answerCallbackQuery`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ callback_query_id: callbackId }),
  });
}

function saleDebt(sale: SaleRow) {
  const total = parseNumber(sale.total);
  const paid = parseNumber(sale.paid_amount);
  return Math.max(0, total - paid);
}

function invoiceKey(sale: SaleRow) {
  return String(sale.invoice_no || `INV-${String(sale.id || 0).padStart(5, "0")}`);
}

function invoiceDate(sale: SaleRow) {
  return String(sale.date || "");
}

function filterCustomerSales(sales: SaleRow[], query: string, start = "", end = "") {
  const normalizedQuery = normalizePhone(query);
  const lowerQuery = query.trim().toLowerCase();
  return sales.filter((sale) => {
    const customerName = String(sale.customer_name || "").trim().toLowerCase();
    const phone = normalizePhone(sale.phone);
    const matches = normalizedQuery
      ? phone === normalizedQuery || phone.includes(normalizedQuery)
      : customerName.includes(lowerQuery);
    if (!matches) return false;
    const date = invoiceDate(sale);
    if (start && date < start) return false;
    if (end && date > end) return false;
    return true;
  });
}

function summarizeSales(sales: SaleRow[]) {
  let total = 0;
  let paid = 0;
  const invoices = new Set<string>();
  sales.forEach((sale) => {
    const rowTotal = parseNumber(sale.total);
    const status = String(sale.status || "").replace(/'/g, "").toLowerCase();
    const rowPaid = status === "paid" ? rowTotal : parseNumber(sale.paid_amount);
    total += rowTotal;
    paid += rowPaid;
    invoices.add(invoiceKey(sale));
  });
  return {
    total,
    paid,
    debt: Math.max(0, total - paid),
    invoiceCount: invoices.size,
  };
}

function formatSaleReport(title: string, sales: SaleRow[]) {
  const summary = summarizeSales(sales);
  return [
    `📊 <b>${escapeHtml(title)}</b>`,
    `វិក្កយបត្រ: <b>${summary.invoiceCount}</b>`,
    `លក់សរុប: <b>${formatMoney(summary.total)}</b>`,
    `បានទទួល: <b>${formatMoney(summary.paid)}</b>`,
    `បំណុល: <b>${formatMoney(summary.debt)}</b>`,
  ].join("\n");
}

function formatCustomerHistory(sales: SaleRow[], query: string) {
  const groups = new Map<string, { date: string; items: SaleRow[]; total: number; paid: number }>();
  sales.forEach((sale) => {
    const key = invoiceKey(sale);
    if (!groups.has(key)) {
      groups.set(key, { date: invoiceDate(sale), items: [], total: 0, paid: 0 });
    }
    const group = groups.get(key)!;
    const rowTotal = parseNumber(sale.total);
    const status = String(sale.status || "").replace(/'/g, "").toLowerCase();
    group.items.push(sale);
    group.total += rowTotal;
    group.paid += status === "paid" ? rowTotal : parseNumber(sale.paid_amount);
  });

  const invoices = Array.from(groups.entries())
    .sort((a, b) => b[1].date.localeCompare(a[1].date))
    .slice(0, 10);
  const lines = [`📋 <b>ប្រវត្តិអតិថិជន៖ ${escapeHtml(query)}</b>`];
  if (invoices.length === 0) {
    lines.push("រកមិនឃើញប្រវត្តិក្នុងចន្លោះនេះទេ។");
    return lines.join("\n");
  }

  invoices.forEach(([key, group]) => {
    const items = group.items.map((sale) => {
      const unit = String(sale.unit || "").trim();
      const packageType = String(sale.package_type || "").trim();
      const unitText = unit ? ` (${escapeHtml(unit)}${packageType ? ` / ${escapeHtml(packageType)}` : ""})` : "";
      return `${escapeHtml(sale.item)}${unitText} × ${parseNumber(sale.qty)}`;
    }).join(", ");
    const debt = Math.max(0, group.total - group.paid);
    lines.push(
      `\n<b>${escapeHtml(key)}</b> · ${escapeHtml(group.date)}\n${items}\nសរុប: ${formatMoney(group.total)} · ${debt > 0 ? `ជំពាក់ ${formatMoney(debt)}` : "ទូទាត់រួច"}`,
    );
  });
  return lines.join("\n");
}

function formatCustomerLookup(sales: SaleRow[], query: string) {
  if (sales.length === 0) {
    return `🔎 <b>រកមិនឃើញអតិថិជន៖ ${escapeHtml(query)}</b>\nសូមពិនិត្យឈ្មោះ ឬលេខទូរស័ព្ទម្តងទៀត។`;
  }
  const summary = summarizeSales(sales);
  const first = sales[0];
  const lastDate = sales
    .map(invoiceDate)
    .filter(Boolean)
    .sort()
    .at(-1) || "-";
  return [
    `🔎 <b>ព័ត៌មានអតិថិជន៖ ${escapeHtml(query)}</b>`,
    `ឈ្មោះ: <b>${escapeHtml(first?.customer_name || query)}</b>`,
    `លេខទូរស័ព្ទ: <b>${escapeHtml(first?.phone || "-")}</b>`,
    `វិក្កយបត្រ: <b>${summary.invoiceCount}</b>`,
    `ទិញសរុប: <b>${formatMoney(summary.total)}</b>`,
    `បំណុល: <b>${formatMoney(summary.debt)}</b>`,
    `ទិញចុងក្រោយ: <b>${escapeHtml(lastDate)}</b>`,
  ].join("\n");
}

function formatDebtSummary(sales: SaleRow[]) {
  const customerTotals = new Map<string, number>();
  sales.forEach((sale) => {
    const debt = saleDebt(sale);
    if (debt <= 0) return;
    const name = String(sale.customer_name || "Walk-in").trim();
    customerTotals.set(name, (customerTotals.get(name) || 0) + debt);
  });
  const entries = Array.from(customerTotals.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15);
  const lines = ["💰 <b>សរុបបំណុលអតិថិជន</b>"];
  if (entries.length === 0) {
    lines.push("គ្មានបំណុលទេ។");
  } else {
    entries.forEach(([name, amount], index) => {
      lines.push(`${index + 1}. ${escapeHtml(name)} — <b>${formatMoney(amount)}</b>`);
    });
  }
  return lines.join("\n");
}

async function loadSales(
  supabase: BotSupabaseClient,
  start?: string,
  end?: string,
) {
  const rows: SaleRow[] = [];
  const pageSize = 1000;
  let from = 0;
  while (true) {
    let query = supabase
      .from("sale-history")
      .select("id,invoice_no,date,customer_name,phone,item,unit,package_type,qty,price,total,status,paid_amount")
      .order("date", { ascending: false })
      .range(from, from + pageSize - 1);
    if (start) query = query.gte("date", start);
    if (end) query = query.lte("date", end);
    const { data, error } = await query;
    if (error) throw error;
    const page = (data || []) as SaleRow[];
    rows.push(...page);
    if (page.length < pageSize) break;
    from += pageSize;
  }
  return rows;
}

async function getSession(
  supabase: BotSupabaseClient,
  chatId: number,
) {
  const { data, error } = await supabase
    .from("telegram_bot_sessions")
    .select("state,context")
    .eq("chat_id", chatId)
    .maybeSingle();
  if (error) throw error;
  return (data || null) as SessionRow | null;
}

async function setSession(
  supabase: BotSupabaseClient,
  chatId: number,
  state: string,
  context = "",
) {
  const { error } = await supabase
    .from("telegram_bot_sessions")
    .upsert({
      chat_id: chatId,
      state,
      context,
      updated_at: new Date().toISOString(),
    }, { onConflict: "chat_id" });
  if (error) throw error;
}

async function clearSession(
  supabase: BotSupabaseClient,
  chatId: number,
) {
  const { error } = await supabase
    .from("telegram_bot_sessions")
    .delete()
    .eq("chat_id", chatId);
  if (error) throw error;
}

async function sendMenu(
  botToken: string,
  chatId: number,
  supabase: BotSupabaseClient,
) {
  await clearSession(supabase, chatId);
  await sendTelegramMessage(
    botToken,
    chatId,
    "🤖 <b>StockFlow Bot</b>\nសូមជ្រើសរើសមុខងារ:",
    mainMenu(),
  );
}

async function handleCallback(
  botToken: string,
  chatId: number,
  data: string,
  callbackId: string,
  supabase: BotSupabaseClient,
) {
  await answerCallback(botToken, callbackId);
  if (data === "menu") {
    await sendMenu(botToken, chatId, supabase);
    return;
  }

  if (data === "customer_history") {
    await setSession(supabase, chatId, "awaiting_customer_history");
    await sendTelegramMessage(
      botToken,
      chatId,
      "📋 សូមផ្ញើឈ្មោះ ឬលេខទូរស័ព្ទ និងកាលបរិច្ឆេទ។\nទម្រង់៖ <b>ឈ្មោះ/លេខទូរស័ព្ទ | YYYY-MM-DD | YYYY-MM-DD</b>\nថ្ងៃចាប់ផ្តើម និងបញ្ចប់អាចទុកចោលបាន។",
      backMenu(),
    );
    return;
  }

  if (data === "customer_lookup") {
    await setSession(supabase, chatId, "awaiting_customer_lookup");
    await sendTelegramMessage(
      botToken,
      chatId,
      "🔎 សូមផ្ញើឈ្មោះ ឬលេខទូរស័ព្ទរបស់អតិថិជន:",
      backMenu(),
    );
    return;
  }

  if (data === "daily_sales") {
    const today = toCambodiaDate();
    const sales = await loadSales(supabase, today, today);
    await sendTelegramMessage(botToken, chatId, formatSaleReport(`របាយការណ៍លក់ថ្ងៃ ${today}`, sales), backMenu());
    return;
  }

  if (data === "monthly_sales") {
    const range = currentMonthRange();
    const sales = await loadSales(supabase, range.start, range.end);
    await sendTelegramMessage(
      botToken,
      chatId,
      formatSaleReport(`របាយការណ៍លក់ប្រចាំខែ ${range.start.slice(0, 7)}`, sales),
      backMenu(),
    );
    return;
  }

  if (data === "debt_summary") {
    const sales = await loadSales(supabase);
    const unpaid = sales.filter((sale) => String(sale.status || "").replace(/'/g, "").toLowerCase() === "unpaid");
    await sendTelegramMessage(botToken, chatId, formatDebtSummary(unpaid), backMenu());
  }
}

async function handleText(
  botToken: string,
  chatId: number,
  text: string,
  supabase: BotSupabaseClient,
) {
  const trimmed = text.trim();
  const session = await getSession(supabase, chatId);

  if (trimmed === "/start" || trimmed === "/menu") {
    await sendMenu(botToken, chatId, supabase);
    return;
  }

  if (trimmed === "/daily") {
    const today = toCambodiaDate();
    const sales = await loadSales(supabase, today, today);
    await sendTelegramMessage(botToken, chatId, formatSaleReport(`របាយការណ៍លក់ថ្ងៃ ${today}`, sales), backMenu());
    return;
  }

  if (trimmed === "/debt") {
    const sales = await loadSales(supabase);
    const unpaid = sales.filter((sale) => String(sale.status || "").replace(/'/g, "").toLowerCase() === "unpaid");
    await sendTelegramMessage(botToken, chatId, formatDebtSummary(unpaid), backMenu());
    return;
  }

  if (trimmed === "/month") {
    const range = currentMonthRange();
    const sales = await loadSales(supabase, range.start, range.end);
    await sendTelegramMessage(botToken, chatId, formatSaleReport(`របាយការណ៍លក់ប្រចាំខែ ${range.start.slice(0, 7)}`, sales), backMenu());
    return;
  }

  if (trimmed.startsWith("/history")) {
    const input = trimmed.replace(/^\/history\s*/, "");
    const parsed = parseHistoryInput(input);
    if (!parsed) {
      await sendTelegramMessage(botToken, chatId, "ទម្រង់៖ /history ឈ្មោះ/លេខទូរស័ព្ទ | YYYY-MM-DD | YYYY-MM-DD", backMenu());
      return;
    }
    const sales = filterCustomerSales(await loadSales(supabase), parsed.query, parsed.start, parsed.end);
    await sendTelegramMessage(botToken, chatId, formatCustomerHistory(sales, parsed.query), backMenu());
    return;
  }

  if (trimmed.startsWith("/customer")) {
    const query = trimmed.replace(/^\/customer\s*/, "").trim();
    if (!query) {
      await sendTelegramMessage(botToken, chatId, "ទម្រង់៖ /customer ឈ្មោះ/លេខទូរស័ព្ទ", backMenu());
      return;
    }
    const sales = filterCustomerSales(await loadSales(supabase), query);
    await sendTelegramMessage(botToken, chatId, formatCustomerLookup(sales, query), backMenu());
    return;
  }

  if (session?.state === "awaiting_customer_history") {
    const parsed = parseHistoryInput(trimmed);
    if (!parsed) {
      await sendTelegramMessage(botToken, chatId, "ទម្រង់មិនត្រឹមត្រូវទេ។ សូមផ្ញើ៖ ឈ្មោះ/លេខទូរស័ព្ទ | YYYY-MM-DD | YYYY-MM-DD", backMenu());
      return;
    }
    const sales = filterCustomerSales(await loadSales(supabase), parsed.query, parsed.start, parsed.end);
    await clearSession(supabase, chatId);
    await sendTelegramMessage(botToken, chatId, formatCustomerHistory(sales, parsed.query), backMenu());
    return;
  }

  if (session?.state === "awaiting_customer_lookup") {
    const sales = filterCustomerSales(await loadSales(supabase), trimmed);
    await clearSession(supabase, chatId);
    await sendTelegramMessage(botToken, chatId, formatCustomerLookup(sales, trimmed), backMenu());
    return;
  }

  await sendMenu(botToken, chatId, supabase);
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return jsonResponse(405, { error: "Method not allowed" });

  const botToken = Deno.env.get("TELEGRAM_BOT_TOKEN");
  const chatIdSecret = Deno.env.get("TELEGRAM_CHAT_ID");
  const webhookSecret = Deno.env.get("TELEGRAM_WEBHOOK_SECRET");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!botToken || !chatIdSecret || !webhookSecret || !supabaseUrl || !serviceRoleKey) {
    return jsonResponse(503, { error: "Telegram bot is not configured" });
  }
  if (request.headers.get("x-telegram-bot-api-secret-token") !== webhookSecret) {
    return jsonResponse(401, { error: "Invalid webhook secret" });
  }

  let update: TelegramUpdate;
  try {
    update = await request.json();
  } catch {
    return jsonResponse(400, { error: "Invalid JSON body" });
  }

  const chatId = update.message?.chat?.id || update.callback_query?.message?.chat?.id;
  if (!chatId || String(chatId) !== chatIdSecret) {
    return jsonResponse(200, { ok: true });
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    if (update.callback_query?.id && update.callback_query.data) {
      await handleCallback(
        botToken,
        chatId,
        update.callback_query.data,
        update.callback_query.id,
        supabase,
      );
    } else if (update.message?.text) {
      await handleText(botToken, chatId, update.message.text, supabase);
    }
  } catch (error) {
    console.error("Telegram bot update failed:", error);
    await sendTelegramMessage(botToken, chatId, "❌ មានបញ្ហាក្នុងការទាញទិន្នន័យ។ សូមព្យាយាមម្ដងទៀត។", backMenu());
  }

  return jsonResponse(200, { ok: true });
});
