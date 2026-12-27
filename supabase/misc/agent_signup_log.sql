-- nyansatek-misc: one row per attempt on the careers signup form (register-agent).
-- Applied 27 Dec 2026. Written only by the Netlify function with the service key; nobody else can read or write it.
create table if not exists public.agent_signup_log (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  ip text,
  geo_country text,
  user_agent text,
  referer text,
  email text,
  full_name text,
  sponsor_code text,
  outcome text not null,      -- ok | rejected | robot | limited | error
  detail text,
  agent_code text
);
create index if not exists agent_signup_log_ip_time on public.agent_signup_log (ip, created_at desc);
alter table public.agent_signup_log enable row level security;  -- no policies: service key only
revoke all on public.agent_signup_log from anon, authenticated;
