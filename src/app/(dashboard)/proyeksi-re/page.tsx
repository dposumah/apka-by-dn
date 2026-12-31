import { redirect } from 'next/navigation';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { ACCOUNTING_WRITE_ROLES, hasAnyRole } from '@/lib/auth-check';
import { ReProjectionWorkspace } from '@/components/re-projection/ReProjectionWorkspace';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Proyeksi & Operasional RE - APKA',
};

export default async function ProyeksiRePage() {
  const session = await getServerSession(authOptions);
  if (!session) {
    redirect('/login');
  }

  const canEdit = hasAnyRole(session.user.role, ACCOUNTING_WRITE_ROLES);

  return (
    <div className="max-w-7xl mx-auto p-4 md:p-6">
      <ReProjectionWorkspace canEdit={canEdit} />
    </div>
  );
}
