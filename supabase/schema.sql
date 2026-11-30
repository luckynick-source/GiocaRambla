-- =====================================================================
-- GiocaRambla · database per Supabase
-- Da incollare tutto nell'SQL Editor di Supabase e lanciare con "Run".
-- Si può rilanciare senza perdere dati.
-- Regola speciale: il PRIMO utente che si registra diventa amministratore.
-- =====================================================================

-- ---------- Tabelle ----------

create table if not exists public.profili (
  id         uuid primary key references auth.users(id) on delete cascade,
  nome       text not null check (char_length(nome) between 1 and 40),
  richiesta  text not null default 'ospite' check (richiesta in ('membro','ospite')),
  come       text not null default '',
  creato     timestamptz not null default now(),
  approvato  boolean not null default false,
  tipo       text check (tipo in ('membro','ospite')),
  is_admin   boolean not null default false
);

create table if not exists public.serate (
  id      text primary key check (id ~ '^\d{4}-\d{2}-\d{2}$'),   -- data AAAA-MM-GG
  creata  timestamptz not null default now(),
  esito   jsonb                                                -- turnisti congelati a fine serata
);

create table if not exists public.tavoli (
  id             uuid primary key default gen_random_uuid(),
  serata         text not null references public.serate(id) on delete cascade,
  gioco          text not null check (char_length(gioco) between 1 and 80),
  giocatori_min  int  not null default 1 check (giocatori_min between 1 and 12),
  giocatori_max  int  not null default 4 check (giocatori_max between 1 and 5),
  durata         int  not null default 90 check (durata between 1 and 1440),
  peso           numeric(3,1) not null default 2.5 check (peso between 1 and 5),
  bgg            text not null default '',
  tutorial       text not null default '',
  proposto_id    uuid references public.profili(id) on delete set null,
  proposto_nome  text not null default '',
  creato         timestamptz not null default now()
);
create index if not exists tavoli_serata_idx on public.tavoli(serata);

-- Una riga per persona: tavoli scelti, presenze e orario di conferma per serata
create table if not exists public.iscrizioni (
  user_id      uuid primary key references public.profili(id) on delete cascade,
  tavoli       jsonb not null default '{}'::jsonb,
  presenze     jsonb not null default '{}'::jsonb,
  presenze_ts  jsonb not null default '{}'::jsonb
);

-- Classifica di fine serata di ogni tavolo
create table if not exists public.report (
  tavolo_id  uuid primary key references public.tavoli(id) on delete cascade,
  serata     text not null,
  gioco      text not null default '',
  n          int  not null default 0,
  pos        jsonb not null default '{}'::jsonb,
  da         uuid,
  ts         timestamptz not null default now()
);

-- Impostazioni: 'regole' (scadenze dei turni) e 'albo' (vincitori dei mesi)
create table if not exists public.config (
  id    text primary key,
  data  jsonb not null default '{}'::jsonb
);

-- ---------- Funzioni di supporto ----------

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin from public.profili where id = auth.uid()), false)
$$;

create or replace function public.is_approvato() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select approvato or is_admin from public.profili where id = auth.uid()), false)
$$;

-- Alla registrazione crea il profilo; il primo in assoluto diventa admin
create or replace function public.nuovo_utente() returns trigger
language plpgsql security definer set search_path = public as $$
declare primo boolean;
begin
  perform pg_advisory_xact_lock(424242);
  select not exists (select 1 from public.profili where is_admin) into primo;
  insert into public.profili (id, nome, richiesta, come, approvato, tipo, is_admin)
  values (
    new.id,
    left(coalesce(nullif(trim(new.raw_user_meta_data->>'nome'), ''), split_part(new.email, '@', 1)), 40),
    case when new.raw_user_meta_data->>'richiesta' = 'membro' then 'membro' else 'ospite' end,
    left(coalesce(new.raw_user_meta_data->>'come', ''), 40),
    primo,
    case when primo then 'membro' end,
    primo
  )
  on conflict (id) do nothing;
  return new;
end $$;

create or replace trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.nuovo_utente();

-- Chi non è admin non può approvarsi, cambiare tipo o diventare admin
create or replace function public.proteggi_profilo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.is_admin() then
    return new;   -- operazioni interne (registrazione, SQL Editor) o admin
  end if;
  if tg_op = 'INSERT' then
    new.approvato := false; new.tipo := null; new.is_admin := false;
  else
    new.id := old.id; new.approvato := old.approvato; new.tipo := old.tipo; new.is_admin := old.is_admin;
  end if;
  return new;
end $$;

create or replace trigger profili_proteggi
  before insert or update on public.profili
  for each row execute function public.proteggi_profilo();

-- ---------- Regole di accesso (RLS) ----------
-- Lettura: solo utenti che hanno fatto l'accesso. Il sito non mostra nulla agli anonimi.

alter table public.profili    enable row level security;
alter table public.serate     enable row level security;
alter table public.tavoli     enable row level security;
alter table public.iscrizioni enable row level security;
alter table public.report     enable row level security;
alter table public.config     enable row level security;

-- profili
drop policy if exists "profili lettura"  on public.profili;
drop policy if exists "profili inserisce se stesso" on public.profili;
drop policy if exists "profili modifica" on public.profili;
drop policy if exists "profili elimina admin" on public.profili;
create policy "profili lettura" on public.profili for select to authenticated using (true);
create policy "profili inserisce se stesso" on public.profili for insert to authenticated with check (id = auth.uid());
create policy "profili modifica" on public.profili for update to authenticated
  using (id = auth.uid() or public.is_admin()) with check (id = auth.uid() or public.is_admin());
create policy "profili elimina admin" on public.profili for delete to authenticated using (public.is_admin());

-- serate: le gestisce l'admin
drop policy if exists "serate lettura" on public.serate;
drop policy if exists "serate admin"   on public.serate;
create policy "serate lettura" on public.serate for select to authenticated using (true);
create policy "serate admin"   on public.serate for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- tavoli: li propone un iscritto approvato a proprio nome; li elimina chi li ha proposti o l'admin
drop policy if exists "tavoli lettura"  on public.tavoli;
drop policy if exists "tavoli proposta" on public.tavoli;
drop policy if exists "tavoli modifica admin" on public.tavoli;
drop policy if exists "tavoli elimina"  on public.tavoli;
create policy "tavoli lettura"  on public.tavoli for select to authenticated using (true);
create policy "tavoli proposta" on public.tavoli for insert to authenticated
  with check (public.is_approvato() and proposto_id = auth.uid());
create policy "tavoli modifica admin" on public.tavoli for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy "tavoli elimina"  on public.tavoli for delete to authenticated
  using (public.is_admin() or proposto_id = auth.uid());

-- iscrizioni: ognuno modifica solo la propria riga, se approvato
drop policy if exists "iscrizioni lettura"   on public.iscrizioni;
drop policy if exists "iscrizioni inserisce" on public.iscrizioni;
drop policy if exists "iscrizioni modifica"  on public.iscrizioni;
drop policy if exists "iscrizioni elimina"   on public.iscrizioni;
create policy "iscrizioni lettura"   on public.iscrizioni for select to authenticated using (true);
create policy "iscrizioni inserisce" on public.iscrizioni for insert to authenticated
  with check (user_id = auth.uid() and public.is_approvato());
create policy "iscrizioni modifica"  on public.iscrizioni for update to authenticated
  using (user_id = auth.uid() and public.is_approvato()) with check (user_id = auth.uid());
create policy "iscrizioni elimina"   on public.iscrizioni for delete to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- report (classifiche): li compila qualunque iscritto approvato
drop policy if exists "report lettura"    on public.report;
drop policy if exists "report inserisce"  on public.report;
drop policy if exists "report modifica"   on public.report;
drop policy if exists "report elimina"    on public.report;
create policy "report lettura"   on public.report for select to authenticated using (true);
create policy "report inserisce" on public.report for insert to authenticated with check (public.is_approvato());
create policy "report modifica"  on public.report for update to authenticated
  using (public.is_approvato()) with check (public.is_approvato());
create policy "report elimina"   on public.report for delete to authenticated using (public.is_admin());

-- config: solo l'admin
drop policy if exists "config lettura" on public.config;
drop policy if exists "config admin"   on public.config;
create policy "config lettura" on public.config for select to authenticated using (true);
create policy "config admin"   on public.config for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------- Aggiornamento in tempo reale ----------
do $$
declare t text;
begin
  foreach t in array array['profili','serate','tavoli','iscrizioni','report','config'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;

-- ---------- Permessi delle API ----------
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke all on all tables in schema public from anon;
