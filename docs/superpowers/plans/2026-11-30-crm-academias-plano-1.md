# CRM para Academias: Plano 1 (caminho completo) — plano de implementação

> **Para agentes:** SUB-SKILL OBRIGATÓRIO: use superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans para executar este plano tarefa por tarefa. Os passos usam caixas de seleção (`- [ ]`) para acompanhamento.

**Objetivo:** fazer funcionar, de ponta a ponta, o seguinte caminho:

1. O dono da plataforma cadastra uma academia.
2. A recepção convida um aluno.
3. O professor monta a ficha.
4. O aluno treina no FreakyFit.
5. O treino e a presença aparecem no painel da academia.

**Arquitetura:**

- **Banco:** Supabase (Postgres, Auth e RLS), com migrações SQL em `supabase/migrations/`. Toda regra de acesso fica no banco.
- **App do aluno:** o FreakyFit atual, na raiz, em JS puro sem build. Ele passa a falar com o Supabase por um único módulo, `js/cloud.js` (`FF.Cloud`). A cópia local continua sendo a fonte do treino até o envio ser confirmado.
- **Painel e administração:** `painel/` (academia) e `admin/` (plataforma) são páginas estáticas no mesmo estilo. Reaproveitam `js/core.js`, `js/data.js`, `js/ui.js` e `js/cloud.js`.

**Tecnologias:**

- HTML, CSS e JS puros.
- `@supabase/supabase-js@2.45.4` pelo CDN (UMD).
- Postgres 16 local para testar as migrações, com um stub do `auth` do Supabase.
- `node:test`, `pg` e Playwright (já instalado na máquina) para os testes.

**Spec:** `docs/superpowers/specs/2026-11-30-crm-academias-design.md`

**Fora deste plano (fica para o Plano 2):**

- Lista de sumidos, com dias configuráveis, "já chamei" e mensagem do WhatsApp.
- QR code de presença.
- Pedido de nova ficha.
- Peso e medidas no servidor.
- Aceite LGPD e exclusão de conta.
- Academia de demonstração e remoção do modo demo do app.
- Importação do histórico local.

Neste plano, peso e medidas continuam só no aparelho.

## Restrições globais

- Toda a interface em **português do Brasil**.
- Marca **FreakyFit** em todas as telas. A academia aparece **só pelo nome, em texto**, sem logo nem cor.
- **Sem etapa de build** no site. O npm serve só para testes (`devDependencies`). Os arquivos publicados são estáticos.
- Supabase carregado de `https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js`, nessa versão exata.
- Toda tabela em `public` tem **RLS ligado**. Nenhuma chave `service_role` entra no front-end. Só a URL e a chave anon vão em `js/config.js`.
- O dia da presença é calculado no fuso **`America/Sao_Paulo`**.
- Um treino **nunca** pode ser perdido. Ele fica em `S.d.sessions` até o servidor confirmar o recebimento, e mesmo depois disso continua lá.
- Envio de treino idempotente: o mesmo treino enviado duas vezes não duplica e não dá erro.
- Cada academia vê só treinos e presenças com `academia_id` dela. Esse campo é carimbado **pelo servidor**, pela matrícula vigente na hora em que o treino começou.
- O aluno tem **uma matrícula ativa por vez**.
- Qualquer mudança nos arquivos do app exige aumentar a `VERSION` em `sw.js` e atualizar a lista `SHELL`.
- Papéis da equipe: `gestor`, `recepcao` e `professor`, exatamente com esses textos.
- Mensagens de erro do banco em português. O front mostra `error.message` ao usuário.

## Foco da revisão

Situações que a spec implica e que um usuário real vai encontrar. Cada uma tem teste numa tarefa:

1. **O código do convite precisa sobreviver à confirmação de e-mail.** O aluno abre `?convite=ABC123`, cria a conta, confirma o e-mail e volta pelo link do e-mail, sem o parâmetro. O convite tem de ser aceito mesmo assim. Teste na Tarefa 6.
2. **Treino terminado offline, com o app fechado, é enviado ao reabrir com internet.** Teste na Tarefa 7.
3. **Treino começado antes de a matrícula ser desativada e enviado depois ainda é aceito** e carimbado com a academia antiga. Teste na Tarefa 4.
4. **Tirar o último gestor de uma academia é bloqueado**, senão ninguém administra mais a academia. Teste na Tarefa 1.
5. **Outra pessoa entra no mesmo celular:** os dados locais da pessoa anterior são apagados antes de mostrar o app. Teste na Tarefa 6.

---

## Estrutura de arquivos

```
supabase/migrations/
  20261130000100_base.sql          academias, perfis, equipe, admin da plataforma, RPCs de equipe
  20261130000200_matriculas.sql    matrículas, convites, listar_alunos
  20261130000300_fichas.sql        fichas
  20261130000400_treinos.sql       treinos, presenças, gatilhos
tests/db/
  setup.sh                         sobe o Postgres local, recria o banco ff_test e aplica stub + migrações
  supabase-stub.sql                auth.users, auth.uid(), papéis anon e authenticated, privilégios padrão
  helpers.mjs                      pool, criarUsuario(), como(), comoAdmin()
  base.test.mjs, matriculas.test.mjs, fichas.test.mjs, treinos.test.mjs
tests/js/
  load.mjs                         carrega arquivos IIFE do app num vm com window falso
  sync.test.mjs
tests/e2e/
  server.mjs                       servidor estático da raiz do repositório
  fake-cloud.js                    FF.Cloud em memória (mesma interface), estado em localStorage 'fake-cloud'
  harness.mjs                      abre o Playwright, troca js/cloud.js pelo fake e bloqueia o CDN
  aluno-auth.test.mjs, aluno-treino.test.mjs, painel.test.mjs, admin.test.mjs
js/config.js                       window.FF_CONFIG = { supabaseUrl, supabaseAnonKey }
js/cloud.js                        FF.Cloud: única ponte com o Supabase
js/sync.js                         FF.Sync: funções puras + envio da fila
js/matricula.js                    FF.Matricula: estado da matrícula, fichas e travas de treino
js/auth.js                         REESCRITO: login Supabase com a mesma API pública FF.Auth
painel/index.html, painel/painel.css
painel/js/painel.js                roteador, login, seletor de academia
painel/js/alunos.js                lista, novo aluno, convite, desativar, página do aluno
painel/js/fichas.js                editor de fichas
painel/js/equipe.js                equipe (gestor)
admin/index.html, admin/js/admin.js
package.json, .gitignore, .vercelignore
```

## Contrato `FF.Cloud`

Este contrato é usado pelo app, pelo painel, pelo admin e pelo fake dos testes. Todas as
funções são `async` e lançam `Error` com mensagem em português.

```
Tipos
  Item          = { exerciseId: string, sets: int, repMin: int, repMax: int, rest: int }
  Ficha         = { id: uuid, nome: string, foco: string, itens: Item[], ordem: int }
  Sessao        = objeto de treino do FreakyFit, igual a S.d.sessions[i]:
                  { id, routineId, name, focus, startedAt: ms, endedAt: ms, notes, exercises }
  Matricula     = { id, academiaId, academiaNome, ativa: bool }
  AlunoLinha    = { matriculaId, nome, telefone, professorId, professorNome, ativa,
                    conviteCodigo, alunoVinculado: bool, ultimaPresenca: 'AAAA-MM-DD' | null }
  MembroEquipe  = { userId, nome, email, papeis: string[] }

FF.Cloud.ready: bool                  // false se FF_CONFIG estiver vazio
Conta:
  session(): {userId, email, nome} | null      // lê a sessão persistida (funciona offline)
  signUp(email, senha, nome): {confirmar: bool} // confirmar=true quando o Supabase exige confirmação por e-mail
  signIn(email, senha): void
  signOut(): void
  resetPassword(email): void
Aluno:
  minhaMatricula(): Matricula | null           // a ativa, ou a mais recente inativa, ou null
  aceitarConvite(codigo): { academiaNome }
  minhasFichas(): Ficha[]                       // fichas da matrícula ativa, por ordem
  enviarTreino(sessao: Sessao): void           // idempotente
  meusTreinos(): Sessao[]
Equipe:
  minhasAcademias(): { id, nome, papeis: string[] }[]
  listarAlunos(academiaId): AlunoLinha[]
  criarAluno(academiaId, { nome, telefone, professorId }): { matriculaId, conviteCodigo }
  desativarMatricula(matriculaId): void
  treinosDoAluno(matriculaId): Sessao[]
  presencasDoAluno(matriculaId): string[]      // 'AAAA-MM-DD', da mais recente para a mais antiga
  fichasDoAluno(matriculaId): Ficha[]
  salvarFicha(matriculaId, ficha: Ficha sem id ou com id): Ficha
  excluirFicha(fichaId): void
  listarEquipe(academiaId): MembroEquipe[]
  adicionarMembro(academiaId, email, papel): void
  removerMembro(academiaId, userId, papel): void
Plataforma:
  souAdmin(): bool
  listarAcademias(): { id, nome, criadaEm }[]
  criarAcademia(nome, emailGestor): { id }
```

Link de convite: `<origem>/?convite=<codigo>`. O código tem 8 caracteres do alfabeto
`ABCDEFGHJKMNPQRSTUVWXYZ23456789`.

---

### Tarefa 1: Infra de teste do banco + migração base (academias, equipe, admin)

**Arquivos:**
- Criar: `package.json`, `.gitignore` (com `node_modules/`), `tests/db/setup.sh`, `tests/db/supabase-stub.sql`, `tests/db/helpers.mjs`, `tests/db/base.test.mjs`, `supabase/migrations/20261130000100_base.sql`
- Modificar: `.vercelignore` (acrescentar `tests`, `supabase`, `docs`, `node_modules`, `package.json`, `package-lock.json`)

**Interfaces:**
- Produz (banco):
  - Tabelas `academias(id uuid pk, nome text, criada_em timestamptz)`, `plataforma_admins(user_id uuid pk)`, `perfis(user_id uuid pk, nome text, telefone text)` e `membros_equipe(academia_id, user_id, papel)` com pk nas três colunas.
  - `eh_admin() → bool`.
  - `tem_papel(p_academia uuid, p_papeis text[]) → bool`.
  - RPC `criar_academia(p_nome text, p_email_gestor text) → uuid`.
  - RPC `adicionar_membro(p_academia uuid, p_email text, p_papel text) → void`.
  - RPC `remover_membro(p_academia uuid, p_user uuid, p_papel text) → void`.
  - RPC `listar_equipe(p_academia uuid) → table(user_id uuid, nome text, email text, papeis text[])`.
  - RPC `minhas_academias() → table(id uuid, nome text, papeis text[])`.
  - Gatilho em `auth.users` que cria `perfis` com `nome = raw_user_meta_data->>'nome'`.
- Produz (testes), em `tests/db/helpers.mjs`:
  - `criarUsuario(email) → Promise<uuid>`: insere em `auth.users` como superusuário.
  - `como(userId, fn) → Promise<any>`: roda `fn(client)` numa transação com `set local role authenticated` e `set local request.jwt.claims = '{"sub":"<id>"}'`, e dá COMMIT.
  - `comoAdmin(fn)`: superusuário.
  - `tornarAdmin(userId)`.
  - `pool`.

- [ ] **Passo 1: Criar a infra de teste**

  - `setup.sh`:
    - `service postgresql start`;
    - define a senha `postgres` para o usuário `postgres`;
    - `dropdb --if-exists ff_test && createdb ff_test` via `runuser -u postgres`;
    - aplica `supabase-stub.sql` e depois `supabase/migrations/*.sql` em ordem alfabética, com `psql -v ON_ERROR_STOP=1`.
  - O stub reproduz o Supabase:
    - schema `auth`;
    - `auth.users(id uuid pk, email text unique, raw_user_meta_data jsonb default '{}')`;
    - `auth.uid()`, que lê `(current_setting('request.jwt.claims', true)::json->>'sub')::uuid`;
    - papéis `anon` e `authenticated` (nologin);
    - `grant usage on schema public` e nenhum grant em `auth.users` para `anon` e `authenticated`;
    - `alter default privileges in schema public grant all on tables, functions, sequences to anon, authenticated`.
  - `package.json`:
    - `"type": "module"`;
    - devDependency `pg@8.13.1`;
    - scripts:
      - `"test:db": "bash tests/db/setup.sh && node --test tests/db/"`;
      - `"test:js": "node --test tests/js/"`;
      - `"test:e2e": "node --test tests/e2e/"`;
      - `"test": "npm run test:db && npm run test:js && npm run test:e2e"`.
  - Conexão: `postgres://postgres:postgres@localhost:5432/ff_test`.

- [ ] **Passo 2: Escrever os testes que falham** em `tests/db/base.test.mjs`

```js
test('admin cria academia e o gestor passa a vê-la', async () => {
  const admin = await criarUsuario(mail()); await tornarAdmin(admin);
  const gestor = await criarUsuario(mail('g'));
  const id = await como(admin, c => c.query('select criar_academia($1,$2) id', ['Força Total', emailDe(gestor)])).then(r => r.rows[0].id);
  const rows = await como(gestor, c => c.query('select * from minhas_academias()')).then(r => r.rows);
  assert.deepEqual(rows.map(r => [r.id, r.nome, r.papeis]), [[id, 'Força Total', ['gestor']]]);
});
test('não-admin não cria academia', ...)            // rejects /Apenas o administrador da plataforma/
test('e-mail sem conta dá erro claro', ...)         // rejects /Nenhuma conta encontrada para este e-mail/
test('gestor de A não vê academia B', ...)          // select * from academias retorna só A
test('gestor adiciona professor por e-mail; professor não adiciona ninguém', ...) // segundo rejeita /Apenas o gestor/
test('remover o último gestor é bloqueado', ...)    // rejects /A academia precisa de ao menos um gestor/
test('listar_equipe agrupa papéis e traz e-mail', ...) // [{nome, email, papeis:['gestor','professor']}]
test('perfil criado com o nome do cadastro', ...)   // perfis.nome = raw_user_meta_data.nome
```

- [ ] **Passo 3: Rodar e ver falhar.** Rode `npm install && npm run test:db`. O esperado é FALHA: as funções ainda não existem.

- [ ] **Passo 4: Implementar `supabase/migrations/20261130000100_base.sql`**

  - **Funções auxiliares:** `eh_admin` e `tem_papel` são `security definer stable` com `set search_path = public`.
  - **RPCs:** são `security definer` e validam a permissão no início.
    - Admin: `criar_academia`.
    - Gestor da academia ou admin: `adicionar_membro`, `remover_membro` e `listar_equipe`.
    - Qualquer membro da academia: `listar_equipe` também.
  - **Busca de e-mail:** por `lower(email)` em `auth.users`.
  - **Proteção do último gestor:** gatilho `before delete` em `membros_equipe`.
  - **RLS de `academias` (select):** `eh_admin() or tem_papel(id, '{gestor,recepcao,professor}')`. A Tarefa 2 acrescenta o aluno.
  - **RLS de `membros_equipe` (select):** membros da mesma academia.
  - **RLS de `perfis` (select e update):** só o próprio usuário. A Tarefa 2 estende o select.
  - **Escrita direta:** nenhuma política de insert, update ou delete. A escrita acontece só pelas RPCs.

- [ ] **Passo 5: Rodar `npm run test:db`.** O esperado é PASSAR.

- [ ] **Passo 6: Commit** com a mensagem `feat(db): base multi-academia com equipe e testes de RLS`.

---

### Tarefa 2: Matrículas e convites

**Arquivos:**
- Criar: `supabase/migrations/20261130000200_matriculas.sql`, `tests/db/matriculas.test.mjs`

**Interfaces:**
- Consome: `tem_papel` e `eh_admin` (Tarefa 1).
- Produz:
  - Tabela `matriculas`:
    - `id uuid pk`;
    - `academia_id uuid`;
    - `aluno_id uuid null`;
    - `nome text`;
    - `telefone text`;
    - `professor_id uuid null`;
    - `ativa bool default true`;
    - `inicio timestamptz`;
    - `fim timestamptz null`;
    - `convite_codigo text unique`, gerado no alfabeto do contrato;
    - `criada_em`.
  - Índice único parcial `(aluno_id) where ativa and aluno_id is not null`.
  - Função `ve_matricula(p_matricula uuid) → bool`, usada pelas Tarefas 3 e 4: é verdade para gestor ou recepção da academia, para o professor responsável e para o próprio aluno.
  - RPC `criar_matricula(p_academia uuid, p_nome text, p_telefone text, p_professor uuid) → table(matricula_id uuid, convite_codigo text)`.
  - RPC `aceitar_convite(p_codigo text) → table(academia_nome text)`.
  - RPC `desativar_matricula(p_matricula uuid) → void`.
  - RPC `listar_alunos(p_academia uuid) → table(matricula_id, nome, telefone, professor_id, professor_nome, ativa, convite_codigo, aluno_vinculado bool, ultima_presenca date)`. Ela é `security invoker`. Até a Tarefa 4, `ultima_presenca` é `null`, e a Tarefa 4 a redefine com `max(presencas.dia)`.
  - RPC `minha_matricula() → table(id, academia_id, academia_nome, ativa)`: devolve a ativa ou, se não houver, a mais recente.

- [ ] **Passo 1: Escrever os testes que falham** em `tests/db/matriculas.test.mjs`

```js
test('recepção cria matrícula e recebe código de 8 caracteres', ...)   // /^[A-HJ-KM-NP-Z2-9]{8}$/
test('professor não cria matrícula', ...)                                // rejects /Apenas gestor ou recepção/
test('professor informado precisa ser professor da academia', ...)      // rejects /Professor inválido/
test('aluno aceita convite: matrícula ligada e inicio = agora', ...)     // minha_matricula() -> {academia_nome:'Força Total', ativa:true}
test('convite já usado ou de matrícula inativa é recusado', ...)        // rejects /Convite inválido ou já usado/
test('código aceita minúsculas e espaços em volta', ...)                // aceitar_convite(' abcd2345 ')
test('aluno com matrícula ativa não aceita outro convite', ...)          // rejects /Você já está matriculado em outra academia/
test('professor vê só alunos dele; recepção vê todos', ...)             // contagens em listar_alunos
test('academia B não vê matrículas de A', ...)                          // listar_alunos(A) como gestor de B -> 0 linhas
test('desativar: ativa=false, fim preenchido; aluno ainda vê a matrícula inativa', ...)
test('aluno vê o nome da academia em que está matriculado', ...)        // select nome from academias -> ['Força Total']
```

- [ ] **Passo 2: Rodar `npm run test:db`.** O esperado é FALHA.

- [ ] **Passo 3: Implementar a migração.**
  - O código do convite é gerado por uma função `gerar_codigo()` com `gen_random_bytes`, tentando de novo em caso de colisão.
  - `aceitar_convite` normaliza o código com `upper(trim())` e define `aluno_id = auth.uid()` e `inicio = now()`.
  - Estender o select de `academias` para quem tem matrícula nela (`aluno_id = auth.uid()`).
  - Estender o select de `perfis`: membros da equipe veem o perfil dos colegas e dos alunos da academia.
  - Sem insert ou update direto em `matriculas`: a escrita passa só pelas RPCs. O select é por `ve_matricula(id)`.

- [ ] **Passo 4: Rodar `npm run test:db`.** O esperado é PASSAR, incluindo os testes da Tarefa 1.

- [ ] **Passo 5: Commit** com a mensagem `feat(db): matrículas e convites`.

---

### Tarefa 3: Fichas

**Arquivos:**
- Criar: `supabase/migrations/20261130000300_fichas.sql`, `tests/db/fichas.test.mjs`

**Interfaces:**
- Consome: `ve_matricula` e `tem_papel`.
- Produz a tabela `fichas`:
  - `id uuid pk default gen_random_uuid()`;
  - `matricula_id uuid` (cascade);
  - `academia_id uuid`, preenchido por gatilho a partir da matrícula;
  - `nome text not null`;
  - `foco text default ''`;
  - `itens jsonb default '[]'`, com check `jsonb_typeof(itens) = 'array'`;
  - `ordem int default 0`;
  - `atualizada_em timestamptz`;
  - `atualizada_por uuid default auth.uid()`.

  Acesso pela API REST: `from('fichas')`.

- [ ] **Passo 1: Escrever os testes que falham**

```js
test('professor responsável cria, edita e exclui ficha', ...)
test('gestor também escreve; recepção só lê', ...)              // insert como recepção -> 0 linhas / erro de RLS
test('professor que não é o responsável não escreve', ...)
test('aluno lê as fichas da matrícula ativa e não escreve', ...)
test('aluno com matrícula desativada não lê mais as fichas', ...)
test('academia_id vem da matrícula, mesmo se o cliente mandar outro', ...)
test('itens que não são array são recusados', ...)
```

- [ ] **Passo 2: Rodar.** O esperado é FALHA.

- [ ] **Passo 3: Implementar a migração.**
  - **Select:**
    - equipe: `ve_matricula(matricula_id)`;
    - aluno: só se a matrícula estiver ativa.
  - **Insert, update e delete:** gestor da academia ou `matriculas.professor_id = auth.uid()`.
  - **Gatilho `before insert or update`:**
    - fixa `academia_id` a partir da matrícula;
    - define `atualizada_em = now()`;
    - define `atualizada_por = auth.uid()`.

- [ ] **Passo 4: Rodar.** O esperado é PASSAR.

- [ ] **Passo 5: Commit** com a mensagem `feat(db): fichas montadas pelo professor`.

---

### Tarefa 4: Treinos e presenças

**Arquivos:**
- Criar: `supabase/migrations/20261130000400_treinos.sql`, `tests/db/treinos.test.mjs`

**Interfaces:**
- Produz:
  - Tabela `treinos`:
    - `aluno_id uuid default auth.uid()`;
    - `id text`;
    - `academia_id uuid null`;
    - `iniciado_em timestamptz not null`;
    - `terminado_em timestamptz`;
    - `dados jsonb not null`;
    - `recebido_em timestamptz default now()`;
    - pk `(aluno_id, id)`.
  - Tabela `presencas`:
    - `aluno_id`;
    - `academia_id`;
    - `dia date`;
    - `origem text`, com check `in ('treino','qr')`;
    - `primeira_em timestamptz`;
    - pk `(aluno_id, academia_id, dia)`.
  - `listar_alunos` redefinida com `ultima_presenca = max(presencas.dia)`.
  - O cliente envia com `upsert(linha, { onConflict: 'aluno_id,id', ignoreDuplicates: true })`.

- [ ] **Passo 1: Escrever os testes que falham**

```js
test('treino recebe academia_id da matrícula vigente no início', ...)
test('treino iniciado antes da desativação e enviado depois é aceito com a academia antiga', ...)
test('treino sem matrícula vigente é guardado com academia_id null e não gera presença', ...)
test('o mesmo treino enviado duas vezes não duplica e não dá erro', ...)   // ON CONFLICT DO NOTHING; count = 1
test('aluno_id é sempre o do usuário logado', ...)                          // enviar com aluno_id de outro -> grava com o próprio
test('presença do dia criada pelo treino; segundo treino no mesmo dia não duplica', ...)
test('dia da presença usa America/Sao_Paulo', ...)   // iniciado_em '2026-12-01T01:30:00Z' -> dia '2026-11-30'
test('equipe da academia vê treinos e presenças do período; outra academia não vê', ...)
test('aluno vê todos os próprios treinos, de todas as academias', ...)
test('listar_alunos traz ultima_presenca', ...)
```

- [ ] **Passo 2: Rodar.** O esperado é FALHA.

- [ ] **Passo 3: Implementar a migração.**
  - **Gatilho `before insert`:**
    - força `aluno_id = auth.uid()`;
    - preenche `academia_id` com a matrícula do aluno que tenha `inicio <= iniciado_em` e `(fim is null or fim >= iniciado_em)`, pegando a de `inicio` mais recente.
  - **Gatilho `after insert`:** se houver `academia_id`, insere a presença com `on conflict do nothing`.
  - **RLS de `treinos` e `presencas`:**
    - aluno: insert e select dos próprios;
    - equipe: select onde `tem_papel(academia_id, '{gestor,recepcao}')` ou onde exista matrícula do aluno nessa academia com `professor_id = auth.uid()`.
  - **Update e delete:** não há.

- [ ] **Passo 4: Rodar `npm run test:db`.** O esperado é TODOS PASSAM.

- [ ] **Passo 5: Commit** com a mensagem `feat(db): treinos e presenças com carimbo de academia`.

---

### Tarefa 5: `FF.Cloud`, configuração e sincronização pura

**Arquivos:**
- Criar: `js/config.js`, `js/cloud.js`, `js/sync.js`, `tests/js/load.mjs`, `tests/js/sync.test.mjs`

**Interfaces:**
- Produz:
  - `FF.Cloud`, conforme o contrato acima.
    - Cria o cliente com `supabase.createClient(url, anonKey, { auth: { persistSession: true, storageKey: 'freakyfit.sb' } })`.
    - Os métodos chamam as RPCs e tabelas das Tarefas 1 a 4.
    - `enviarTreino` mapeia a `Sessao` para `{ id, iniciado_em: new Date(startedAt).toISOString(), terminado_em, dados: sessao }`.
    - `signUp` envia `options.data.nome` e `emailRedirectTo: location.origin + location.pathname`.
  - `FF.Sync`, funções puras:
    - `pendentes(sessions: Sessao[], enviados: string[]) → Sessao[]`;
    - `mesclarTreinos(locais: Sessao[], remotos: Sessao[]) → Sessao[]`: une por `id`, a versão local vence, ordena por `startedAt` crescente;
    - `fichasParaRotinas(fichas: Ficha[]) → {id, name, focus, items}[]`: ordena por `ordem`.
  - `FF.Sync`, com efeito:
    - `enviar() → Promise<number>`: envia os pendentes em ordem e acrescenta cada id em `S.d.enviados` logo após o sucesso. Para no primeiro erro. Devolve quantos foram enviados.
  - `tests/js/load.mjs`: `carregar(arquivos: string[], extras?) → window`. Monta um `window` falso com `matchMedia`, `localStorage` em memória e `document` mínimo, e executa os arquivos num `vm`.

- [ ] **Passo 1: Escrever os testes que falham** em `tests/js/sync.test.mjs`

```js
test('pendentes ignora enviados', () => assert.deepEqual(ids(Sync.pendentes([s('a'), s('b')], ['a'])), ['b']));
test('mesclar: remoto novo entra, local vence em conflito, ordem por startedAt', ...)
test('fichasParaRotinas converte nomes e ordena', () => assert.deepEqual(
  Sync.fichasParaRotinas([{ id: 'f2', nome: 'B', foco: 'Costas', itens: [], ordem: 1 }, { id: 'f1', nome: 'A', foco: 'Peito', itens: [], ordem: 0 }]),
  [{ id: 'f1', name: 'A', focus: 'Peito', items: [] }, { id: 'f2', name: 'B', focus: 'Costas', items: [] }]));
test('enviar marca cada treino logo após o sucesso e para no primeiro erro', async () => {
  // Cloud falso: 'a' ok, 'b' lança erro, 'c' não deve ser chamado
  assert.equal(await Sync.enviar(), 1); assert.deepEqual(S.d.enviados, ['a']); assert.deepEqual(chamados, ['a', 'b']);
});
```

- [ ] **Passo 2: Rodar `npm run test:js`.** O esperado é FALHA.

- [ ] **Passo 3: Implementar.**
  - `js/config.js` deixa `supabaseUrl` e `supabaseAnonKey` vazios por enquanto. A Tarefa 11 preenche.
  - `FF.Cloud.ready` é `false` se qualquer um dos dois estiver vazio ou se `window.supabase` não existir.
  - Erros de rede são traduzidos para "Sem conexão com a internet." e os do Supabase Auth para português, com mensagens fixas por `error.code` ou `status`:
    - credenciais inválidas: "E-mail ou senha incorretos.";
    - e-mail não confirmado: "Confirme seu e-mail antes de entrar.";
    - e-mail já cadastrado: "Já existe uma conta com este e-mail.".

- [ ] **Passo 4: Rodar `npm run test:js`.** O esperado é PASSAR.

- [ ] **Passo 5: Commit** com a mensagem `feat(app): ponte FF.Cloud e sincronização de treinos`.

---

### Tarefa 6: Login do aluno com Supabase, convite e troca de usuário

**Arquivos:**
- Reescrever: `js/auth.js`. A API pública `FF.Auth` continua a mesma: `init`, `gate(cb)`, `lock`, `isLocked`, `name`, `remove` e `settingsCard`.
- Modificar:
  - `index.html`: carregar, nesta ordem, `js/config.js`, o script do CDN, `js/core.js`, `data.js`, `store.js`, `js/cloud.js`, `js/sync.js`, depois `ui.js` até `views.js`, e por fim `auth.js` e `app.js`.
  - `js/store.js`, em `blank()`: acrescentar `ownerId: null`, `enviados: []` e `matricula: null`.
  - `js/app.js`: o "apagar conta" de `FF.restart(true)` passa a chamar `FF.Auth.remove()`, que agora faz `signOut`.
- Criar: `tests/e2e/server.mjs`, `tests/e2e/fake-cloud.js`, `tests/e2e/harness.mjs`, `tests/e2e/aluno-auth.test.mjs`

**Interfaces:**
- Consome: `FF.Cloud` (Tarefa 5).
- Produz:
  - `FF.Auth.gate(cb)`, que segue esta ordem:
    1. sem `Cloud.ready`, mostra a tela "Sistema não configurado";
    2. guarda `?convite=` em `localStorage['ff.convite']` e o remove da URL;
    3. sem sessão, mostra login ou cadastro;
    4. com sessão: se `S.d.ownerId` existir e for diferente de `userId`, executa `await S.reset()`;
    5. define `S.d.ownerId = userId`;
    6. se houver convite guardado, chama `aceitarConvite`, mostra o toast "Bem-vindo à <academia>!" e apaga a chave. Em caso de erro, mostra um toast com a mensagem e apaga a chave do mesmo jeito;
    7. chama `cb()`.
  - Harness:
    - `abrir({ estado?, url? }) → { page, fake }`: o `estado` semeia `localStorage['fake-cloud']`;
    - `fake.estado()` lê o estado atual do fake.
  - O fake implementa o contrato inteiro em memória. Ele grava em `localStorage['fake-cloud']` a cada mudança e lê de lá no início.
  - O estado do fake tem:
    - `users[{id, email, senha, nome, confirmado}]`;
    - `sessao`;
    - `academias`, `membros`, `matriculas`, `fichas`, `treinos`, `presencas`;
    - `admins`;
    - `exigirConfirmacao: bool`;
    - `offline: bool`. Com `offline` ligado, todo método que fala com o servidor lança "Sem conexão com a internet.", e `session()` continua funcionando.

- [ ] **Passo 1: Escrever os testes que falham** em `tests/e2e/aluno-auth.test.mjs`

```js
test('cadastro e entrada', ...)   // preenche nome/e-mail/senha -> vê o app (onboarding)
test('login errado mostra "E-mail ou senha incorretos."', ...)
test('convite sobrevive à confirmação de e-mail', async () => {
  // exigirConfirmacao=true; abre /?convite=ABCD2345 -> cadastra -> vê "Confirme seu e-mail"
  // fake confirma e loga; reabre "/" SEM parâmetro -> toast "Bem-vindo à Força Total!" e matrícula ligada no fake
});
test('outro usuário no mesmo aparelho não vê dados do anterior', async () => {
  // estado com sessão de B e localStorage 'freakyfit.v1' com ownerId=A e 3 sessions -> após entrar, S.d.sessions.length === 0
});
test('sair com treino não enviado pede confirmação', ...) // diálogo "1 treino ainda não foi enviado..."
```

- [ ] **Passo 2: Rodar `npm run test:e2e`.** O esperado é FALHA.

- [ ] **Passo 3: Implementar.**
  - **Telas de acesso:** usam o mesmo markup e CSS das telas `gate` de hoje (`css/auth.css`, `brand`, `gate-card`).
    - Login: e-mail, senha, "Esqueci minha senha" e "Criar conta".
    - Cadastro: nome, e-mail, senha com no mínimo 8 caracteres e confirmar senha.
    - Aviso "Confirme seu e-mail", com o endereço informado.
    - "Sistema não configurado".
  - **Saem:** Face ID, bloqueio automático, código de recuperação e senha local.
  - **`settingsCard`:** mostra o card "Conta", com o e-mail e o botão "Sair".
  - **Ao sair:** se `FF.Sync.pendentes(...)` não estiver vazio, pede confirmação com `UI.confirm` e o texto "<n> treino(s) ainda não foi(ram) enviado(s). Se sair agora, eles serão perdidos.". Depois disso, executa `signOut` e `S.reset()`.

- [ ] **Passo 4: Rodar `npm run test:e2e`.** O esperado é PASSAR.

- [ ] **Passo 5: Commit** com a mensagem `feat(app): conta na nuvem com convite e troca segura de usuário`.

---

### Tarefa 7: Aluno treina com a ficha da academia, e o treino sobe

**Arquivos:**
- Criar: `js/matricula.js`, `tests/e2e/aluno-treino.test.mjs`
- Modificar:
  - `index.html`: carregar `js/matricula.js` logo depois de `js/sync.js`.
  - `js/app.js`: em `enter()`, chamar `FF.Matricula.atualizar()` e `FF.Sync.enviar()`. Registrar também nos eventos `online` e `visibilitychange` (quando visível), com no máximo uma vez a cada 60 s.
  - `js/session.js`:
    - em `Session.start`, se `!FF.Matricula.podeTreinar()`, mostrar o toast "Você precisa estar matriculado numa academia para treinar." e retornar;
    - depois do `S.save()` de `finish`, chamar `FF.Sync.enviar()`.
  - `js/views.js`: em `V.train` e no card de início (linha ~73), aplicar as regras da matrícula descritas no Passo 3.
- Modificar: `sw.js`. Aumentar `VERSION` para `freakyfit-v5`, colocar em `SHELL` os arquivos novos (`/js/config.js`, `/js/cloud.js`, `/js/sync.js`, `/js/matricula.js`) e guardar em cache, no `install`, a URL exata do supabase-js do CDN com `mode: 'cors'`. Servir essa URL do cache.

**Interfaces:**
- Consome: `FF.Cloud`, `FF.Sync` e `S.d.matricula`.
- Produz:
  - `FF.Matricula.atualizar() → Promise<void>`. Online, ela:
    - grava `S.d.matricula = await Cloud.minhaMatricula()`;
    - se a matrícula estiver ativa, grava `S.d.routines = Sync.fichasParaRotinas(await Cloud.minhasFichas())`;
    - grava `S.d.sessions = Sync.mesclarTreinos(S.d.sessions, await Cloud.meusTreinos())`, e os ids remotos entram em `S.d.enviados`;
    - salva e chama `FF.refresh()`.

    Offline, ela não faz nada e mantém o cache.
  - `FF.Matricula.podeTreinar() → bool`, que é `S.d.matricula?.ativa === true`.
  - `FF.Matricula.academiaNome() → string`.

- [ ] **Passo 1: Escrever os testes que falham**

```js
test('matriculado vê as fichas da academia, sem botões de criar/editar/excluir', ...)
test('sem ficha: "Sua ficha está sendo preparada" e treino livre disponível', ...)
test('treino concluído é enviado e vira presença no fake', ...)       // fake.estado().treinos.length === 1
test('treino terminado offline é enviado ao reabrir online', async () => {
  // offline=true -> treina e conclui -> fecha a página; offline=false -> abre de novo -> fake tem o treino, S.d.enviados inclui o id
});
test('matrícula desativada: histórico visível, não consegue iniciar treino, botão "Tenho um convite"', ...)
test('"Tenho um convite" aceita código e libera o treino', ...)
test('celular novo: histórico do servidor aparece no Histórico', ...)
```

- [ ] **Passo 2: Rodar.** O esperado é FALHA.

- [ ] **Passo 3: Implementar.** Regras de tela:
  - **Matriculado:**
    - o cabeçalho de Treinar mostra o nome da academia;
    - somem `rt-new`, `rt-edit` e `rt-del`;
    - o estado vazio passa a ser "Sua ficha está sendo preparada", com o botão "Treino livre".
  - **Não matriculado:**
    - aparece um card "Você não está matriculado em nenhuma academia", com o botão "Tenho um convite", que abre um modal com campo de código e chama `aceitarConvite` e depois `atualizar()`;
    - somem o "Treino livre" e o "Começar" das fichas;
    - Progresso, Corpo e Histórico continuam funcionando.

- [ ] **Passo 4: Rodar `npm run test:e2e` e `npm run test:js`.** O esperado é PASSAR.

- [ ] **Passo 5: Commit** com a mensagem `feat(app): treino ligado à matrícula e envio offline`.

---

### Tarefa 8: Painel — acesso, academia e equipe

**Arquivos:**
- Criar: `painel/index.html`, `painel/painel.css`, `painel/js/painel.js`, `painel/js/equipe.js`, `tests/e2e/painel.test.mjs`

**Interfaces:**
- Consome: `FF.Cloud` (seção Equipe), além de `FF.U`, `FF.I` e `FF.UI` vindos de `../js/core.js` e `../js/ui.js`.
- Produz:
  - Rotas por hash: `#/alunos` (padrão), `#/aluno/<matriculaId>` e `#/equipe` (só para gestor).
  - `FP.academia → { id, nome, papeis }`, guardada em `localStorage['ff.painel.academia']`.
  - `FP.tem(papel) → bool`.
  - `FP.render()`.
  - Registro de páginas em `FP.paginas[nome] = { titulo, render(params) → html, depois?() }`.

- [ ] **Passo 1: Escrever os testes que falham**

```js
test('login da equipe e escolha de academia quando há mais de uma', ...)
test('conta sem academia vê "Sua conta não está ligada a nenhuma academia"', ...)
test('gestor adiciona professor por e-mail e vê na lista; recepção não vê o menu Equipe', ...)
test('erro do servidor aparece em toast em português', ...)          // "Nenhuma conta encontrada para este e-mail"
```

- [ ] **Passo 2: Rodar.** O esperado é FALHA.

- [ ] **Passo 3: Implementar.**
  - O painel carrega `../css/styles.css`, `../css/premium.css`, `../css/auth.css`, `painel.css`, `../js/config.js`, o CDN e `../js/core.js`, `../js/data.js`, `../js/ui.js`, `../js/cloud.js`.
  - Não carrega `store.js`.
  - Layout: barra lateral no mesmo estilo do `.rail` do app, mostrando "FREAKYFIT · Painel" e o nome da academia em texto.
  - A tela de login reaproveita o visual `gate`.

- [ ] **Passo 4: Rodar.** O esperado é PASSAR.

- [ ] **Passo 5: Commit** com a mensagem `feat(painel): acesso da equipe e gestão de equipe`.

---

### Tarefa 9: Painel — alunos, convite, página do aluno e fichas

**Arquivos:**
- Criar: `painel/js/alunos.js`, `painel/js/fichas.js`
- Modificar: `tests/e2e/painel.test.mjs`

**Interfaces:**
- Consome: `FF.Cloud` (Equipe), `FF.Data.LIBRARY` e `FP.*`.

- [ ] **Passo 1: Escrever os testes que falham**

```js
test('recepção cadastra aluno e vê o link de convite com botões Copiar e WhatsApp', ...)
  // link === `${origin}/?convite=${codigo}`; WhatsApp: https://wa.me/55<telefone só dígitos>?text=<convite com link>
test('lista mostra nome, professor, situação e último treino', ...)  // "Nunca treinou" quando null; "há 3 dias" etc.
test('professor monta ficha A com 2 exercícios e o aluno recebe no app', ...) // abre app em outra página com o mesmo fake
test('página do aluno lista treinos com data, nome da ficha, séries e volume', ...)
test('desativar pede confirmação e muda a situação para Inativo', ...)
test('recepção não vê botões de editar ficha', ...)
```

- [ ] **Passo 2: Rodar.** O esperado é FALHA.

- [ ] **Passo 3: Implementar.**
  - **Lista de alunos:**
    - busca por nome ou telefone;
    - filtro de situação: Ativos (padrão), Inativos ou Todos;
    - botão "Novo aluno", que abre um modal com nome, telefone e professor (select com os membros de papel `professor`).
  - **Página do aluno:**
    - dados;
    - convite pendente, se ainda não estiver vinculado;
    - presenças dos últimos 30 dias;
    - treinos;
    - fichas.
  - **Editor de ficha:**
    - nome;
    - foco;
    - exercícios escolhidos da `LIBRARY`, agrupados por músculo;
    - por exercício: séries, repetições mínima e máxima e descanso em segundos;
    - reordenação simples com subir e descer.

    Valores padrão do item: `sets 3, repMin 8, repMax 12, rest 90`.

- [ ] **Passo 4: Rodar.** O esperado é PASSAR.

- [ ] **Passo 5: Commit** com a mensagem `feat(painel): alunos, convites e fichas`.

---

### Tarefa 10: Administração da plataforma

**Arquivos:**
- Criar: `admin/index.html`, `admin/js/admin.js`, `tests/e2e/admin.test.mjs`

**Interfaces:**
- Consome: `FF.Cloud.souAdmin`, `listarAcademias` e `criarAcademia`.

- [ ] **Passo 1: Escrever os testes que falham**

```js
test('não-admin vê "Acesso restrito"', ...)
test('admin cria academia com e-mail do gestor e ela aparece na lista', ...)
test('e-mail sem conta mostra a orientação "Peça para o gestor criar a conta em /painel/ primeiro."', ...)
```

- [ ] **Passo 2: Rodar.** O esperado é FALHA.

- [ ] **Passo 3: Implementar.** A página usa o mesmo login visual do painel, mostra a lista de academias e um formulário com nome e e-mail do gestor.

- [ ] **Passo 4: Rodar.** O esperado é PASSAR.

- [ ] **Passo 5: Commit** com a mensagem `feat(admin): cadastro de academias`.

---

### Tarefa 11: Supabase de verdade, teste de ponta a ponta e publicação

Esta tarefa cria recursos pagos ou externos. **Cada passo marcado com ⚠ precisa de aprovação explícita do usuário antes.**

**Arquivos:**
- Modificar: `js/config.js` (URL e chave anon), `vercel.json` (criar, com `cleanUrls: false` e o cabeçalho `Cache-Control: no-cache` para `/sw.js`)
- Criar: `tests/real/fluxo.mjs` (Playwright contra o Supabase real; não roda no `npm test`) e `docs/operacao.md`

- [ ] **Passo 1 ⚠: Perguntar ao usuário.**
  - Criar um projeto Supabase novo, de preferência na região `sa-east-1`? A organização dele já tem 2 projetos, então o plano grátis pode não permitir um terceiro e pode haver custo.
  - Publicar em qual projeto da Vercel: o `freakyfit` existente ou um novo?
- [ ] **Passo 2 ⚠:** criar o projeto, aplicar as 4 migrações em ordem com `apply_migration` e preencher `js/config.js` com `get_project_url` e `get_publishable_keys`.
- [ ] **Passo 3:** no Supabase Auth, definir a Site URL e os Redirect URLs para o domínio publicado, e rodar `get_advisors` (security). O esperado é zero alertas de "RLS disabled".
- [ ] **Passo 4:** rodar `node tests/real/fluxo.mjs`, que faz o caminho completo com 3 e-mails de teste e confirmação de e-mail desligada só durante o teste:
  1. o admin cria a academia;
  2. o gestor adiciona um professor;
  3. a recepção cria o aluno;
  4. o aluno aceita o convite;
  5. o professor salva a ficha;
  6. o aluno treina;
  7. o painel mostra o treino e "Último treino: hoje".

  Saída esperada: `OK caminho completo`.
- [ ] **Passo 5 ⚠:** publicar na Vercel e repetir o Passo 4 contra a URL publicada.
- [ ] **Passo 6:** escrever `docs/operacao.md`. Ele explica como tornar alguém admin da plataforma (`insert into plataforma_admins(user_id) select id from auth.users where email = '...'`), como aplicar migrações novas e onde fica a configuração.
- [ ] **Passo 7: Commit** com a mensagem `chore: configuração do Supabase, teste real e publicação`.
