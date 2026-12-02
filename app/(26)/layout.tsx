import TransitionLayer from '@/components/Croquetas26/TransitionLayer';
import '@/components/Croquetas26/croquetas26.scss';

// Todo lo que cuelga de aquí (home 26, secciones y el archivo 25) comparte la
// capa de transición, que persiste entre navegaciones.
export default function Croquetas26Layout({ children }: { children: React.ReactNode }) {
  return <TransitionLayer>{children}</TransitionLayer>;
}
