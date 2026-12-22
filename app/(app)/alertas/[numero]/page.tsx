import type { Metadata } from 'next';
import { TelaDoAlerta } from '@/telas/alerta';

type P = { params: Promise<{ numero: string }> };
export async function generateMetadata({ params }: P): Promise<Metadata> { return { title: (await params).numero.slice(0, 20) }; }
export default async function Pagina({ params }: P) { return <TelaDoAlerta numero={(await params).numero.toUpperCase().slice(0, 20)} />; }
