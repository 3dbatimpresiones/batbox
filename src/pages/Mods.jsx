import { PageHead } from '../components/ui.jsx';
import { useAuth } from '../auth/AuthContext.jsx';

// Mods (#/mods): sección nueva, en preparación. Por ahora solo la ven admins (data/nav.js: adminOnly).
export default function Mods() {
  const { isAdmin } = useAuth();
  if (!isAdmin) return <PageHead icon="wrench" label="MODS" title="Muy pronto" text="Estamos preparando esta sección." />;
  return (
    <div>
      <PageHead icon="wrench" label="MODS" title="Mods"
        text="Mejoras y modificaciones para tus impresoras 3D. Muy pronto." />
    </div>
  );
}
