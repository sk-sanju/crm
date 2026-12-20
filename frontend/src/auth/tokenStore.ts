let memoryAccessToken: string | null = null;
let onSessionInvalidated: (() => void) | null = null;
let onTokenRefreshed: (() => void) | null = null;
let inFlightRefresh: Promise<string | null> | null = null;

const AUTH_CHANNEL_NAME = 'xeno_auth_session';
let authChannel: BroadcastChannel | null = null;

if (typeof BroadcastChannel !== 'undefined') {
  try {
    authChannel = new BroadcastChannel(AUTH_CHANNEL_NAME);
    authChannel.onmessage = (event: MessageEvent) => {
      const payload = event?.data as { type?: string; token?: string | null } | undefined;
      if (!payload) return;
      if (payload.type === 'TOKEN_UPDATED') {
        memoryAccessToken = typeof payload.token === 'string' && payload.token ? payload.token : null;
        if (memoryAccessToken) {
          onTokenRefreshed?.();
        }
      } else if (payload.type === 'LOGGED_OUT') {
        memoryAccessToken = null;
        onSessionInvalidated?.();
      }
    };
  } catch {
    authChannel = null;
  }
}

export function getAccessToken(): string | null {
  return memoryAccessToken;
}

export function setAccessToken(token: string | null, broadcast = true): void {
  memoryAccessToken = typeof token === 'string' && token.length > 0 ? token : null;
  if (broadcast && authChannel) {
    try {
      authChannel.postMessage({ type: 'TOKEN_UPDATED', token: memoryAccessToken });
    } catch {
      // ignore broadcast errors in restricted contexts
    }
  }
}

export function clearAccessToken(broadcast = true): void {
  memoryAccessToken = null;
  if (broadcast && authChannel) {
    try {
      authChannel.postMessage({ type: 'LOGGED_OUT' });
    } catch {
      // ignore
    }
  }
}

export function purgeLegacyAuthStorage(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem('auth');
    window.localStorage.removeItem('isLogout');
  } catch {
    // ignore storage errors
  }
}

export function registerAuthCallbacks(handlers: {
  onInvalidated?: () => void;
  onRefreshed?: () => void;
}): void {
  onSessionInvalidated = handlers.onInvalidated ?? null;
  onTokenRefreshed = handlers.onRefreshed ?? null;
}

export function notifySessionInvalidated(): void {
  clearAccessToken(true);
  purgeLegacyAuthStorage();
  onSessionInvalidated?.();
}

export async function runSingleFlightRefresh(
  executor: () => Promise<string | null>
): Promise<string | null> {
  if (inFlightRefresh) {
    return inFlightRefresh;
  }

  const runWithCrossTabLock = async (): Promise<string | null> => {
    const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & {
      locks?: { request: (name: string, fn: () => Promise<string | null>) => Promise<string | null> };
    }) : undefined;
    if (nav?.locks?.request) {
      return nav.locks.request('xeno_auth_refresh', executor);
    }
    return executor();
  };

  inFlightRefresh = runWithCrossTabLock().finally(() => {
    inFlightRefresh = null;
  });
  return inFlightRefresh;
}
