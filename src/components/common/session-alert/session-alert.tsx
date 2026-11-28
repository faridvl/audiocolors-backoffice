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
// Título propio de la alerta: más grande que el HEADER global, que se comparte con otras pantallas.
const ALERT_TITLE_CLASSES = 'mt-5 md:text-[1.625rem] md:leading-8';

interface SessionAlertProps {
  tone: SessionAlertTone;
  icon: LucideIcon;
  title: string;
  message: string;
  /** Cifra destacada bajo el mensaje (la cuenta regresiva). */
  highlight?: string;
  /** Etiqueta pequeña sobre la cifra destacada. */
  highlightLabel?: string;
  /** Error del último intento (p. ej. sin conexión); se anuncia a lectores de pantalla. */
  errorMessage?: string;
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
  highlightLabel,
  errorMessage,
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
      className="fixed inset-0 z-[70] flex items-end justify-center bg-black/70 p-4 backdrop-blur-md sm:items-center"
    >
      <div
        ref={cardRef}
        className="flex w-full max-w-3xl flex-col items-center justify-center max-h-full overflow-y-auto rounded-[1.75rem] bg-white p-6 text-center shadow-xl sm:px-14 sm:py-10"
      >
        <span
          className={tailwind(
            'flex h-20 w-20 items-center justify-center rounded-full sm:h-24 sm:w-24',
            TONE_CIRCLE_STYLES[tone],
          )}
        >
          <Icon className="h-10 w-10 sm:h-12 sm:w-12" aria-hidden />
        </span>
        <Typography variant={TypographyVariant.HEADER} as="h2" className={ALERT_TITLE_CLASSES}>
          {title}
        </Typography>
        <Typography variant={TypographyVariant.LEAD} className="mt-3 max-w-[27.5rem]">
          {message}
        </Typography>
        {highlight && (
          <div className="mt-4 flex flex-col items-center gap-1">
            {highlightLabel && (
              <Typography variant={TypographyVariant.BODY} as="p" className="text-sm text-ink-500">
                {highlightLabel}
              </Typography>
            )}
            <Typography variant={TypographyVariant.COUNTDOWN} as="p">
              {highlight}
            </Typography>
          </div>
        )}
        {errorMessage && (
          <div role="alert" className="mt-3">
            <Typography variant={TypographyVariant.ERROR} as="p">
              {errorMessage}
            </Typography>
          </div>
        )}
        <div className="mt-6 flex w-full max-w-[27.5rem] flex-col gap-3">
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
