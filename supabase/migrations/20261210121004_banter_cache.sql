create table public.mahjong_banter_cache(cue text primary key, started timestamptz not null default now(), line text, audio text);
alter table public.mahjong_banter_cache enable row level security;
revoke all on public.mahjong_banter_cache from public,anon,authenticated;
grant all on public.mahjong_banter_cache to service_role;
create function public.mahjong_reserve_cue(k text) returns boolean language plpgsql set search_path='' as $$
declare reserved text;
begin
 insert into public.mahjong_banter_cache(cue) values(k) on conflict(cue) do update set started=now()
 where mahjong_banter_cache.audio is null and mahjong_banter_cache.started<now()-interval '2 minutes' returning cue into reserved;
 return reserved is not null;
end $$;
revoke execute on function public.mahjong_reserve_cue(text) from public,anon,authenticated;
grant execute on function public.mahjong_reserve_cue(text) to service_role;
