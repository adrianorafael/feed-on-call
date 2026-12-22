'use server';
import { revalidatePath } from 'next/cache';
import { dados } from '@/lib/dados';
import { env } from '@/lib/env';
import { codigoDoErro, registro } from '@/lib/registro';
import { responderAlerta, type RespostaDoConvite } from './responder';

export async function responder(token: string, _anterior: RespostaDoConvite | null, form: FormData): Promise<RespostaDoConvite> {
  if (env.modo !== 'instalacao' || typeof token !== 'string') return { ok: false, mensagem: 'Este link não vale mais.' };
  const acao = form.get('acao');
  if (acao !== 'assumir' && acao !== 'resolver') return { ok: false, mensagem: 'Escolha assumir ou resolver.' };
  try {
    const r = await responderAlerta(token, acao, { dados });
    revalidatePath('/responder/[token]', 'page');
    return r;
  } catch (e) {
    registro.erro('responder.falhou', { codigo: codigoDoErro(e) });
    return { ok: false, mensagem: 'Não conseguimos concluir. Tente de novo ou entre no Feed on-call.' };
  }
}
