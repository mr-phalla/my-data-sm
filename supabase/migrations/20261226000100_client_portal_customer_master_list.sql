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
    FROM public.customer_name
    WHERE btrim(coalesce(customer_name::text, '')) <> ''
) AS customers;
$$;

REVOKE ALL ON FUNCTION public.client_portal_customer_names() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.client_portal_customer_names() TO service_role;
