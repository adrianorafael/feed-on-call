/** AES-256-GCM para segredo guardado no banco. A AAD amarra o texto ao dono: trocar de linha não decifra. */
import 'server-only';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { instalacao } from '@/lib/env';

const chavePadrao = () => Buffer.from(instalacao().FEEDONCALL_CHAVE_CIFRA, 'base64');

/** `v1.<nonce>.<texto cifrado com a etiqueta no fim>`, em base64url. */
export function cifrar(texto: string, aad: string, chave: Buffer = chavePadrao()): string {
  const nonce = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', chave, nonce, { authTagLength: 16 });
  c.setAAD(Buffer.from(aad));
  return ['v1', nonce.toString('base64url'), Buffer.concat([c.update(texto, 'utf8'), c.final(), c.getAuthTag()]).toString('base64url')].join('.');
}

/** O texto, ou `null` se não autenticar com esta chave e esta AAD. */
export function decifrar(cifrado: string, aad: string, chave: Buffer = chavePadrao()): string | null {
  const [versao, n, corpo] = cifrado.split('.');
  if (versao !== 'v1' || !n || !corpo) return null;
  const nonce = Buffer.from(n, 'base64url');
  const bytes = Buffer.from(corpo, 'base64url');
  if (nonce.length !== 12 || bytes.length < 16) return null;
  try {
    const d = createDecipheriv('aes-256-gcm', chave, nonce, { authTagLength: 16 });
    d.setAAD(Buffer.from(aad));
    d.setAuthTag(bytes.subarray(-16));
    return Buffer.concat([d.update(bytes.subarray(0, -16)), d.final()]).toString('utf8');
  } catch { return null; }
}
