import { Cost } from '@/types';

const COST_ATTACHMENTS_BUCKET = 'expenses';
const PUBLIC_BUCKET_MARKER = `/storage/v1/object/public/${COST_ATTACHMENTS_BUCKET}/`;
const SIGNED_BUCKET_MARKER = `/storage/v1/object/sign/${COST_ATTACHMENTS_BUCKET}/`;

type BrowserSupabaseClient = {
  storage: {
    from: (bucket: string) => {
      createSignedUrl: (path: string, expiresIn: number) => Promise<{
        data: { signedUrl: string } | null;
        error: { message?: string } | null;
      }>;
    };
  };
};

export function getCostStoragePath(fileUrl?: string | null) {
  if (!fileUrl) {
    return null;
  }

  const normalizedUrl = fileUrl.split('?')[0];

  if (normalizedUrl.includes(PUBLIC_BUCKET_MARKER)) {
    return decodeURIComponent(normalizedUrl.split(PUBLIC_BUCKET_MARKER)[1] || '');
  }

  if (normalizedUrl.includes(SIGNED_BUCKET_MARKER)) {
    return decodeURIComponent(normalizedUrl.split(SIGNED_BUCKET_MARKER)[1] || '');
  }

  return null;
}

export async function createSignedCostUrlMap(
  supabase: BrowserSupabaseClient,
  costs: Cost[],
  expiresIn = 60 * 60
) {
  const entries = await Promise.all(
    costs.map(async (cost) => {
      if (!cost.file_url) {
        return [cost.id, null, null] as const;
      }

      const storagePath = getCostStoragePath(cost.file_url);
      if (!storagePath) {
        return [cost.id, null, 'No se pudo resolver la ruta del archivo.'] as const;
      }

      const { data, error } = await supabase
        .storage
        .from(COST_ATTACHMENTS_BUCKET)
        .createSignedUrl(storagePath, expiresIn);

      if (error || !data?.signedUrl) {
        return [cost.id, null, error?.message || 'No se pudo generar el enlace firmado.'] as const;
      }

      return [cost.id, data.signedUrl, null] as const;
    })
  );

  return entries.reduce<{
    signedUrls: Record<string, string | null>;
    errors: Record<string, string>;
  }>((acc, [costId, signedUrl, error]) => {
    acc.signedUrls[costId] = signedUrl;

    if (error) {
      acc.errors[costId] = error;
    }

    return acc;
  }, { signedUrls: {}, errors: {} });
}
