/**
 * O mínimo do Supabase Auth que o app usa: jwks, otp, verify, token, user e
 * logout. O código que iria por e-mail fica em `codigos`. Só para o teste.
 */
import { createHmac, generateKeyPairSync, randomBytes, randomInt, randomUUID, sign, verify } from 'node:crypto';
import { createServer } from 'node:http';

const b64 = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');

/**
 * @param {{ porta: number, sql: import('postgres').Sql }} o `sql` grava em auth.users, como o GoTrue faz.
 */
export async function subirSupabase({ porta, sql }) {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const kid = randomUUID();
  const segredoAntigo = randomBytes(32);
  const codigos = new Map();
  const renovacoes = new Map(); // refresh token -> { usuario, sessao, usadoEm }
  const contagem = { otp: 0, verify: 0, token: 0, user: 0, logout: 0, jwks: 0 };
  /** Por e-mail: quantos segundos o token dura e se o projeto ainda assina com o segredo antigo (HS256). */
  const perfil = new Map();
  const de = (email) => ({ segundos: 3600, antigo: false, ...perfil.get(email) });

  function assinar(u, sessao) {
    const agora = Math.floor(Date.now() / 1000);
    const { segundos, antigo } = de(u.email);
    const base = `${b64(antigo ? { alg: 'HS256', typ: 'JWT' } : { alg: 'ES256', typ: 'JWT', kid })}.${b64({ iss: `http://localhost:${porta}/auth/v1`, sub: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, session_id: sessao, iat: agora, exp: agora + segundos })}`;
    return `${base}.${(antigo ? createHmac('sha256', segredoAntigo).update(base).digest() : sign('sha256', Buffer.from(base), { key: privateKey, dsaEncoding: 'ieee-p1363' })).toString('base64url')}`;
  }
  function lerToken(req) {
    const [c, p, s] = (req.headers.authorization ?? '').replace(/^Bearer /, '').split('.');
    if (!s) return null;
    const { alg } = JSON.parse(Buffer.from(c, 'base64url'));
    const certo = alg === 'HS256' ? createHmac('sha256', segredoAntigo).update(`${c}.${p}`).digest('base64url') === s : verify('sha256', Buffer.from(`${c}.${p}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url'));
    const dados = JSON.parse(Buffer.from(p, 'base64url'));
    return certo && dados.exp > Date.now() / 1000 ? dados : null;
  }
  const pessoa = (u) => ({ id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, email_confirmed_at: new Date().toISOString(), app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {}, identities: [], created_at: new Date().toISOString() });
  function sessaoDe(u, sessao = randomUUID()) {
    const refresh_token = randomBytes(9).toString('base64url');
    renovacoes.set(refresh_token, { usuario: u, sessao, usadoEm: 0 });
    const { segundos } = de(u.email);
    return { access_token: assinar(u, sessao), token_type: 'bearer', expires_in: segundos, expires_at: Math.floor(Date.now() / 1000) + segundos, refresh_token, user: pessoa(u) };
  }

  const rotas = {
    'GET /auth/v1/.well-known/jwks.json': () => { contagem.jwks++; return [200, { keys: [{ ...publicKey.export({ format: 'jwk' }), kid, alg: 'ES256', use: 'sig', key_ops: ['verify'] }] }]; },
    async 'POST /auth/v1/otp'(_q, _u, { email, create_user }) {
      contagem.otp++;
      const [ja] = await sql`select id from auth.users where email = ${email}`;
      if (!ja && !create_user) return [422, { code: 'otp_disabled', error_code: 'otp_disabled', msg: 'Signups not allowed for otp' }];
      if (!ja) await sql`insert into auth.users (email) values (${email})`;
      codigos.set(email, String(randomInt(0, 1_000_000)).padStart(6, '0'));
      return [200, {}];
    },
    async 'POST /auth/v1/verify'(_q, _u, { email, token, type }) {
      contagem.verify++;
      if (type !== 'email' || !codigos.has(email) || codigos.get(email) !== token) return [403, { code: 'otp_expired', error_code: 'otp_expired', msg: 'Token has expired or is invalid' }];
      codigos.delete(email);
      const [u] = await sql`update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()) where email = ${email} returning id, email`;
      return [200, sessaoDe(u)];
    },
    'POST /auth/v1/token'(_q, url, { refresh_token }) {
      contagem.token++;
      const r = url.searchParams.get('grant_type') === 'refresh_token' ? renovacoes.get(refresh_token) : null;
      // O Supabase aceita o mesmo refresh token de novo por 10 segundos; depois, encerra a sessão.
      if (!r || (r.usadoEm && Date.now() - r.usadoEm > 10_000)) return [400, { code: 'refresh_token_not_found', error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' }];
      r.usadoEm ||= Date.now();
      return [200, sessaoDe(r.usuario, r.sessao)];
    },
    async 'GET /auth/v1/user'(req) {
      contagem.user++;
      const t = lerToken(req);
      const [u] = t ? await sql`select id, email from auth.users where id = ${t.sub}` : [];
      return u ? [200, pessoa(u)] : [403, { code: 'bad_jwt', error_code: 'bad_jwt', msg: 'invalid JWT' }];
    },
    'POST /auth/v1/logout'(req) {
      contagem.logout++;
      const t = lerToken(req);
      if (!t) return [403, { code: 'bad_jwt', error_code: 'bad_jwt', msg: 'invalid JWT' }];
      for (const [k, r] of renovacoes) if (r.sessao === t.session_id) renovacoes.delete(k);
      return [204, null];
    },
  };
  const inesperados = [];
  const servidor = createServer(async (req, res) => {
    const url = new URL(req.url, `http://localhost:${porta}`);
    const partes = [];
    for await (const p of req) partes.push(p);
    try {
      const rota = rotas[`${req.method} ${url.pathname}`];
      if (!rota) inesperados.push(`${req.method} ${url.pathname}`);
      const corpo = partes.length ? JSON.parse(Buffer.concat(partes).toString('utf8')) : {};
      const [status, resposta] = rota ? await rota(req, url, corpo) : [404, { msg: 'rota não imitada' }];
      res.writeHead(status, { 'content-type': 'application/json', 'x-supabase-api-version': '2024-01-01' }).end(resposta === null ? undefined : JSON.stringify(resposta));
    } catch (e) { inesperados.push(`${req.method} ${url.pathname}: ${e.message}`); res.writeHead(500).end('{}'); }
  });
  await new Promise((ok, ruim) => { servidor.once('error', ruim); servidor.listen(porta, 'localhost', ok); });
  return { codigos, contagem, perfil, inesperados, parar: () => { servidor.closeAllConnections(); servidor.close(); } };
}
