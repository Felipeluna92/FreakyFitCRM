-- Treinos e presenças, carimbados pelo servidor com a academia da matrícula vigente.

create table treinos (
  aluno_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id text not null,
  academia_id uuid references academias(id) on delete set null,
  iniciado_em timestamptz not null,
  terminado_em timestamptz,
  dados jsonb not null,
  recebido_em timestamptz not null default now(),
  primary key (aluno_id, id)
);
create index treinos_academia on treinos (academia_id, iniciado_em);
alter table treinos enable row level security;

create table presencas (
  aluno_id uuid not null references auth.users(id) on delete cascade,
  academia_id uuid not null references academias(id) on delete cascade,
  dia date not null,
  origem text not null check (origem in ('treino', 'qr')),
  primeira_em timestamptz not null default now(),
  primary key (aluno_id, academia_id, dia)
);
create index presencas_academia_dia on presencas (academia_id, dia);
alter table presencas enable row level security;

-- Equipe: gestor/recepção da academia, ou professor responsável ainda na equipe.
create function equipe_ve_aluno(p_aluno uuid, p_academia uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select tem_papel(p_academia, '{gestor,recepcao}')
    or (tem_papel(p_academia, '{professor}') and exists (
      select 1 from matriculas m
      where m.aluno_id = p_aluno and m.academia_id = p_academia and m.professor_id = auth.uid()
    ))
$$;

create policy treinos_insert on treinos for insert with check (aluno_id = auth.uid());
create policy treinos_select on treinos for select
  using (aluno_id = auth.uid() or equipe_ve_aluno(aluno_id, academia_id));

-- Presenças são criadas só pelo gatilho de treinos (security definer); ninguém as insere direto.
create policy presencas_select on presencas for select
  using (aluno_id = auth.uid() or equipe_ve_aluno(aluno_id, academia_id));

create function treinos_carimbar() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  new.aluno_id := auth.uid();
  if new.iniciado_em > now() + interval '1 day' then
    raise exception 'Data do treino inválida.';
  end if;
  select m.academia_id into new.academia_id
  from matriculas m
  where m.aluno_id = new.aluno_id
    and m.inicio <= new.iniciado_em
    and (m.fim is null or m.fim >= new.iniciado_em)
  order by m.inicio desc
  limit 1;
  if new.academia_id is null then
    -- Relógio do celular atrasado em relação ao servidor: aceita matrícula iniciada até 24h depois.
    select m.academia_id into new.academia_id
    from matriculas m
    where m.aluno_id = new.aluno_id
      and m.inicio > new.iniciado_em
      and m.inicio <= new.iniciado_em + interval '24 hours'
    order by m.inicio desc
    limit 1;
  end if;
  return new;
end $$;

create trigger treinos_carimbar before insert on treinos
  for each row execute function treinos_carimbar();

create function treinos_presenca() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.academia_id is not null then
    insert into presencas (aluno_id, academia_id, dia, origem, primeira_em)
    values (new.aluno_id, new.academia_id,
            (new.iniciado_em at time zone 'America/Sao_Paulo')::date, 'treino', new.iniciado_em)
    on conflict do nothing;
  end if;
  return null;
end $$;

create trigger treinos_presenca after insert on treinos
  for each row execute function treinos_presenca();

-- Mesma assinatura e security invoker; agora com a última presença.
create or replace function listar_alunos(p_academia uuid)
returns table (matricula_id uuid, nome text, telefone text, professor_id uuid, professor_nome text,
               ativa boolean, convite_codigo text, aluno_vinculado boolean, ultima_presenca date)
language sql stable security invoker set search_path = public, pg_temp as $$
  select m.id, m.nome, m.telefone, m.professor_id, p.nome, m.ativa, m.convite_codigo,
         m.aluno_id is not null,
         (select max(pr.dia) from presencas pr
           where pr.aluno_id = m.aluno_id and pr.academia_id = m.academia_id)
  from matriculas m
  left join perfis p on p.user_id = m.professor_id
  where m.academia_id = p_academia
  order by m.nome, m.criada_em
$$;

revoke execute on function equipe_ve_aluno(uuid, uuid) from public, anon;
grant execute on function equipe_ve_aluno(uuid, uuid) to authenticated;
revoke execute on function treinos_carimbar(), treinos_presenca() from public, anon, authenticated;
