import type { Metadata } from 'next';
import { TelaDaSala } from '@/telas/sala';

export const metadata: Metadata = { title: 'Sala de crise' };
export default async function Pagina({ params }: { params: Promise<{ id: string }> }) { return <TelaDaSala id={(await params).id} />; }
