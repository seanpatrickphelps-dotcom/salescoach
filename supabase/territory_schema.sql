-- Territory planner schema only. Do not insert market data in this file.
--
-- The salescoach GitHub repo is public. Scores, statuses, college lists, and
-- store lists live in a private Supabase project and are read through the
-- service role key (TERRITORY_SUPABASE_URL / TERRITORY_SUPABASE_SERVICE_KEY).
--
-- RLS is enabled and there are no policies. anon and authenticated therefore
-- cannot read or write these tables through the Data API. The table owner and
-- the service_role bypass RLS, so a SQL load as postgres still works.
-- Grants are revoked from the API roles and re-granted only to service_role.
-- The app never writes territory_zctas, territory_colleges, or territory_sw_stores.

create table if not exists territory_zctas (
  zcta text primary key,
  state text not null,
  place_name text,
  market text not null,
  lat double precision not null,
  lon double precision not null,
  score numeric,
  home_value_ratio numeric,
  median_home_value numeric,
  median_income numeric,
  housing_units integer,
  size_basis_units numeric,
  median_year_built integer,
  owner_occupied_units integer,
  owner_homes_10mi integer,
  sw_miles numeric,
  sw_stores_10mi integer,
  sw_density_10k numeric,
  hdd numeric,
  college_miles numeric,
  nearest_college text,
  residential boolean,
  new_market boolean,
  top100 boolean,
  top100_production numeric,
  constraint territory_zctas_zcta_format check (zcta ~ '^[0-9]{5}$')
);

alter table territory_zctas add column if not exists median_year_built integer;
comment on column territory_zctas.median_year_built is
  'Census ACS B25035 median year structure built. 1939 means 1939 or earlier. Null when the estimate is missing.';

alter table territory_zctas add column if not exists sw_stores_10mi integer;
alter table territory_zctas add column if not exists sw_density_10k numeric;
alter table territory_zctas add column if not exists hdd numeric;
alter table territory_zctas add column if not exists size_basis_units numeric;
comment on column territory_zctas.size_basis_units is
  'Housing-unit basis used for the homes score. For a nonresidential anchor this can be the surrounding 10-mile ring. Null when the zip''s own housing units were used.';
comment on column territory_zctas.sw_stores_10mi is
  'Sherwin-Williams stores within 10 miles. Null on older rows.';
comment on column territory_zctas.sw_density_10k is
  'Sherwin-Williams stores within 10 miles per 10,000 owner-occupied homes within 10 miles.';
comment on column territory_zctas.hdd is
  'NOAA 1991-2020 annual heating degree days. Null when unavailable.';

create index if not exists territory_zctas_market_idx on territory_zctas (market);
create index if not exists territory_zctas_state_idx on territory_zctas (state);

create table if not exists territory_status (
  zcta text primary key references territory_zctas (zcta) on delete cascade,
  status text not null default 'unfilled',
  intern_name text,
  notes text,
  updated_at timestamptz not null default now(),
  updated_by text,
  constraint territory_status_status_check check (status in ('filled', 'unfilled', 'not_this_year')),
  constraint territory_status_zcta_format check (zcta ~ '^[0-9]{5}$')
);

create table if not exists territory_colleges (
  id text primary key,
  name text not null,
  city text,
  state text,
  lat double precision not null,
  lon double precision not null,
  undergrad_enrollment integer
);

create table if not exists territory_sw_stores (
  id text primary key,
  address text,
  city text,
  state text,
  lat double precision not null,
  lon double precision not null
);

alter table territory_zctas enable row level security;
alter table territory_status enable row level security;
alter table territory_colleges enable row level security;
alter table territory_sw_stores enable row level security;

revoke all on table territory_zctas from public, anon, authenticated;
revoke all on table territory_status from public, anon, authenticated;
revoke all on table territory_colleges from public, anon, authenticated;
revoke all on table territory_sw_stores from public, anon, authenticated;

grant select on table territory_zctas to service_role;
grant select, insert, update, delete on table territory_status to service_role;
grant select on table territory_colleges to service_role;
grant select on table territory_sw_stores to service_role;

comment on table territory_zctas is 'Zip-code territory attributes. Service role read only. No sample rows.';
comment on table territory_status is 'Editable filled / unfilled / not_this_year coverage. A missing row means unfilled.';
comment on table territory_colleges is 'Four-year colleges drawn as map pins. Service role read only.';
comment on table territory_sw_stores is 'Sherwin-Williams stores drawn as map pins. Service role read only.';

notify pgrst, 'reload schema';
