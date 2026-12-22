import type { Metadata } from 'next';
import { Equipes } from '@/telas/equipes';

export const metadata: Metadata = { title: 'Equipes' };
export default function Pagina() { return <Equipes />; }
