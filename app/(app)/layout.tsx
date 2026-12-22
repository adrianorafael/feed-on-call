import type { ReactNode } from 'react';
import { Moldura } from '@/components/moldura';
import { ProvedorPlantao } from '@/components/plantao';
import { EU, estadoDeExemplo } from '@/lib/dominio/exemplo';
import { env } from '@/lib/env';

export default async function LayoutDoApp({ children }: { children: ReactNode }) {
  const agora = new Date().getTime();
  if (env.modo === 'instalacao') {
    const { prepararApp } = await import('@/lib/servidor/app');
    const { estado, euId, servidor } = await prepararApp();
    return <ProvedorPlantao inicial={estado} euId={euId} agoraInicial={agora} demo={false} urlBase={env.urlBase} servidor={servidor}><Moldura>{children}</Moldura></ProvedorPlantao>;
  }
  return <ProvedorPlantao inicial={estadoDeExemplo(agora)} euId={EU} agoraInicial={agora} demo urlBase={env.urlBase} servidor={null}><Moldura>{children}</Moldura></ProvedorPlantao>;
}
