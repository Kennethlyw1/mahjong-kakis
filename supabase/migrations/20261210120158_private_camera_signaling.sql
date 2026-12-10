-- Camera pixels travel over WebRTC. Only connection negotiation uses private Realtime broadcasts.
create function public.mahjong_camera_topic(topic text, sending boolean)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(
  select 1 from public.mahjong_tables t
  where split_part(topic,':',1)='mkcam' and split_part(topic,':',2)=t.id::text
   and exists(select 1 from jsonb_array_elements(t.state->'seats') s where s->>'actor'=auth.uid()::text)
   and exists(select 1 from jsonb_array_elements(t.state->'seats') s where s->>'peer'=split_part(topic,':',3)
     and s->>'actor' is not null and (not sending or s->>'actor'=auth.uid()::text))
 );
$$;
revoke execute on function public.mahjong_camera_topic(text,boolean) from public,anon;
grant execute on function public.mahjong_camera_topic(text,boolean) to authenticated;
create policy mahjong_camera_receive on realtime.messages for select to authenticated
 using(extension='broadcast' and public.mahjong_camera_topic((select realtime.topic()),false));
create policy mahjong_camera_send on realtime.messages for insert to authenticated
 with check(extension='broadcast' and public.mahjong_camera_topic((select realtime.topic()),true));
