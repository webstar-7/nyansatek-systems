-- ============================================================
-- 5-level marketer network (nyansatek-misc, where sales_agents lives)
--
-- Sales Reps and Sales Managers become one role, "marketer". Every
-- marketer can sell and recruit. manager_id now means "sponsor": the
-- marketer who recruited them (null = top of a line). Each rep keeps
-- their current manager as their sponsor.
--
-- Commission per sale (see netlify/functions/_lib/billing.js):
--   seller 10%, then sponsors 5, 4, 3, 2 and 1% -- 25% in all,
--   on first sales, renewals and upgrades.
-- sales_attributions.level records where a row came from:
--   0 = the marketer's own sale, 1-5 = a sale by their team at that level.
-- ============================================================

alter table sales_agents drop constraint if exists sales_agents_role_check;

update sales_agents
   set role = 'marketer', commission_rate = 10
 where role in ('sales_rep', 'sales_manager');

alter table sales_agents
  add constraint sales_agents_role_check
  check (role in ('marketer', 'accountant_hr', 'master'));

comment on column sales_agents.manager_id is
  'Sponsor: the marketer who recruited this one (null = top of a line)';

create index if not exists sales_agents_manager_id_idx on sales_agents (manager_id);

alter table sales_attributions
  add column if not exists level smallint not null default 0
  check (level between 0 and 5);
