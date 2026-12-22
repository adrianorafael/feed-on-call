import type { Metadata } from 'next';
import { Escalas } from '@/telas/escalas';

export const metadata: Metadata = { title: 'Escalas' };
export default function Pagina() { return <Escalas />; }
