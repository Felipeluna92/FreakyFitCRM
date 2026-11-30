-- Fichas de treino montadas pelo professor.

create table fichas (
  id uuid primary key default gen_random_uuid(),
  matricula_id uuid not null references matriculas(id) on delete cascade,
  academia_id uuid not null references academias(id) on delete cascade,
  nome text not null check (length(trim(nome)) > 0),
  foco text default '',
  itens jsonb not null default '[]' check (jsonb_typeof(itens) = 'array'),
  ordem int default 0,
  atualizada_em timestamptz not null default now(),
  atualizada_por uuid default auth.uid()
);
create index fichas_matricula on fichas (matricula_id, ordem);
alter table fichas enable row level security;

-- Leitura: gestor/recepção, professor responsável ainda na equipe, ou o aluno (só matrícula ativa).
create function le_ficha(p_matricula uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from matriculas m
    where m.id = p_matricula
      and (tem_papel(m.academia_id, '{gestor,recepcao}')
           or (m.professor_id = auth.uid() and tem_papel(m.academia_id, '{professor}'))
           or (m.aluno_id = auth.uid() and m.ativa))
  )
$$;

-- Escrita: gestor ou professor responsável ainda na equipe.
create function escreve_ficha(p_matricula uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from matriculas m
    where m.id = p_matricula
      and (tem_papel(m.academia_id, '{gestor}')
           or (m.professor_id = auth.uid() and tem_papel(m.academia_id, '{professor}')))
  )
$$;

create policy fichas_select on fichas for select using (le_ficha(matricula_id));
create policy fichas_insert on fichas for insert with check (escreve_ficha(matricula_id));
create policy fichas_update on fichas for update
  using (escreve_ficha(matricula_id)) with check (escreve_ficha(matricula_id));
create policy fichas_delete on fichas for delete using (escreve_ficha(matricula_id));

create function fichas_carimbar() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  select academia_id into new.academia_id from matriculas where id = new.matricula_id;
  new.atualizada_em := now();
  new.atualizada_por := auth.uid();
  return new;
end $$;

create trigger fichas_carimbar before insert or update on fichas
  for each row execute function fichas_carimbar();

revoke execute on function le_ficha(uuid), escreve_ficha(uuid) from public, anon;
grant execute on function le_ficha(uuid), escreve_ficha(uuid) to authenticated;
revoke execute on function fichas_carimbar() from public, anon, authenticated;
