import type { Metadata, Viewport } from 'next';
import { Archivo, IBM_Plex_Mono, Fraunces } from 'next/font/google';
import './globals.css';

// Grotesca industrial con eje de anchura: condensada para titulares y
// etiquetas estampadas, normal para el texto.
const display = Archivo({
  subsets: ['latin'],
  variable: '--font-display',
  axes: ['wdth'],
  display: 'swap',
});

// Solo para números de serie y especificaciones técnicas
const mono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mono',
  display: 'swap',
});

// Solo para los naipes de papel del Culo
const serif = Fraunces({
  subsets: ['latin'],
  variable: '--font-serif',
  display: 'swap',
});

export const metadata: Metadata = {
  title: {
    default: 'Nachitos de Hierro y Cromo',
    template: '%s',
  },
  description: 'Nachitos de Hierro y Cromo · Nochevieja 2026.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover', // para respetar notch / safe areas
  themeColor: '#141619',
  colorScheme: 'dark',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es" className={`${display.variable} ${mono.variable} ${serif.variable}`}>
      <body>{children}</body>
    </html>
  );
}
