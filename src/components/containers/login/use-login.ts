import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { useTranslation } from 'react-i18next';
import * as Yup from 'yup';
import { useLoginMutation } from '@/shared/api/mutations/auth/login-mutation';
import { CookiesManager } from '@/shared/utils/cookies-manager';
import { getServerNow } from '@/shared/auth/session-clock';
import { resetSessionClosing } from '@/shared/auth/session-events';
import { isTokenValid } from '@/shared/auth/token-expiry';
import { routesPrivate } from '@/shared/navigation/routes';
import { resolveSafeRedirect } from '@/shared/navigation/safe-redirect';
import { LoginPayload } from '@/types/auth/auth';
import { TEXT } from '@/static/texts/i18n';

export const loginInitialValues: LoginPayload = { email: '', password: '' };

export function useLogin() {
  const router = useRouter();
  const { t } = useTranslation();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [wasSessionExpired, setWasSessionExpired] = useState(false);
  const { executeLogin, isPending } = useLoginMutation();

  const loginValidationSchema = useMemo(
    () =>
      Yup.object({
        email: Yup.string()
          .email(t(TEXT.AUTH.LOGIN.VALIDATION.EMAIL_INVALID))
          .required(t(TEXT.AUTH.LOGIN.VALIDATION.EMAIL_REQUIRED)),
        password: Yup.string().required(t(TEXT.AUTH.LOGIN.VALIDATION.PASSWORD_REQUIRED)),
      }),
    [t],
  );

  const isInitializedRef = useRef(false);

  // Una sola vez al montar: el aviso de sesión expirada no se pierde al limpiar la URL.
  useEffect(() => {
    if (!router.isReady || isInitializedRef.current) return;
    isInitializedRef.current = true;
    resetSessionClosing();

    const { expired, redirect } = router.query;
    const isExpiredVisit = expired === 'true';
    const target = resolveSafeRedirect(redirect) ?? routesPrivate.patients.index;

    // Otra pestaña ya volvió a entrar: borrar su cookie la dejaría sin sesión. Se sigue de largo.
    if (isExpiredVisit && isTokenValid(CookiesManager.getAccessToken(), getServerNow())) {
      void router.replace(target);
      return;
    }

    // Entrar al login limpia la sesión previa; aquí ya no hay una vigente que proteger.
    CookiesManager.clearAll();

    if (isExpiredVisit) {
      setWasSessionExpired(true);
      // Se conserva `redirect`: el aviso se limpia de la URL, pero el login vuelve a la pantalla de origen.
      const cleanQuery = typeof redirect === 'string' ? { redirect } : {};
      void router.replace({ pathname: router.pathname, query: cleanQuery }, undefined, {
        shallow: true,
      });
    }
  }, [router]);

  const handleSubmit = (values: LoginPayload) => {
    setErrorMessage(null);
    setWasSessionExpired(false);

    executeLogin(values, {
      onSuccess: (data) => {
        CookiesManager.setSession(data.access_token, data.user.name);
        void router.push(
          resolveSafeRedirect(router.query.redirect) ?? routesPrivate.patients.index,
        );
      },
      onError: (error: Error) => {
        setErrorMessage(error.message || t(TEXT.AUTH.LOGIN.GENERIC_ERROR));
      },
    });
  };

  return { handleSubmit, isPending, errorMessage, wasSessionExpired, loginValidationSchema };
}
