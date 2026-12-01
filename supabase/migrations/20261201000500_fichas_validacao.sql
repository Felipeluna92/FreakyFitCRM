-- Validação dos itens da ficha. A ficha é escrita pelo professor e desenhada no app do aluno:
-- cada item precisa ser um objeto com exerciseId texto e números inteiros dentro de limites.
-- Os mesmos limites valem no editor do painel e na conversão do app (FF.Sync.fichasParaRotinas).

create function ficha_itens_validos(p_itens jsonb) returns boolean
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  i jsonb;
  k text;
  n numeric;
begin
  if jsonb_typeof(p_itens) is distinct from 'array' then
    return false;
  end if;
  for i in select value from jsonb_array_elements(p_itens) loop
    if jsonb_typeof(i) is distinct from 'object'
       or jsonb_typeof(i -> 'exerciseId') is distinct from 'string'
       or length(trim(i ->> 'exerciseId')) not between 1 and 100 then
      return false;
    end if;
    foreach k in array array['sets', 'repMin', 'repMax', 'rest'] loop
      if jsonb_typeof(i -> k) is distinct from 'number' then
        return false;
      end if;
      n := (i ->> k)::numeric;
      if n <> trunc(n) then
        return false;
      end if;
    end loop;
    if (i ->> 'sets')::numeric not between 1 and 20
       or (i ->> 'repMin')::numeric not between 1 and 100
       or (i ->> 'repMax')::numeric not between (i ->> 'repMin')::numeric and 100
       or (i ->> 'rest')::numeric not between 0 and 900 then
      return false;
    end if;
  end loop;
  return true;
end $$;

-- Itens que não são lista continuam com o check constraint da tabela (fichas_itens_check).
create function fichas_validar() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if jsonb_typeof(new.itens) = 'array' and not ficha_itens_validos(new.itens) then
    raise exception 'Ficha inválida.';
  end if;
  return new;
end $$;

create trigger fichas_validar before insert or update on fichas
  for each row execute function fichas_validar();

revoke execute on function ficha_itens_validos(jsonb), fichas_validar() from public, anon, authenticated;
