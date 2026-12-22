import type { Metadata } from 'next';
import { Escalonamento } from '@/telas/escalonamento';

export const metadata: Metadata = { title: 'Escalonamento' };
export default function Pagina() { return <Escalonamento />; }
