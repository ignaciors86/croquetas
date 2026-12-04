import { redirect } from 'next/navigation';

// Los juegos se juegan en la mesa de la home: ya no tienen página propia.
export default function Page() {
  redirect('/');
}
