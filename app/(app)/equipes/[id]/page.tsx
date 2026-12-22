import type { Metadata } from 'next';
import { TelaDaEquipe } from '@/telas/equipe';

export const metadata: Metadata = { title: 'Equipe' };
export default async function Pagina({ params }: { params: Promise<{ id: string }> }) { return <TelaDaEquipe id={(await params).id} />; }
