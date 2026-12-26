CREATE OR REPLACE FUNCTION public.client_staff_customer_details(p_customer_name text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
SELECT coalesce(
    jsonb_agg(
        jsonb_build_object(
            'customer_name', customer_name,
            'phone', phone,
            'address', address,
            'crop_type', crop_type
        )
        ORDER BY customer_name
    ),
    '[]'::jsonb
)
FROM (
    SELECT customer_name, phone, address, crop_type
    FROM public.customer_name
    WHERE lower(btrim(coalesce(customer_name::text, '')))
        = lower(btrim(coalesce(p_customer_name, '')))
    ORDER BY customer_name
) AS matching_customers;
$$;

REVOKE ALL ON FUNCTION public.client_staff_customer_details(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.client_staff_customer_details(text) TO service_role;
REVOKE ALL ON FUNCTION public.client_staff_customer_search(text) FROM service_role;
