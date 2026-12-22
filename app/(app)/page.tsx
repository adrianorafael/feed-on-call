import type { Metadata } from 'next';
import { Agora } from '@/telas/agora';

export const metadata: Metadata = { title: 'Agora' };
export default function Pagina() { return <Agora />; }
