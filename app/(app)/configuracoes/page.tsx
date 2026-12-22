import type { Metadata } from 'next';
import { Configuracoes } from '@/telas/configuracoes';

export const metadata: Metadata = { title: 'Configurações' };
export default function Pagina() { return <Configuracoes />; }
