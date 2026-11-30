-- Base multi-academia: academias, equipe, admin da plataforma, perfis.

create table academias (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) > 0),
  criada_em timestamptz not null default now()
);

create table plataforma_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create table perfis (
  user_id uuid primary key references auth.users(id) on delete cascade,
  nome text,
  telefone text
);

create table membros_equipe (
  academia_id uuid not null references academias(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  papel text not null check (papel in ('gestor', 'recepcao', 'professor')),
  primary key (academia_id, user_id, papel)
);

alter table academias enable row level security;
alter table plataforma_admins enable row level security;
alter table perfis enable row level security;
alter table membros_equipe enable row level security;

-- Auxiliares (security definer evita recursão de RLS)
create function eh_admin() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from plataforma_admins where user_id = auth.uid())
$$;

create function tem_papel(p_academia uuid, p_papeis text[]) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from membros_equipe
    where academia_id = p_academia and user_id = auth.uid() and papel = any(p_papeis)
  )
$$;

-- Políticas (somente leitura; escrita só pelas RPCs)
create policy academias_select on academias for select
  using (eh_admin() or tem_papel(id, '{gestor,recepcao,professor}'));

create policy membros_equipe_select on membros_equipe for select
  using (eh_admin() or tem_papel(academia_id, '{gestor,recepcao,professor}'));

create policy perfis_select on perfis for select using (user_id = auth.uid());
create policy perfis_update on perfis for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy plataforma_admins_select on plataforma_admins for select
  using (user_id = auth.uid());

-- Perfil automático no cadastro
create function criar_perfil() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into perfis (user_id, nome)
  values (new.id, new.raw_user_meta_data->>'nome')
  on conflict (user_id) do nothing;
  return new;
end $$;

create trigger auth_users_criar_perfil after insert on auth.users
  for each row execute function criar_perfil();

-- Proteção do último gestor
create function proteger_ultimo_gestor() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if old.papel = 'gestor' then
    -- serializa remoções concorrentes; se a academia já foi apagada (cascata), não há o que proteger
    perform 1 from academias where id = old.academia_id for update;
    if not found then
      return old;
    end if;
  end if;
  if old.papel = 'gestor'
     and not exists (
       select 1 from membros_equipe
       where academia_id = old.academia_id and papel = 'gestor' and user_id <> old.user_id
     ) then
    raise exception 'A academia precisa de ao menos um gestor';
  end if;
  return old;
end $$;

create trigger membros_equipe_ultimo_gestor before delete on membros_equipe
  for each row execute function proteger_ultimo_gestor();

-- RPCs
create function criar_academia(p_nome text, p_email_gestor text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid;
  v_id uuid;
begin
  if not eh_admin() then
    raise exception 'Apenas o administrador da plataforma pode criar academias';
  end if;
  if p_nome is null or length(trim(p_nome)) = 0 then
    raise exception 'Informe o nome da academia';
  end if;
  select id into v_user from auth.users where lower(email) = lower(trim(p_email_gestor));
  if v_user is null then
    raise exception 'Nenhuma conta encontrada para este e-mail';
  end if;
  insert into academias (nome) values (trim(p_nome)) returning id into v_id;
  insert into membros_equipe (academia_id, user_id, papel) values (v_id, v_user, 'gestor');
  return v_id;
end $$;

create function adicionar_membro(p_academia uuid, p_email text, p_papel text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid;
begin
  if not (eh_admin() or tem_papel(p_academia, '{gestor}')) then
    raise exception 'Apenas o gestor da academia pode alterar a equipe';
  end if;
  if p_papel is null or p_papel not in ('gestor', 'recepcao', 'professor') then
    raise exception 'Papel inválido';
  end if;
  if not exists (select 1 from academias where id = p_academia) then
    raise exception 'Academia não encontrada';
  end if;
  select id into v_user from auth.users where lower(email) = lower(trim(p_email));
  if v_user is null then
    raise exception 'Nenhuma conta encontrada para este e-mail';
  end if;
  insert into membros_equipe (academia_id, user_id, papel)
  values (p_academia, v_user, p_papel)
  on conflict do nothing;
end $$;

create function remover_membro(p_academia uuid, p_user uuid, p_papel text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not (eh_admin() or tem_papel(p_academia, '{gestor}')) then
    raise exception 'Apenas o gestor da academia pode alterar a equipe';
  end if;
  if p_papel is null or p_papel not in ('gestor', 'recepcao', 'professor') then
    raise exception 'Papel inválido';
  end if;
  delete from membros_equipe
  where academia_id = p_academia and user_id = p_user and papel = p_papel;
end $$;

create function listar_equipe(p_academia uuid)
returns table (user_id uuid, nome text, email text, papeis text[])
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not (eh_admin() or tem_papel(p_academia, '{gestor,recepcao,professor}')) then
    raise exception 'Você não pertence a esta academia';
  end if;
  return query
    select m.user_id, p.nome, u.email::text, array_agg(m.papel order by m.papel)
    from membros_equipe m
    join auth.users u on u.id = m.user_id
    left join perfis p on p.user_id = m.user_id
    where m.academia_id = p_academia
    group by m.user_id, p.nome, u.email
    order by p.nome, u.email;
end $$;

create function minhas_academias()
returns table (id uuid, nome text, papeis text[])
language sql stable security definer set search_path = public, pg_temp as $$
  select a.id, a.nome, array_agg(m.papel order by m.papel)
  from membros_equipe m
  join academias a on a.id = m.academia_id
  where m.user_id = auth.uid()
  group by a.id, a.nome
  order by a.nome
$$;

-- Permissões de execução (como no Supabase hospedado: anon não executa nada daqui)
revoke execute on function eh_admin(), tem_papel(uuid, text[]),
  criar_academia(text, text), adicionar_membro(uuid, text, text),
  remover_membro(uuid, uuid, text), listar_equipe(uuid), minhas_academias()
  from public, anon;
grant execute on function eh_admin(), tem_papel(uuid, text[]),
  criar_academia(text, text), adicionar_membro(uuid, text, text),
  remover_membro(uuid, uuid, text), listar_equipe(uuid), minhas_academias()
  to authenticated;
revoke execute on function criar_perfil(), proteger_ultimo_gestor()
  from public, anon, authenticated;
