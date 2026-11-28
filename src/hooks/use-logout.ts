import { useRouter } from 'next/router';
import { useQueryClient } from '@tanstack/react-query';
import { CookiesManager } from '@/shared/utils/cookies-manager';
import { routesPublic } from '@/shared/navigation/routes';
import { markSessionClosing, resetSessionClosing } from '@/shared/auth/session-events';

export function useLogout() {
  const router = useRouter();
  const queryClient = useQueryClient();

  return () => {
    markSessionClosing();
    CookiesManager.clearAll();
    queryClient.clear();
    void router.replace(routesPublic.login).catch(() => resetSessionClosing());
  };
}
