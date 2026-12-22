'use client';
import { useActionState, useState } from 'react';
import { Botao, Faixa, Texto } from '@/components/ui';
import type { EstadoDoLogin } from '@/lib/servidor/login';

const INICIO: EstadoDoLogin = { passo: 'email', email: '', erro: '' };

export function Entrar({ acao, volta }: { acao: (e: EstadoDoLogin, f: FormData) => Promise<EstadoDoLogin>; volta: string }) {
  const [estado, enviar, enviando] = useActionState(acao, INICIO);
  // Trocar o e-mail volta ao primeiro passo até a próxima resposta do servidor.
  const [trocando, setTrocando] = useState<EstadoDoLogin | null>(null);
  const noCodigo = estado.passo === 'codigo' && trocando !== estado;
  const [email, setEmail] = useState('');
  const [codigo, setCodigo] = useState('');
  return (
    <div className="acesso">
      {/* eslint-disable-next-line @next/next/no-img-element -- SVG estático; next/image injeta style e a CSP barra */}
      <div className="acesso-marca"><img src="/marca/logotipo-horizontal-negativo.svg" alt="Feed on-call" width="188" height="32" /></div>
      <main className="acesso-conteudo">
        <form action={enviar} className="acesso-formulario" key={noCodigo ? 'codigo' : 'email'}>
          <input type="hidden" name="volta" value={volta} />
          <div className="pilha-p"><h1 className="t-titulo-1">{noCodigo ? 'Confira seu e-mail' : 'Entrar'}</h1>
            <p className="sec">{noCodigo ? <>Se <strong className="font-medium">{estado.email}</strong> tiver acesso, um código chega em instantes.</> : 'Mandamos um código para o seu e-mail de trabalho. Não há senha.'}</p></div>
          {estado.erro && !noCodigo && trocando !== estado && <Faixa tom="critico" icone="erro"><span role="alert">{estado.erro}</span></Faixa>}
          {noCodigo ? (
            <>
              <input type="hidden" name="email" value={estado.email} />
              <Texto rotulo="Código" name="codigo" inputMode="numeric" autoComplete="one-time-code" maxLength={12} required autoFocus value={codigo} onValor={setCodigo} erro={estado.erro || undefined} />
              <div className="acoes"><Botao tipo="primario" type="submit" name="acao" value="conferir" carregando={enviando}>Entrar</Botao><Botao tipo="terciario" onClick={() => { setTrocando(estado); setCodigo(''); }}>Usar outro e-mail</Botao></div>
              <button type="submit" name="acao" value="pedir" formNoValidate className="link-acesso">Mandar outro código</button>
            </>
          ) : (
            <>
              <Texto rotulo="E-mail" name="email" type="email" autoComplete="email" maxLength={254} required autoFocus value={email} onValor={setEmail} />
              <Botao tipo="primario" type="submit" name="acao" value="pedir" carregando={enviando}>Receber código</Botao>
            </>
          )}
        </form>
      </main>
    </div>
  );
}
