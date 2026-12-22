import type { Metadata } from 'next';
import { Integracoes } from '@/telas/integracoes';

export const metadata: Metadata = { title: 'Integrações' };
export default function Pagina() { return <Integracoes />; }
