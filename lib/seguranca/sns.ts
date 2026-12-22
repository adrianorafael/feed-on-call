/** Mensagens do Amazon SNS: assinatura RSA com certificado da própria AWS e confirmação da assinatura do tópico. */
import 'server-only';
import { X509Certificate, createVerify, type KeyObject } from 'node:crypto';
import { objeto, texto, type Objeto } from '@/lib/dominio/conectores/leitura';
import type { Pedir } from './saida';

const CAMPOS: Record<string, string[]> = {
  Notification: ['Message', 'MessageId', 'Subject', 'Timestamp', 'TopicArn', 'Type'],
  SubscriptionConfirmation: ['Message', 'MessageId', 'SubscribeURL', 'Timestamp', 'Token', 'TopicArn', 'Type'],
  UnsubscribeConfirmation: ['Message', 'MessageId', 'SubscribeURL', 'Timestamp', 'Token', 'TopicArn', 'Type'],
};
const HOST = /^sns\.[a-z0-9-]{3,30}\.amazonaws\.com(\.cn)?$/;
/** Só endereço https do próprio SNS, sem porta nem usuário. */
export function enderecoDoSns(v: string): URL | null {
  if (!URL.canParse(v)) return null;
  const u = new URL(v);
  return u.protocol === 'https:' && !u.port && !u.username && !u.password && HOST.test(u.hostname) ? u : null;
}

/** O texto que a AWS assina: cada campo presente, com o valor, uma linha para cada. */
export const textoAssinado = (m: Objeto): string => (CAMPOS[texto(m.Type)] ?? []).filter((k) => typeof m[k] === 'string').map((k) => `${k}\n${m[k] as string}\n`).join('');

const certificados = new Map<string, { chave: KeyObject; ate: number }>();
async function chaveDe(url: string, agora: number, pedir: Pedir): Promise<KeyObject | null> {
  const guardada = certificados.get(url);
  if (guardada && guardada.ate > agora) return guardada.chave;
  const u = enderecoDoSns(url);
  if (!u?.pathname.endsWith('.pem')) return null;
  const r = await pedir(u.href);
  if (!r.ok || r.status !== 200) return null;
  try {
    const c = new X509Certificate(r.corpo);
    const ate = Date.parse(c.validTo);
    if (!(Date.parse(c.validFrom) <= agora && agora < ate)) return null;
    if (certificados.size >= 20) certificados.delete(certificados.keys().next().value!);
    certificados.set(url, { chave: c.publicKey, ate });
    return c.publicKey;
  } catch { return null; }
}

export async function conferirSns(corpo: unknown, agora: number, pedir: Pedir): Promise<boolean> {
  const m = objeto(corpo);
  // A AWS insiste por até uma hora; mensagem mais velha que isso é repetição.
  const idade = agora - Date.parse(texto(m.Timestamp));
  if (!(idade < 2 * 3_600_000 && idade > -15 * 60_000)) return false;
  const algoritmo = texto(m.SignatureVersion) === '2' ? 'RSA-SHA256' : texto(m.SignatureVersion) === '1' ? 'RSA-SHA1' : null;
  const base = textoAssinado(m);
  if (!algoritmo || !base || !texto(m.Signature)) return false;
  const chave = await chaveDe(texto(m.SigningCertURL), agora, pedir);
  return !!chave && createVerify(algoritmo).update(base, 'utf8').verify(chave, texto(m.Signature), 'base64');
}
