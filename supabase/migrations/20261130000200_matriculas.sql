-- Matrículas e convites.

-- Código de convite: 8 caracteres do alfabeto do contrato, a partir de bytes de gen_random_uuid().
-- Rejeita bytes >= 248 (múltiplo de 31) para não enviesar a distribuição.
create function gerar_codigo() returns text
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_alfabeto constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_codigo text;
  v_bytes bytea;
  v_i int;
  v_b int;
begin
  loop
    v_codigo := '';
    while length(v_codigo) < 8 loop
      v_bytes := uuid_send(gen_random_uuid());
      -- bytes 6 e 8 carregam bits fixos de versão/variante do UUID: ficam de fora
      foreach v_i in array array[0, 1, 2, 3, 4, 5, 7, 9, 10, 11, 12, 13, 14, 15] loop
        v_b := get_byte(v_bytes, v_i);
        if v_b < 248 and length(v_codigo) < 8 then
          v_codigo := v_codigo || substr(v_alfabeto, (v_b % 31) + 1, 1);
        end if;
      end loop;
    end loop;
    exit when not exists (select 1 from matriculas where convite_codigo = v_codigo);
  end loop;
  return v_codigo;
end $$;

create table matriculas (
  id uuid primary key default gen_random_uuid(),
  academia_id uuid not null references academias(id) on delete cascade,
  aluno_id uuid references auth.users(id) on delete set null,
  nome text not null check (length(trim(nome)) > 0),
  telefone text,
  professor_id uuid references auth.users(id) on delete set null,
  ativa boolean not null default true,
  inicio timestamptz not null default now(),
  fim timestamptz,
  convite_codigo text not null unique default gerar_codigo(),
  criada_em timestamptz not null default now()
);

create unique index matriculas_aluno_ativa on matriculas (aluno_id)
  where ativa and aluno_id is not null;
create index matriculas_academia on matriculas (academia_id);
create index matriculas_professor on matriculas (professor_id);

alter table matriculas enable row level security;

create function ve_matricula(p_matricula uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from matriculas m
    where m.id = p_matricula
      and (tem_papel(m.academia_id, '{gestor,recepcao}')
           or (m.professor_id = auth.uid() and tem_papel(m.academia_id, '{professor}'))
           or m.aluno_id = auth.uid())
  )
$$;

create function sou_aluno_de(p_academia uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from matriculas where academia_id = p_academia and aluno_id = auth.uid())
$$;

-- Equipe (qualquer papel) vê o perfil de colegas e de alunos matriculados na academia.
create function perfil_visivel_pela_equipe(p_user uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from membros_equipe eu
    where eu.user_id = auth.uid()
      and (exists (select 1 from membros_equipe c where c.academia_id = eu.academia_id and c.user_id = p_user)
           or exists (select 1 from matriculas m where m.academia_id = eu.academia_id and m.aluno_id = p_user))
  )
$$;

create policy matriculas_select on matriculas for select using (ve_matricula(id));

drop policy academias_select on academias;
create policy academias_select on academias for select
  using (eh_admin() or tem_papel(id, '{gestor,recepcao,professor}') or sou_aluno_de(id));

drop policy perfis_select on perfis;
create policy perfis_select on perfis for select
  using (user_id = auth.uid() or perfil_visivel_pela_equipe(user_id));

-- RPCs
create function criar_matricula(p_academia uuid, p_nome text, p_telefone text, p_professor uuid)
returns table (matricula_id uuid, convite_codigo text)
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id uuid;
  v_codigo text;
begin
  if not tem_papel(p_academia, '{gestor,recepcao}') then
    raise exception 'Apenas gestor ou recepção da academia pode matricular alunos';
  end if;
  if p_nome is null or length(trim(p_nome)) = 0 then
    raise exception 'Informe o nome do aluno';
  end if;
  if p_professor is not null and not exists (
    select 1 from membros_equipe
    where academia_id = p_academia and user_id = p_professor and papel = 'professor'
  ) then
    raise exception 'Professor inválido';
  end if;
  insert into matriculas (academia_id, nome, telefone, professor_id)
  values (p_academia, trim(p_nome), nullif(trim(p_telefone), ''), p_professor)
  returning id, matriculas.convite_codigo into v_id, v_codigo;
  return query select v_id, v_codigo;
end $$;

create function aceitar_convite(p_codigo text) returns table (academia_nome text)
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_mat matriculas%rowtype;
  v_nome text;
begin
  if auth.uid() is null then
    raise exception 'Faça login para aceitar o convite';
  end if;
  select * into v_mat from matriculas
  where convite_codigo = upper(trim(p_codigo)) and ativa and aluno_id is null
  for update;
  if not found then
    raise exception 'Convite inválido ou já usado';
  end if;
  if exists (select 1 from matriculas where aluno_id = auth.uid() and ativa) then
    raise exception 'Você já está matriculado em outra academia';
  end if;
  begin
    update matriculas set aluno_id = auth.uid(), inicio = now() where id = v_mat.id;
  exception when unique_violation then
    raise exception 'Você já está matriculado em outra academia';
  end;
  select a.nome into v_nome from academias a where a.id = v_mat.academia_id;
  return query select v_nome;
end $$;

create function desativar_matricula(p_matricula uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_academia uuid;
begin
  select academia_id into v_academia from matriculas where id = p_matricula;
  if v_academia is null then
    raise exception 'Matrícula não encontrada';
  end if;
  if not tem_papel(v_academia, '{gestor,recepcao}') then
    raise exception 'Apenas gestor ou recepção da academia pode desativar matrículas';
  end if;
  update matriculas set ativa = false, fim = now() where id = p_matricula and ativa;
end $$;

-- security invoker: a RLS de matriculas decide o que cada papel enxerga.
create function listar_alunos(p_academia uuid)
returns table (matricula_id uuid, nome text, telefone text, professor_id uuid, professor_nome text,
               ativa boolean, convite_codigo text, aluno_vinculado boolean, ultima_presenca date)
language sql stable security invoker set search_path = public, pg_temp as $$
  select m.id, m.nome, m.telefone, m.professor_id, p.nome, m.ativa, m.convite_codigo,
         m.aluno_id is not null, null::date
  from matriculas m
  left join perfis p on p.user_id = m.professor_id
  where m.academia_id = p_academia
  order by m.nome, m.criada_em
$$;

create function minha_matricula()
returns table (id uuid, academia_id uuid, academia_nome text, ativa boolean)
language sql stable security invoker set search_path = public, pg_temp as $$
  select m.id, m.academia_id, a.nome, m.ativa
  from matriculas m
  join academias a on a.id = m.academia_id
  where m.aluno_id = auth.uid()
  order by m.ativa desc, m.inicio desc, m.criada_em desc
  limit 1
$$;

revoke execute on function gerar_codigo(), ve_matricula(uuid), sou_aluno_de(uuid),
  perfil_visivel_pela_equipe(uuid), criar_matricula(uuid, text, text, uuid),
  aceitar_convite(text), desativar_matricula(uuid), listar_alunos(uuid), minha_matricula()
  from public, anon;
grant execute on function gerar_codigo(), ve_matricula(uuid), sou_aluno_de(uuid),
  perfil_visivel_pela_equipe(uuid), criar_matricula(uuid, text, text, uuid),
  aceitar_convite(text), desativar_matricula(uuid), listar_alunos(uuid), minha_matricula()
  to authenticated;
