import React, { useRef } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Button, ButtonVariant } from '@/components/common/button/button';
import { Typography, TypographyVariant } from '@/components/common/typography/typography';
import { useFocusTrap } from '@/hooks/use-focus-trap';
import { tailwind } from '@/utils/tailwind-utils';

export enum SessionAlertTone {
  BRAND = 'BRAND',
  DANGER = 'DANGER',
}

const TONE_CIRCLE_STYLES: Record<SessionAlertTone, string> = {
  [SessionAlertTone.BRAND]: 'bg-brand/10 text-brand-700',
  [SessionAlertTone.DANGER]: 'bg-danger/10 text-danger',
};

const ALERT_BUTTON_CLASSES = 'min-h-[3.25rem] w-full text-base';

interface SessionAlertProps {
  tone: SessionAlertTone;
  icon: LucideIcon;
  title: string;
  message: string;
  /** Cifra destacada bajo el mensaje (la cuenta regresiva). */
  highlight?: string;
  primaryLabel: string;
  onPrimary: () => void;
  isPrimaryLoading?: boolean;
  secondaryLabel?: string;
  onSecondary?: () => void;
}

/**
 * Alerta grande y centrada que bloquea la pantalla: sin Escape, sin cerrar al tocar el fondo y
 * sin X. En el celular ocupa casi todo el ancho y sube desde abajo.
 */
export const SessionAlert: React.FC<SessionAlertProps> = ({
  tone,
  icon: Icon,
  title,
  message,
  highlight,
  primaryLabel,
  onPrimary,
  isPrimaryLoading = false,
  secondaryLabel,
  onSecondary,
}) => {
  const cardRef = useRef<HTMLDivElement>(null);
  useFocusTrap(cardRef);

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-[70] flex items-end justify-center bg-black/70 p-4 sm:items-center"
    >
      <div
        ref={cardRef}
        className="flex w-full max-w-3xl flex-col items-center justify-center rounded-[1.75rem] bg-white p-8 text-center shadow-xl sm:min-h-[27.5rem] sm:px-14 sm:py-[4.5rem]"
      >
        <span
          className={tailwind(
            'flex h-20 w-20 items-center justify-center rounded-full sm:h-24 sm:w-24',
            TONE_CIRCLE_STYLES[tone],
          )}
        >
          <Icon className="h-10 w-10 sm:h-12 sm:w-12" aria-hidden />
        </span>
        <Typography variant={TypographyVariant.HEADER} as="h2" className="mt-6">
          {title}
        </Typography>
        <Typography variant={TypographyVariant.LEAD} className="mt-3 max-w-[27.5rem]">
          {message}
        </Typography>
        {highlight && (
          <Typography variant={TypographyVariant.COUNTDOWN} className="mt-4" as="p">
            {highlight}
          </Typography>
        )}
        <div className="mt-8 flex w-full max-w-[27.5rem] flex-col gap-3">
          <Button
            variant={ButtonVariant.PRIMARY}
            onClick={onPrimary}
            isLoading={isPrimaryLoading}
            className={ALERT_BUTTON_CLASSES}
          >
            {primaryLabel}
          </Button>
          {secondaryLabel && onSecondary && (
            <Button
              variant={ButtonVariant.SECONDARY}
              onClick={onSecondary}
              disabled={isPrimaryLoading}
              className={ALERT_BUTTON_CLASSES}
            >
              {secondaryLabel}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};
