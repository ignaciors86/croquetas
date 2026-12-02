import type { Metadata } from 'next';
import Archive25 from '@/components/Croquetas26/Archive25';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Croquetas 25',
  description: 'Archivo: las Croquetas de la Nochevieja de 2025.',
};

export default function Croquetas25Page() {
  return <Archive25 />;
}
