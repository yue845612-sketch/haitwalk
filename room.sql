-- Run once in an empty Makers PostgreSQL database. The whole exchange is one RPC.
-- No user keys in plaintext, no public table access and no direct browser RPC.
create table if not exists public.hw_gate (n int primary key);
insert into public.hw_gate values (1) on conflict do nothing;
create table if not exists public.hw_players (
  actor text primary key, uid uuid unique not null default gen_random_uuid(),
  nick text not null, net text not null, joined timestamptz not null,
  seen timestamptz not null, renamed timestamptz, debt timestamptz
);
create table if not exists public.hw_tabs (
  tab text primary key, actor text not null references public.hw_players(actor) on delete cascade,
  seen timestamptz not null
);
create table if not exists public.hw_posts (
  seq bigint generated always as identity primary key,
  author uuid not null, nick text not null, body text not null, mark text not null,
  nonce text not null, net text not null, sent timestamptz not null,
  unique(author,nonce)
);
alter table public.hw_players enable row level security;
alter table public.hw_tabs enable row level security;
alter table public.hw_posts enable row level security;
alter table public.hw_gate enable row level security;
revoke all on public.hw_players,public.hw_tabs,public.hw_posts,public.hw_gate from public,anon,authenticated;
grant select,insert,update,delete on public.hw_players,public.hw_tabs,public.hw_posts,public.hw_gate to service_role;

create or replace function public.hait_room(arg jsonb) returns jsonb
language plpgsql security invoker set search_path = pg_catalog,public as $$
declare
  op text := arg->>'op';
  who text := arg->>'actor';
  link text := arg->>'tab';
  network text := arg->>'net';
  want text := arg->>'nick';
  requested text := want;
  cursor_seq bigint := (arg->>'after')::bigint;
  me public.hw_players%rowtype;
  ts timestamptz;
  n int;
  ack bigint;
  batch jsonb;
  ticks int;
begin
  -- One campus, one short transaction. This serializes nickname claims, quotas,
  -- cleanup and message ordering even when different functions serve each tab.
  perform g.n from public.hw_gate g where g.n=1 for update;
  ts := clock_timestamp();
  delete from public.hw_tabs where seen <= ts-interval '42 seconds';
  delete from public.hw_players where seen <= ts-interval '10 minutes';
  if op='leave' then
    delete from public.hw_tabs where actor=who and tab=link;
  end if;
  select count(distinct actor) into n from public.hw_tabs;
  if n=0 then delete from public.hw_posts;
  else delete from public.hw_posts where sent <= ts-interval '10 minutes'; end if;
  if op='leave' then return jsonb_build_object('ok',true,'count',n); end if;

  select * into me from public.hw_players where actor=who;
  if op='join' then
    if not exists(select 1 from public.hw_tabs where actor=who) and n >= 120
      then return '{"error":"full"}'; end if;
    if not exists(select 1 from public.hw_tabs where tab=link) and
       ((select count(*) from public.hw_tabs where actor=who)>=6 or
        (select count(*) from public.hw_tabs)>=240) then return '{"error":"full"}'; end if;
    if me.actor is null then
      if (select count(*) from public.hw_players where net=network and joined>ts-interval '30 seconds')>=30
         or (select count(*) from public.hw_players)>=2000 then return '{"error":"slow"}'; end if;
    else
      want := me.nick;
    end if;
    if want is null or exists(select 1 from public.hw_players p join public.hw_tabs t using(actor)
                   where p.actor<>who and lower(p.nick)=lower(want)) then
      want := arg->>'alias';
      ticks := 0;
      while exists(select 1 from public.hw_players p join public.hw_tabs t using(actor)
                   where p.actor<>who and lower(p.nick)=lower(want)) loop
        ticks := ticks+1;
        want := (arg->>'alias')||'-'||ticks;
      end loop;
    end if;
    insert into public.hw_players(actor,nick,net,joined,seen) values(who,want,network,ts,ts)
      on conflict(actor) do update set nick=excluded.nick,seen=excluded.seen returning * into me;
    insert into public.hw_tabs(tab,actor,seen) values(link,who,ts)
      on conflict(tab) do update set seen=excluded.seen;
  else
    if me.actor is null or not exists(select 1 from public.hw_tabs where actor=who and tab=link)
      then return '{"error":"expired"}'; end if;
    -- Count presence per browser, not per poll or tab. Avoid writes on most reads.
    update public.hw_tabs set seen=ts where tab=link and seen<ts-interval '8 seconds';
    update public.hw_players set seen=ts where actor=who and seen<ts-interval '30 seconds';
    if op='rename' and want is distinct from me.nick then
      if me.renamed>ts-interval '5 seconds' then return '{"error":"renameSlow"}'; end if;
      if exists(select 1 from public.hw_players p join public.hw_tabs t using(actor)
                where p.actor<>who and lower(p.nick)=lower(want)) then return '{"error":"taken"}'; end if;
      update public.hw_players set nick=want,renamed=ts where actor=who returning * into me;
    elsif op='say' then
      select seq into ack from public.hw_posts where author=me.uid and nonce=arg->>'nonce';
      if ack is null then
        if me.debt>ts+interval '3450 milliseconds'
           or (select count(*) from public.hw_posts where net=network and sent>ts-interval '5 seconds')>=20
           or (select count(*) from public.hw_posts where sent>ts-interval '1 second')>=15
          then return '{"error":"slow"}'; end if;
        if exists(select 1 from public.hw_posts where author=me.uid and mark=arg->>'mark'
                  and sent>ts-interval '6 seconds') then return '{"error":"duplicate"}'; end if;
        update public.hw_players set debt=greatest(ts,debt)+interval '1150 milliseconds' where actor=who;
        insert into public.hw_posts(author,nick,body,mark,nonce,net,sent)
          values(me.uid,me.nick,arg->>'body',arg->>'mark',arg->>'nonce',network,ts)
          returning seq into ack;
        delete from public.hw_posts where seq<=(select seq from public.hw_posts order by seq desc offset 120 limit 1);
      end if;
    end if;
  end if;
  select count(distinct actor) into n from public.hw_tabs;
  select coalesce(jsonb_agg(jsonb_build_object(
     'seq',seq,'from',author,'name',nick,'body',body,
     'ts',floor(extract(epoch from sent)*1000)::bigint) order by seq),'[]'::jsonb)
    into batch from (
      select * from public.hw_posts where seq>cursor_seq
      order by seq desc limit case when cursor_seq=0 then 20 else 120 end
    ) s;
  return jsonb_build_object('ok',true,'id',me.uid,'name',me.nick,'count',n,
    'fallback',op='join' and requested is not null and requested<>me.nick,
    'ack',ack,'posts',batch);
end;
$$;
revoke all on function public.hait_room(jsonb) from public,anon,authenticated;
grant execute on function public.hait_room(jsonb) to service_role;
