CREATE OR REPLACE FUNCTION public.client_portal_customer_names()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
SELECT coalesce(
    jsonb_agg(customer_name ORDER BY customer_name),
    '[]'::jsonb
)
FROM (
    SELECT DISTINCT btrim(customer_name::text) AS customer_name
    FROM public."sale-history"
    WHERE btrim(coalesce(customer_name::text, '')) <> ''
) AS customers;
$$;

CREATE OR REPLACE FUNCTION public.client_sales_history_by_name(p_customer_name text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
WITH matched_sales AS (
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
    WHERE lower(btrim(coalesce(s.customer_name::text, ''))) = lower(btrim(coalesce(p_customer_name, '')))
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

REVOKE ALL ON FUNCTION public.client_portal_customer_names() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.client_sales_history_by_name(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.client_portal_customer_names() TO service_role;
GRANT EXECUTE ON FUNCTION public.client_sales_history_by_name(text) TO service_role;
