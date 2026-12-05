/**
 * ⏸️ Flag centralizzati stato pubblicazioni Social Studio (/social)
 *
 * Sospensione temporanea e 100% reversibile delle pubblicazioni riguardanti
 * le sistemazioni / alloggi (V1, V2, V3, LM1), mantenendo pienamente attivi
 * il Ristorante di Flower Power Village (R1) e tutta Flower Power Pizza (P1, P2, P3, DS).
 */
export const PAUSE_ACCOMMODATION_PUBLISHING = true;

export const PAUSED_ACCOMMODATION_MODES = new Set<string>(['V1', 'V2', 'V3', 'LM1']);

export function isAccommodationModePaused(
  mode?: string | null,
  pauseAccommodations: boolean = PAUSE_ACCOMMODATION_PUBLISHING
): boolean {
  if (!pauseAccommodations || !mode) return false;
  return PAUSED_ACCOMMODATION_MODES.has(String(mode).toUpperCase());
}
