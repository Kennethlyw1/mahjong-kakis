-- Only the server may access concealed hands, seat identities and the wall.
create table public.mahjong_tables (id uuid primary key, revision bigint not null default 0, state jsonb not null);
alter table public.mahjong_tables enable row level security;
revoke all on public.mahjong_tables from public, anon, authenticated;
grant all on public.mahjong_tables to service_role;
create table public.mahjong_updates (id uuid primary key references public.mahjong_tables on delete cascade, revision bigint not null);
alter table public.mahjong_updates enable row level security;
revoke all on public.mahjong_updates from public,anon,authenticated;
grant select on public.mahjong_updates to authenticated;
create function public.mahjong_seated(room uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.mahjong_tables t, jsonb_array_elements(t.state->'seats') s where t.id=room and s->>'actor'=auth.uid()::text);
$$;
revoke execute on function public.mahjong_seated(uuid) from public,anon;
grant execute on function public.mahjong_seated(uuid) to authenticated;
create policy own_table_updates on public.mahjong_updates for select to authenticated using(public.mahjong_seated(id));
create function public.mahjong_changed() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.mahjong_updates values(new.id,new.revision) on conflict(id) do update set revision=excluded.revision;
 return new;
end $$;
revoke execute on function public.mahjong_changed() from public,anon,authenticated;
create trigger publish_mahjong_revision after insert or update on public.mahjong_tables for each row execute function public.mahjong_changed();
alter publication supabase_realtime add table public.mahjong_updates;
