-- Applied to nyansatek-misc on 2 Dec 2026 (sales_agents moved here from the POS project on 13 Nov,
-- but the code counter was left behind, so every careers application failed after that).
create sequence if not exists public.sales_code_seq start with 11;
select setval('public.sales_code_seq', greatest(10, (select coalesce(max(nullif(regexp_replace(code, '\D', '', 'g'), '')::int), 10) from public.sales_agents)), true);
create or replace function public.nextval_sales_code()
returns integer language sql security definer set search_path = '' as $$
  select nextval('public.sales_code_seq')::integer;
$$;
revoke all on function public.nextval_sales_code() from public, anon, authenticated;
grant execute on function public.nextval_sales_code() to service_role;
