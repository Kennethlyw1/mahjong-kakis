-- Each table retains only its latest spoken commentary clip.
create table public.mahjong_voice(
 room_id uuid primary key references public.mahjong_tables(id) on delete cascade,
 seq bigint not null,
 audio text not null
);
alter table public.mahjong_voice enable row level security;
revoke all on public.mahjong_voice from public,anon,authenticated;
grant all on public.mahjong_voice to service_role;
create function public.mahjong_save_voice(room uuid,turn_seq bigint,clip text) returns void language sql set search_path='' as $$
 insert into public.mahjong_voice values(room,turn_seq,clip)
 on conflict(room_id) do update set seq=excluded.seq,audio=excluded.audio where mahjong_voice.seq<=excluded.seq;
$$;
revoke execute on function public.mahjong_save_voice(uuid,bigint,text) from public,anon,authenticated;
grant execute on function public.mahjong_save_voice(uuid,bigint,text) to service_role;
