-- Only derived geometry inputs. No holder names, RUT, private projects or raw PDFs.
create table public.bom_map_candidates (
  cve text primary key check (cve ~ '^[0-9]{5,10}$'),
  edition text not null check (edition ~ '^[0-9]{5,6}$'),
  published date not null,
  datum text not null check (datum in ('PSAD56','WGS84')),
  zone integer not null check (zone in (18,19)),
  east_m integer not null check (east_m between 90000 and 910000),
  north_m integer not null check (north_m between 3000000 and 8100000),
  width_m integer not null check (width_m between 1 and 50000),
  height_m integer not null check (height_m between 1 and 50000),
  area_ha integer not null check (area_ha between 1 and 5000),
  check (width_m::bigint * height_m = area_ha * 10000)
);
create index bom_map_date on public.bom_map_candidates (published desc, cve);
alter table public.bom_map_candidates enable row level security;
revoke all on public.bom_map_candidates from public, anon, authenticated;
grant select on public.bom_map_candidates to anon, authenticated;
grant select, insert, update, delete on public.bom_map_candidates to service_role;
create policy bom_map_read on public.bom_map_candidates for select to anon, authenticated using (true);

-- CICLON 12, antecedente público de referencia, siempre mostrado como candidato.
-- https://www.diariooficial.interior.gob.cl/publicaciones/2026/09/09/44546/07/2867032.pdf
insert into public.bom_map_candidates
  (cve, edition, published, datum, zone, east_m, north_m, width_m, height_m, area_ha)
values ('2867032','44546','2026-09-09','PSAD56',19,468500,7150500,3000,1000,300);
