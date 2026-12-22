import type { Metadata } from 'next';
import { MeuPlantao } from '@/telas/meu-plantao';

export const metadata: Metadata = { title: 'Meu plantão' };
export default function Pagina() { return <MeuPlantao />; }
