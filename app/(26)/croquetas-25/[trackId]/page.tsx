import type { Metadata } from 'next';
import Archive25 from '@/components/Croquetas26/Archive25';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Croquetas 25',
};

// Enlace directo a una colección de 2025 (/croquetas-25/boda, ...).
// La propia app de la 25 lee la colección de la URL.
export default function Croquetas25TrackPage() {
  return <Archive25 />;
}
