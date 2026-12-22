import type { Metadata } from 'next';
import { Ajuda } from '@/telas/ajuda';

export const metadata: Metadata = { title: 'Ajuda' };
export default function Pagina() { return <Ajuda />; }
