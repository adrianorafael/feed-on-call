import type { Metadata } from 'next';
import { Servicos } from '@/telas/servicos';

export const metadata: Metadata = { title: 'Serviços e rotas' };
export default function Pagina() { return <Servicos />; }
