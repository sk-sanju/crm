import { DOWNLOAD_BASE_URL } from '@/config/serverApiConfig';
import { apiClient } from '@/request/apiClient';
import errorHandler from '@/request/errorHandler';

export async function downloadPdfDocument(entity: string, id: string): Promise<void> {
  const cleanEntity = String(entity || '').trim().toLowerCase();
  const cleanId = String(id || '').trim();
  if (!cleanEntity || !cleanId) return;

  const filename = `${cleanEntity}-${cleanId}.pdf`;
  try {
    const response = await apiClient.get(`${DOWNLOAD_BASE_URL}${cleanEntity}/${filename}`, {
      responseType: 'blob',
    });
    const blob =
      response.data instanceof Blob
        ? response.data
        : new Blob([response.data], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (error) {
    errorHandler(error);
  }
}
