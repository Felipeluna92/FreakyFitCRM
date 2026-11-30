import pg from 'pg';

export const pool = new pg.Pool({
  connectionString: 'postgres://postgres:postgres@localhost:5432/ff_test',
});

export async function criarUsuario(email, nome = null) {
  const meta = nome ? { nome } : {};
  const r = await pool.query(
    'insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id',
    [email, JSON.stringify(meta)],
  );
  return r.rows[0].id;
}

async function transacao(preparar, fn) {
  const client = await pool.connect();
  try {
    await client.query('begin');
    await preparar(client);
    const out = await fn(client);
    await client.query('commit');
    return out;
  } catch (e) {
    await client.query('rollback').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

// Emula o PostgREST: papel authenticated + claims do JWT.
export function como(userId, fn) {
  return transacao(async (c) => {
    await c.query('set local role authenticated');
    await c.query("select set_config('request.jwt.claims', $1, true)",
      [JSON.stringify({ sub: userId, role: 'authenticated' })]);
  }, fn);
}

export function comoAdmin(fn) {
  return transacao(async () => {}, fn);
}

export async function tornarAdmin(userId) {
  await pool.query('insert into plataforma_admins (user_id) values ($1) on conflict do nothing', [userId]);
}

// E-mail único por chamada, seguro para arquivos de teste rodando em paralelo.
export function email(prefixo = 'u') {
  return `${prefixo}-${crypto.randomUUID()}@teste.com`;
}
