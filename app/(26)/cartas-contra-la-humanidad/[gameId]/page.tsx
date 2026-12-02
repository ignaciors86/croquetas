import type { Metadata } from 'next';
import CahTable from '@/components/Cah/CahTable';
import '@/components/Culo/culo.scss';
import '@/components/Table/table.scss';
import '@/components/Cah/cah.scss';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Partida · Cartas contra la Humanidad',
  description: 'Te han invitado a una partida de Cartas contra la Humanidad.',
};

export default function CahGamePage({ params }: { params: { gameId: string } }) {
  return <CahTable gameId={params.gameId} />;
}
