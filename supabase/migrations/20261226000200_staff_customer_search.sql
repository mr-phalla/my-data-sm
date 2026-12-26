CREATE OR REPLACE FUNCTION public.client_staff_customer_search(p_query text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
WITH raw_query AS (
    SELECT
        lower(btrim(coalesce(p_query, ''))) AS keyword,
        regexp_replace(coalesce(p_query, ''), '[^0-9]', '', 'g') AS phone_digits
),
normalized_query AS (
    SELECT
        keyword,
        CASE
            WHEN phone_digits LIKE '855%' AND length(phone_digits) > 9 THEN substring(phone_digits FROM 4)
            WHEN phone_digits LIKE '0%' THEN substring(phone_digits FROM 2)
            ELSE phone_digits
        END AS phone
    FROM raw_query
),
customer_rows AS (
    SELECT
        c.customer_name,
        c.phone,
        c.address,
        c.crop_type,
        CASE
            WHEN p.digits LIKE '855%' AND length(p.digits) > 9 THEN substring(p.digits FROM 4)
            WHEN p.digits LIKE '0%' THEN substring(p.digits FROM 2)
            ELSE p.digits
        END AS normalized_phone
    FROM public.customer_name AS c
    CROSS JOIN LATERAL (
        SELECT regexp_replace(coalesce(c.phone::text, ''), '[^0-9]', '', 'g') AS digits
    ) AS p
),
matched_customers AS (
    SELECT c.*
    FROM customer_rows AS c
    CROSS JOIN normalized_query AS q
    WHERE length(q.keyword) >= 2
      AND (
          strpos(lower(coalesce(c.customer_name::text, '')), q.keyword) > 0
          OR strpos(lower(coalesce(c.address::text, '')), q.keyword) > 0
          OR strpos(lower(coalesce(c.crop_type::text, '')), q.keyword) > 0
          OR (
              q.phone <> ''
              AND c.normalized_phone <> ''
              AND strpos(c.normalized_phone, q.phone) > 0
          )
      )
    ORDER BY c.customer_name
    LIMIT 20
),
customer_results AS (
    SELECT
        c.customer_name,
        c.phone,
        c.address,
        c.crop_type,
        coalesce((
            SELECT jsonb_agg(
                jsonb_build_object(
                    'id', s.id,
                    'invoice_no', s.invoice_no,
                    'date', s.date,
                    'customer_name', s.customer_name,
                    'item', s.item,
                    'unit', s.unit,
                    'package_type', s.package_type,
                    'qty', s.qty,
                    'price', s.price,
                    'total', s.total,
                    'status', s.status,
                    'paid_amount', s.paid_amount
                )
                ORDER BY s.date DESC, s.id DESC
            )
            FROM public."sale-history" AS s
            WHERE lower(btrim(coalesce(s.customer_name::text, '')))
                = lower(btrim(coalesce(c.customer_name::text, '')))
        ), '[]'::jsonb) AS sales
    FROM matched_customers AS c
)
SELECT coalesce(
    jsonb_agg(
        jsonb_build_object(
            'customer_name', customer_name,
            'phone', phone,
            'address', address,
            'crop_type', crop_type,
            'sales', sales
        )
        ORDER BY customer_name
    ),
    '[]'::jsonb
)
FROM customer_results;
$$;

REVOKE ALL ON FUNCTION public.client_staff_customer_search(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.client_staff_customer_search(text) TO service_role;

REVOKE ALL ON FUNCTION public.client_portal_customer_names() FROM service_role;
REVOKE ALL ON FUNCTION public.client_sales_history_by_name(text) FROM service_role;
