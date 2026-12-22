/**
 * Cria o primeiro administrador de uma instalação nova. Depois dele, as
 * pessoas são cadastradas na tela.
 * Uso: FEEDONCALL_BANCO_URL=... node scripts/primeiro-administrador.mjs "Nome" email
 */
import postgres from 'postgres';

const [nome, email] = process.argv.slice(2).map((v) => v.trim());
const url = process.env.FEEDONCALL_BANCO_URL;
if (!nome || nome.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email ?? '') || !url) {
  console.error('Uso: FEEDONCALL_BANCO_URL=... node scripts/primeiro-administrador.mjs "Nome" email');
  process.exit(2);
}
const { hostname, searchParams } = new URL(url);
const local = ['localhost', '127.0.0.1', '[::1]'].includes(hostname);
const sql = postgres(url, { max: 1, prepare: false, connect_timeout: 10, ...(local || searchParams.has('sslmode') ? {} : { ssl: 'require' }) });
try {
  await sql.begin(async (tx) => { await tx`set local role oncall_motor`; await tx`select oncall.criar_primeiro_administrador(${nome}, ${email})`; });
  console.log('Administrador criado. Entre em /entrar com o e-mail informado.');
} catch (erro) {
  console.error(erro.code === '23505' ? 'Já existe um administrador ativo, ou este e-mail já está em uso. Nada mudou.' : `Não deu certo (${erro.code ?? 'sem código'}). Confira o endereço do banco, a senha de oncall_app e se as migrações rodaram.`);
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 5 });
}
