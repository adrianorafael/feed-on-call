import type { Metadata } from 'next';
import { Alertas } from '@/telas/alertas';

export const metadata: Metadata = { title: 'Alertas' };
export default function Pagina() { return <Alertas />; }
