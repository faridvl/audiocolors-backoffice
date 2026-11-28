import React from 'react';
import { Clock, Lock } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { SessionAlert, SessionAlertTone } from '@/components/common/session-alert/session-alert';
import { SessionPhase, useSessionExpiry } from '@/hooks/use-session-expiry';
import { formatCountdown } from '@/shared/auth/session-timing';
import { TEXT } from '@/static/texts/i18n';

/** Aviso de cierre próximo y bloqueo por sesión expirada; solo se monta en páginas privadas. */
export const SessionExpiryDialogs: React.FC = () => {
  const { t } = useTranslation();
  const session = useSessionExpiry();

  if (session.phase === SessionPhase.EXPIRED) {
    return (
      <SessionAlert
        key={session.phase}
        tone={SessionAlertTone.DANGER}
        icon={Lock}
        title={t(TEXT.AUTH.SESSION.EXPIRED.TITLE)}
        message={t(TEXT.AUTH.SESSION.EXPIRED.MESSAGE)}
        primaryLabel={t(TEXT.AUTH.SESSION.EXPIRED.LOGIN)}
        onPrimary={session.handleGoToLogin}
      />
    );
  }

  if (session.phase === SessionPhase.WARNING) {
    const countdown = formatCountdown(session.remainingMs);
    return (
      <SessionAlert
        key={session.phase}
        tone={SessionAlertTone.BRAND}
        icon={Clock}
        title={t(TEXT.AUTH.SESSION.WARNING.TITLE)}
        message={t(TEXT.AUTH.SESSION.WARNING.MESSAGE)}
        highlight={countdown}
        highlightLabel={t(TEXT.AUTH.SESSION.WARNING.TIME_LABEL)}
        errorMessage={
          session.hasKeepAliveError ? t(TEXT.AUTH.SESSION.WARNING.NETWORK_ERROR) : undefined
        }
        primaryLabel={t(TEXT.AUTH.SESSION.WARNING.KEEP)}
        onPrimary={() => void session.handleKeepAlive()}
        isPrimaryLoading={session.isKeepingAlive}
        secondaryLabel={t(TEXT.AUTH.SESSION.WARNING.LOGOUT)}
        onSecondary={session.handleLogout}
      />
    );
  }

  return null;
};
