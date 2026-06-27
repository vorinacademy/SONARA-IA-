import { getApiUrl } from './apiUrl';
import type { MeetingDetail } from '../types';

/**
 * Carrega todas as transcrições salvas no backend.
 */
export async function loadLibrary(): Promise<MeetingDetail[]> {
  const response = await fetch(getApiUrl('/api/transcriptions'));
  if (!response.ok) {
    throw new Error(`Falha ao carregar biblioteca: Código ${response.status}`);
  }
  return response.json();
}

/**
 * Salva uma nova transcrição (ou atualiza uma existente) no backend.
 */
export async function saveLibrary(item: MeetingDetail): Promise<void> {
  const response = await fetch(getApiUrl('/api/transcriptions'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(item),
  });
  if (!response.ok) {
    throw new Error(`Falha ao salvar transcrição: Código ${response.status}`);
  }
}

/**
 * Deleta uma transcrição pelo ID.
 */
export async function deleteItem(id: string): Promise<void> {
  const response = await fetch(getApiUrl(`/api/transcriptions/${id}`), {
    method: 'DELETE',
  });
  if (!response.ok) {
    throw new Error(`Falha ao excluir transcrição: Código ${response.status}`);
  }
}

/**
 * Atualiza dados parciais de uma transcrição existente.
 */
export async function updateItem(id: string, updates: Partial<MeetingDetail>): Promise<MeetingDetail> {
  const response = await fetch(getApiUrl(`/api/transcriptions/${id}`), {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(updates),
  });
  if (!response.ok) {
    throw new Error(`Falha ao atualizar transcrição: Código ${response.status}`);
  }
  const result = await response.json();
  return result.item;
}

/**
 * Alterna ou define o status de favorito para uma transcrição.
 */
export async function favoriteItem(id: string, favorite?: boolean): Promise<boolean> {
  const response = await fetch(getApiUrl(`/api/transcriptions/${id}/favorite`), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ favorite }),
  });
  if (!response.ok) {
    throw new Error(`Falha ao favoritar transcrição: Código ${response.status}`);
  }
  const result = await response.json();
  return result.favorite;
}
