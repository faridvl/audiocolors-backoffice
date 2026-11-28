import { useTranslation } from 'react-i18next';
import { useApiMutation } from '@/shared/api/mutations/use-api-mutation';
import {
  fetchWithSession,
  NetworkError,
  SessionExpiredError,
} from '@/shared/api/api-service-client';
import { env } from '@/shared/api/config';
import { TEXT } from '@/static/texts/i18n';
import { Tenant } from '@/types/tenant/tenant';

interface UploadTenantLogoMessages {
  uploadError: string;
  networkError: string;
  sessionExpired: string;
}

/**
 * Va por `fetchWithSession` y no por ApiServiceClient: con FormData el navegador debe fijar el
 * Content-Type con su propio boundary multipart, pero la sesión se maneja igual que en el resto.
 */
async function uploadTenantLogo(file: File, messages: UploadTenantLogoMessages): Promise<Tenant> {
  const formData = new FormData();
  formData.append('file', file, file.name);

  let response: Response;

  try {
    response = await fetchWithSession(`${env.API.IDENTITY_URL}/tenants/current/logo`, {
      method: 'POST',
      body: formData,
    });
  } catch (error) {
    if (error instanceof SessionExpiredError) throw new Error(messages.sessionExpired);
    if (error instanceof NetworkError) throw new Error(messages.networkError);
    throw error;
  }

  if (!response.ok) {
    let message = messages.uploadError;

    try {
      const parsed = (await response.json()) as { message?: string | string[] };
      if (parsed.message) {
        message = Array.isArray(parsed.message) ? parsed.message.join('. ') : parsed.message;
      }
    } catch {
      // Cuerpo no-JSON (por ejemplo un 500 de infraestructura): se deja el
      // mensaje genérico en vez de mostrar HTML crudo.
    }

    throw new Error(message);
  }

  return (await response.json()) as Tenant;
}

export function useUploadTenantLogoMutation() {
  const { t } = useTranslation();
  const { mutate: executeUploadTenantLogo, isPending } = useApiMutation<Tenant, File>({
    mutationKey: ['uploadTenantLogo'],
    mutationFn: (file) =>
      uploadTenantLogo(file, {
        uploadError: t(TEXT.SETTINGS.CLINIC.LOGO.ERROR_UPLOAD),
        networkError: t(TEXT.SETTINGS.CLINIC.LOGO.ERROR_NETWORK),
        sessionExpired: t(TEXT.SETTINGS.CLINIC.LOGO.ERROR_SESSION_EXPIRED),
      }),
  });

  return { executeUploadTenantLogo, isPending };
}
