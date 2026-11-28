import { GetServerSideProps, GetServerSidePropsContext, GetServerSidePropsResult } from 'next';
import { CookiesManager } from '@/shared/utils/cookies-manager';
import { routesPublic } from '@/shared/navigation/routes';
import { resolveSafeRedirect } from '@/shared/navigation/safe-redirect';
import { isTokenExpired } from '@/shared/auth/token-expiry';

export interface AuthorizedPageProps {
  userName: string | null;
}

type SSRCallback = (
  context: GetServerSidePropsContext,
  token: string,
) => Promise<GetServerSidePropsResult<Record<string, unknown>>>;

/**
 * Guard de página privada. Comprueba que exista la cookie y que su `exp` no haya pasado: la cookie
 * dura 7 días y no vence con el token, así que sin esto se renderizaría una pantalla que el API
 * rechazaría. La firma la valida el API.
 */
export function authorizeServerSidePage(callback?: SSRCallback): GetServerSideProps {
  return async (context: GetServerSidePropsContext) => {
    const token = CookiesManager.getAccessToken(context);

    if (!token) {
      return {
        redirect: {
          destination: routesPublic.login,
          permanent: false,
        },
      };
    }

    if (isTokenExpired(token, Date.now())) {
      const redirect = resolveSafeRedirect(context.resolvedUrl);
      const redirectParam = redirect ? `&redirect=${encodeURIComponent(redirect)}` : '';
      return {
        redirect: {
          destination: `${routesPublic.login}?expired=true${redirectParam}`,
          permanent: false,
        },
      };
    }

    const result = callback ? await callback(context, token) : { props: {} };
    const existingProps = 'props' in result ? result.props : {};

    return {
      ...result,
      props: {
        ...existingProps,
        userName: CookiesManager.getUserName(context) ?? null,
      },
    };
  };
}
