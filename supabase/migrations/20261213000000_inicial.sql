-- Esquema inicial (migración desde Firestore).
--
-- Cada colección de Firestore pasa a ser una tabla con el id del documento y sus datos en
-- jsonb, así el código y los datos existentes se mantienen tal cual. Los campos por los que
-- se filtra tienen índice.
--
-- Todo el acceso pasa por el servidor (Next.js, conexión directa a Postgres), así que el
-- navegador no puede leer ni escribir: RLS activado y sin políticas, igual que las reglas
-- de Firestore que bloqueaban todo.

create table public.salidas (
  id text primary key,
  datos jsonb not null default '{}'::jsonb
);
create index salidas_estado on public.salidas ((datos->>'estado'));

create table public.inscripciones (
  id text primary key,
  datos jsonb not null default '{}'::jsonb
);
create index inscripciones_salida_estado on public.inscripciones ((datos->>'salidaId'), (datos->>'estado'));

-- Documentos sueltos del sitio: "sitio" (ajustes), "contenido" (textos) y "fotos".
create table public.ajustes (
  id text primary key,
  datos jsonb not null default '{}'::jsonb
);

create table public.blog (
  id text primary key,
  datos jsonb not null default '{}'::jsonb
);
create index blog_estado on public.blog ((datos->>'estado'));

create table public.encuesta_jovenes (
  id text primary key,
  datos jsonb not null default '{}'::jsonb
);

do $$
declare t text;
begin
  foreach t in array array['salidas', 'inscripciones', 'ajustes', 'blog', 'encuesta_jovenes'] loop
    execute format('alter table public.%I enable row level security', t);
    -- Los roles de la API pública de Supabase no ven estas tablas.
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke all on public.%I from anon, authenticated', t);
    end if;
  end loop;
end $$;

-- Fotos subidas desde el panel: lectura pública, escritura solo desde el servidor (service role).
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('fotos', 'fotos', true, 4194304, array['image/jpeg', 'image/png', 'image/webp'])
    on conflict (id) do nothing;
  end if;
end $$;
