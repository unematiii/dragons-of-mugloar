import { onBeforeUnmount, ref, watch } from 'vue';
import type { Ref } from 'vue';

import type { GameUpdateEvent } from '@mugloar/contracts';

import type { GameApiClient } from '@/api/client.js';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function parseUpdateEvent(event: Event): GameUpdateEvent | null {
  if (!(event instanceof MessageEvent) || typeof event.data !== 'string') return null;

  try {
    const payload: unknown = JSON.parse(event.data);
    if (!isRecord(payload) || typeof payload['type'] !== 'string') return null;

    switch (payload['type']) {
      case 'action':
      case 'status':
      case 'autoplay-stopped':
        return payload as unknown as GameUpdateEvent;
      default:
        return null;
    }
  } catch {
    return null;
  }
}

interface GameEventsOptions {
  readonly api: GameApiClient;
  readonly selectedGameId: Readonly<Ref<string | null>>;
  readonly sessionReady: Readonly<Ref<boolean>>;
  readonly actionInProgress: Readonly<Ref<boolean>>;
  readonly refreshGame: (gameId: string) => Promise<void>;
  readonly onAutoplayStop: (message: string) => void;
}

export function useGameEvents({
  api,
  selectedGameId,
  sessionReady,
  actionInProgress,
  refreshGame,
  onAutoplayStop,
}: GameEventsOptions) {
  const connectionError = ref('');
  let eventStream: EventSource | null = null;

  watch([selectedGameId, sessionReady], ([gameId, isSessionReady]) => {
    eventStream?.close();
    connectionError.value = '';
    eventStream =
      !isSessionReady || gameId === null ? null : new EventSource(api.getEventsUrl(gameId));
    eventStream?.addEventListener('update', (event) => {
      const update = parseUpdateEvent(event);
      if (update === null) return;

      if (update.type === 'autoplay-stopped') {
        if (gameId === selectedGameId.value) onAutoplayStop(update.message);

        return;
      }

      if (gameId === null) return;

      if (actionInProgress.value) return;

      void refreshGame(gameId);
    });
    eventStream?.addEventListener('error', () => {
      connectionError.value = 'Reconnecting to game updates…';
    });
    eventStream?.addEventListener('open', () => {
      connectionError.value = '';
    });
  });

  onBeforeUnmount(() => eventStream?.close());

  return { connectionError };
}
