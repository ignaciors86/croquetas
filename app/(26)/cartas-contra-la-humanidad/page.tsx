import type { Metadata } from 'next';
import CahLobby from '@/components/Cah/CahLobby';
import '@/components/Culo/culo.scss';
import '@/components/Table/table.scss';
import '@/components/Cah/cah.scss';

export const metadata: Metadata = {
  title: 'Cartas contra la Humanidad · Croquetas 26',
  description: 'Edición 2026 de Cartas contra la Humanidad.',
};

export default function CahLobbyPage() {
  return <CahLobby />;
}
