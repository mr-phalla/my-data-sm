CREATE TABLE IF NOT EXISTS public.client_portal_rate_limits (
    key_hash text PRIMARY KEY,
    window_started_at timestamptz NOT NULL,
    request_count integer NOT NULL
);

REVOKE ALL ON TABLE public.client_portal_rate_limits FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.allow_client_portal_lookup(p_key_hash text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    current_count integer;
BEGIN
    IF p_key_hash !~ '^[0-9a-f]{64}$' THEN
        RETURN false;
    END IF;

    INSERT INTO public.client_portal_rate_limits AS current_limit (
        key_hash, window_started_at, request_count
    )
    VALUES (p_key_hash, now(), 1)
    ON CONFLICT (key_hash) DO UPDATE
    SET window_started_at = CASE
            WHEN current_limit.window_started_at <= now() - interval '1 minute' THEN now()
            ELSE current_limit.window_started_at
        END,
        request_count = CASE
            WHEN current_limit.window_started_at <= now() - interval '1 minute' THEN 1
            ELSE current_limit.request_count + 1
        END
    RETURNING request_count INTO current_count;

    RETURN current_count <= 10;
END;
$$;

CREATE OR REPLACE FUNCTION public.client_sales_history_by_phone(p_phone text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
WITH input_phone AS (
    SELECT CASE
        WHEN digits LIKE '855%' AND length(digits) > 9 THEN substring(digits FROM 4)
        WHEN digits LIKE '0%' THEN substring(digits FROM 2)
        ELSE digits
    END AS normalized
    FROM (
        SELECT regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g') AS digits
    ) AS input_digits
),
matched_sales AS (
    SELECT
        s.id,
        s.invoice_no,
        s.date,
        s.customer_name,
        s.item,
        s.unit,
        s.package_type,
        s.qty,
        s.price,
        s.total,
        s.status,
        s.paid_amount
    FROM public."sale-history" AS s
    CROSS JOIN input_phone AS p
    WHERE p.normalized <> ''
      AND CASE
            WHEN regexp_replace(coalesce(s.phone::text, ''), '[^0-9]', '', 'g') LIKE '855%'
             AND length(regexp_replace(coalesce(s.phone::text, ''), '[^0-9]', '', 'g')) > 9
                THEN substring(regexp_replace(coalesce(s.phone::text, ''), '[^0-9]', '', 'g') FROM 4)
            WHEN regexp_replace(coalesce(s.phone::text, ''), '[^0-9]', '', 'g') LIKE '0%'
                THEN substring(regexp_replace(coalesce(s.phone::text, ''), '[^0-9]', '', 'g') FROM 2)
            ELSE regexp_replace(coalesce(s.phone::text, ''), '[^0-9]', '', 'g')
          END = p.normalized
    ORDER BY s.date DESC, s.id DESC
)
SELECT coalesce(
    jsonb_agg(
        jsonb_build_object(
            'id', id,
            'invoice_no', invoice_no,
            'date', date,
            'customer_name', customer_name,
            'item', item,
            'unit', unit,
            'package_type', package_type,
            'qty', qty,
            'price', price,
            'total', total,
            'status', status,
            'paid_amount', paid_amount
        )
        ORDER BY date DESC, id DESC
    ),
    '[]'::jsonb
)
FROM matched_sales;
$$;

REVOKE ALL ON FUNCTION public.allow_client_portal_lookup(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.client_sales_history_by_phone(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.allow_client_portal_lookup(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.client_sales_history_by_phone(text) TO service_role;

ALTER TABLE public."sale-history" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_name ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.receipts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS authenticated_app_access ON public."sale-history";
CREATE POLICY authenticated_app_access ON public."sale-history"
    FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS authenticated_app_access ON public.products;
CREATE POLICY authenticated_app_access ON public.products
    FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS authenticated_app_access ON public.customer_name;
CREATE POLICY authenticated_app_access ON public.customer_name
    FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS authenticated_app_access ON public.expenses;
CREATE POLICY authenticated_app_access ON public.expenses
    FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS authenticated_app_access ON public.receipts;
CREATE POLICY authenticated_app_access ON public.receipts
    FOR ALL TO authenticated USING (true) WITH CHECK (true);

ALTER TABLE public.client_portal_rate_limits ENABLE ROW LEVEL SECURITY;
