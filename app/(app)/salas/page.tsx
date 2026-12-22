import type { Metadata } from 'next';
import { Salas } from '@/telas/salas';

export const metadata: Metadata = { title: 'Salas de crise' };
export default function Pagina() { return <Salas />; }
