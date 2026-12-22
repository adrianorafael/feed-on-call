'use server';
import { createClient } from '@supabase/supabase-js';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { dados } from '@/lib/dados';
import { env, instalacao } from '@/lib/env';
import { codigoDoErro, registro } from '@/lib/registro';
import { chaveDoIp, ipDoCliente } from '@/lib/seguranca/ip';
import { caminhoSeguro } from './caminho';
import { entrarComCodigo, pedirCodigo, type DepsDoLogin, type EstadoDoLogin } from './login';
import { clienteDaPessoa } from './sessao';

async function dependencias(): Promise<DepsDoLogin> {
  const ip = ipDoCliente(await headers());
  const supabase = await clienteDaPessoa();
  return {
    dados, ip: ip ? chaveDoIp(ip) : 'desconhecido', desfazer: async () => { await supabase.auth.signOut({ scope: 'local' }); },
    depois: (f) => after(async () => { try { await f(); } catch (e) { registro.erro('login.envio', { codigo: codigoDoErro(e) }); } }),
    async enviarCodigo(email) {
      // Cliente sem cookies: o verificador que o outro gravaria denunciaria que o e-mail existe.
      const i = instalacao();
      const { error } = await createClient(i.NEXT_PUBLIC_SUPABASE_URL, i.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }).auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
      if (error) registro.erro('login.envio', { codigo: String(error.code ?? error.status ?? 'desconhecido') });
    },
    async conferirCodigo(email, codigo) {
      const { data, error } = await supabase.auth.verifyOtp({ email, token: codigo, type: 'email' });
      return error ? null : data.user?.id ?? null;
    },
  };
}

/** Uma ação só para os dois passos do formulário. */
export async function entrar(anterior: EstadoDoLogin, form: FormData): Promise<EstadoDoLogin> {
  if (env.modo !== 'instalacao') redirect('/');
  let erro: EstadoDoLogin | null;
  try {
    const d = await dependencias();
    if (form.get('acao') !== 'conferir') return await pedirCodigo(form.get('email'), d);
    erro = await entrarComCodigo(form.get('email'), form.get('codigo'), d);
  } catch (e) {
    registro.erro('login.falhou', { codigo: codigoDoErro(e) });
    return { ...anterior, erro: 'Não conseguimos concluir. Tente de novo.' };
  }
  if (erro) return erro;
  redirect(caminhoSeguro(form.get('volta')));
}
