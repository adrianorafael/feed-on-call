import 'server-only';
import { gunzipSync } from 'node:zlib';

export const TETO_DO_CORPO = 1024 * 1024;

/** Lê o corpo bruto sem passar do teto, inclusive depois de descompactar. */
export async function lerCorpo(req: Request, teto = TETO_DO_CORPO): Promise<Buffer | 'grande' | 'ilegivel'> {
  if (Number(req.headers.get('content-length') ?? 0) > teto) return 'grande';
  const partes: Uint8Array[] = [];
  let n = 0;
  if (req.body) {
    const leitor = req.body.getReader();
    try {
      for (;;) {
        const { done, value } = await leitor.read();
        if (done) break;
        n += value.byteLength;
        if (n > teto) { await leitor.cancel(); return 'grande'; }
        partes.push(value);
      }
    } catch { return 'ilegivel'; }
  }
  const bruto = Buffer.concat(partes);
  const forma = (req.headers.get('content-encoding') ?? '').toLowerCase();
  // A plataforma pode descompactar e deixar o cabeçalho: só abre o que é gzip mesmo.
  if (forma !== 'gzip' || bruto[0] !== 0x1f || bruto[1] !== 0x8b) return bruto;
  try { return gunzipSync(bruto, { maxOutputLength: teto }); } catch (e) { return (e as { code?: string }).code === 'ERR_BUFFER_TOO_LARGE' ? 'grande' : 'ilegivel'; }
}
