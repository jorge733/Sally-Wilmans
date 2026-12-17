-- Esquema de la base de datos del Club de la Montaña en Supabase.
-- Se corre una vez en Supabase > SQL Editor (se puede volver a correr sin problema).
--
-- Cada colección de la antigua Firestore es una tabla con la misma forma:
--   id      identificador del documento (el mismo que tenía en Firestore)
--   data    el documento completo, en JSON
--   version sube en cada cambio; sirve para que dos cambios simultáneos no se pisen
-- Solo el servidor del sitio entra a estas tablas, con la clave secreta (rol service_role).

do $$
declare
  t text;
begin
  foreach t in array array['salidas', 'inscripciones', 'blog', 'ajustes', 'galeria', 'encuesta_jovenes'] loop
    execute format(
      'create table if not exists public.%I (
         id text primary key,
         data jsonb not null default ''{}''::jsonb,
         version bigint not null default 1,
         actualizado_en timestamptz not null default now()
       )', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

create index if not exists inscripciones_salida on public.inscripciones ((data ->> 'salidaId'));
create index if not exists salidas_estado on public.salidas ((data ->> 'estado'));
create index if not exists blog_estado on public.blog ((data ->> 'estado'));

-- Guarda varios cambios juntos, todo o nada (equivale a una transacción de Firestore).
-- cambios: [{ "tabla": "salidas", "id": "...", "data": {...} | null (borrar), "version": n | null }]
-- "version" es la que se leyó antes de cambiar (0 = no existía); null = no revisar.
-- Si algún documento cambió entre medio, no guarda nada y responde el error 'conflicto'.
create or replace function public.guardar_documentos(cambios jsonb)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  c jsonb;
  tabla text;
  actual bigint;
  esperada bigint;
begin
  for c in select * from jsonb_array_elements(cambios) loop
    tabla := c ->> 'tabla';
    if tabla not in ('salidas', 'inscripciones', 'blog', 'ajustes', 'galeria', 'encuesta_jovenes') then
      raise exception 'Tabla desconocida: %', tabla;
    end if;

    execute format('select version from public.%I where id = $1 for update', tabla)
      into actual using c ->> 'id';
    actual := coalesce(actual, 0);

    if c ? 'version' and c -> 'version' <> 'null'::jsonb then
      esperada := (c ->> 'version')::bigint;
      if actual <> esperada then
        raise exception 'conflicto' using errcode = 'P0409';
      end if;
    end if;

    if c -> 'data' is null or c -> 'data' = 'null'::jsonb then
      execute format('delete from public.%I where id = $1', tabla) using c ->> 'id';
    elsif actual = 0 then
      execute format('insert into public.%I (id, data) values ($1, $2)
                      on conflict (id) do update set data = excluded.data,
                        version = public.%I.version + 1, actualizado_en = now()', tabla, tabla)
        using c ->> 'id', c -> 'data';
    else
      execute format('update public.%I set data = $2, version = version + 1, actualizado_en = now() where id = $1', tabla)
        using c ->> 'id', c -> 'data';
    end if;
  end loop;
end;
$$;

revoke all on function public.guardar_documentos(jsonb) from public, anon, authenticated;
grant execute on function public.guardar_documentos(jsonb) to service_role;

-- Fotos subidas desde el panel: carpeta pública de solo lectura (se sube solo desde el servidor).
insert into storage.buckets (id, name, public)
values ('fotos', 'fotos', true)
on conflict (id) do update set public = true;
