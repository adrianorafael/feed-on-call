import type { Metadata } from 'next';
import { Relatorios } from '@/telas/relatorios';

export const metadata: Metadata = { title: 'Relatórios' };
export default function Pagina() { return <Relatorios />; }
