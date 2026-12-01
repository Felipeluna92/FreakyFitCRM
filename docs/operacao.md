# Operação do FreakyFit

## Projeto Supabase
- Referência do projeto: `kzolwrfbfhxcyowwigtf` (https://kzolwrfbfhxcyowwigtf.supabase.co).
- Região: confirme no painel do Supabase (Project Settings > General); a preferida é `sa-east-1` (São Paulo).

## Onde fica a configuração
- `js/config.js` guarda a URL do projeto e a chave **anon** (pública). Nunca coloque a chave `service_role` no front-end.

## Tornar alguém administrador da plataforma
No SQL editor do Supabase (a pessoa precisa já ter criado a conta):

```sql
insert into plataforma_admins(user_id) select id from auth.users where email = 'pessoa@exemplo.com';
```

## Aplicar novas migrações
Aplique os arquivos de `supabase/migrations/` na ordem do nome, uma vez cada: pelo SQL editor do painel do Supabase
(colar e executar) ou pela CLI (`supabase db push`). Nunca edite uma migração já aplicada; crie uma nova.

## Autenticação (Supabase > Authentication > URL Configuration)
- **Site URL**: o domínio publicado (ex.: `https://freakyfit.vercel.app`).
- **Redirect URLs**: `<domínio>/**` (cobre `/`, `/painel/` e `/admin/`).

## Publicar
- A cada publicação aumente `VERSION` em `sw.js` (ex.: `freakyfit-v7` para `freakyfit-v8`), senão os aparelhos mantêm o app em cache.
- `vercel.json` já define `trailingSlash` e o `Cache-Control: no-cache` do `sw.js`.

## Testes
- `npm run test:db` migrações e regras de acesso (Postgres local).
- `npm run test:js` testes unitários.
- `npm run test:e2e` navegador com a nuvem simulada (nunca toca o Supabase real).
- Caminho completo no Supabase real (fora do `npm test`; precisa de 4 contas já confirmadas, sendo o admin em `plataforma_admins`):

```sh
FF_REAL_ADMIN=admin@... FF_REAL_GESTOR=gestor@... FF_REAL_PROFESSOR=prof@... FF_REAL_ALUNO=aluno@... FF_REAL_SENHA=... \
  node tests/real/fluxo.mjs [https://dominio-publicado]
```
  Sem URL, usa o servidor estático local. Cada execução cria uma academia "Academia Teste <hora>". Saída esperada: `OK caminho completo`.
