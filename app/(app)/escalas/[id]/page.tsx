import type { Metadata } from 'next';
import { TelaDaEscala } from '@/telas/escala';

export const metadata: Metadata = { title: 'Escala' };
export default async function Pagina({ params }: { params: Promise<{ id: string }> }) { return <TelaDaEscala id={(await params).id} />; }
