import type { Metadata } from 'next';
import CuloTable from '@/components/Culo/CuloTable';
import '@/components/Culo/culo.scss';
import '@/components/Table/table.scss';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Partida de El Culo · Croquetas 26',
  description: 'Te han invitado a una partida de El Culo.',
};

export default function CuloGamePage({ params }: { params: { gameId: string } }) {
  return <CuloTable gameId={params.gameId} />;
}
