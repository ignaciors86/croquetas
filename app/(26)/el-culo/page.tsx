import type { Metadata } from 'next';
import CuloLobby from '@/components/Culo/CuloLobby';
import '@/components/Culo/culo.scss';
import '@/components/Table/table.scss';

export const metadata: Metadata = {
  title: 'El Culo · Croquetas 26',
  description: 'Juego de cartas: Presi, Vice, Viceculo y Culo. Edición 2026.',
};

export default function CuloLobbyPage() {
  return <CuloLobby />;
}
