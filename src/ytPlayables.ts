import { LevelId } from './types/racing';

export interface YTGameSDK {
  IN_PLAYABLES_ENV?: boolean;
  game: {
    firstFrameReady: () => void;
    gameReady: () => void;
    loadData: () => Promise<string>;
    saveData: (data: string) => Promise<void>;
  };
  system: {
    isAudioEnabled: () => boolean;
    onAudioEnabledChange: (cb: (isAudioEnabled: boolean) => void) => () => void;
    onPause: (cb: () => void) => () => void;
    onResume: (cb: () => void) => () => void;
  };
  engagement: {
    sendScore: (score: { value: number }) => Promise<void>;
  };
  ads: {
    requestInterstitialAd: () => Promise<void>;
    requestRewardedAd: (rewardId?: string) => Promise<void>;
  };
}

declare global {
  interface Window {
    ytgame?: YTGameSDK;
  }
  const ytgame: YTGameSDK | undefined;
}

export const inPlayables: boolean =
  typeof window !== 'undefined' &&
  typeof window.ytgame !== 'undefined' &&
  Boolean(window.ytgame.IN_PLAYABLES_ENV);

function getSdk(): YTGameSDK | undefined {
  if (typeof window === 'undefined') return undefined;
  return window.ytgame ?? (typeof ytgame !== 'undefined' ? ytgame : undefined);
}

export interface PlayablesSaveData {
  unlockedLevels: LevelId[];
  coins: number;
  bestScore: number;
}

export const DEFAULT_SAVE_DATA: PlayablesSaveData = {
  unlockedLevels: [1],
  coins: 0,
  bestScore: 0,
};

const LOCAL_STORAGE_KEY = 'velocity_drift_pro_save_v1';

let firstFrameSent = false;
let gameReadySent = false;

export function notifyFirstFrameReady(): void {
  if (firstFrameSent) return;
  firstFrameSent = true;
  if (!inPlayables) return;
  try {
    getSdk()?.game?.firstFrameReady();
  } catch {
    // Graceful no-op outside Playables runtime
  }
}

export function notifyGameReady(): void {
  if (gameReadySent) return;
  gameReadySent = true;
  if (!inPlayables) return;
  try {
    getSdk()?.game?.gameReady();
  } catch {
    // Graceful no-op outside Playables runtime
  }
}

export function isSystemAudioEnabled(): boolean {
  if (!inPlayables) return true;
  try {
    return getSdk()?.system?.isAudioEnabled() ?? true;
  } catch {
    return true;
  }
}

export function subscribeAudioEnabledChange(cb: (enabled: boolean) => void): () => void {
  if (!inPlayables) return () => {};
  try {
    const unsub = getSdk()?.system?.onAudioEnabledChange(cb);
    return typeof unsub === 'function' ? unsub : () => {};
  } catch {
    return () => {};
  }
}

export function subscribePauseResume(
  onPause: () => void,
  onResume: () => void
): () => void {
  if (!inPlayables) return () => {};
  let unsubPause: (() => void) | undefined;
  let unsubResume: (() => void) | undefined;
  try {
    const sdk = getSdk();
    unsubPause = sdk?.system?.onPause(onPause);
    unsubResume = sdk?.system?.onResume(onResume);
  } catch {
    // Graceful fallback
  }
  return () => {
    try {
      if (typeof unsubPause === 'function') unsubPause();
      if (typeof unsubResume === 'function') unsubResume();
    } catch {
      // Ignore cleanup errors
    }
  };
}

function sanitizeSaveData(raw: unknown): PlayablesSaveData {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_SAVE_DATA };
  const obj = raw as Partial<PlayablesSaveData>;
  const levels: LevelId[] = Array.isArray(obj.unlockedLevels)
    ? Array.from(
        new Set(
          obj.unlockedLevels.filter((n): n is LevelId => n === 1 || n === 2 || n === 3)
        )
      )
    : [1];
  if (!levels.includes(1)) levels.unshift(1);
  levels.sort((a, b) => a - b);

  return {
    unlockedLevels: levels,
    coins:
      typeof obj.coins === 'number' && Number.isFinite(obj.coins)
        ? Math.max(0, Math.floor(obj.coins))
        : 0,
    bestScore:
      typeof obj.bestScore === 'number' && Number.isFinite(obj.bestScore)
        ? Math.max(0, Math.floor(obj.bestScore))
        : 0,
  };
}

export async function loadCloudSaveData(): Promise<PlayablesSaveData> {
  if (inPlayables) {
    try {
      const sdk = getSdk();
      const jsonStr = await sdk?.game?.loadData();
      if (jsonStr && jsonStr.trim().length > 0) {
        return sanitizeSaveData(JSON.parse(jsonStr));
      }
      return { ...DEFAULT_SAVE_DATA };
    } catch {
      return { ...DEFAULT_SAVE_DATA };
    }
  }

  // Regular browser fallback using localStorage
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SAVE_DATA };
    return sanitizeSaveData(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_SAVE_DATA };
  }
}

export async function saveCloudData(data: PlayablesSaveData): Promise<void> {
  const payload = JSON.stringify(sanitizeSaveData(data));
  // Keep data strictly under 3 MiB Playables limit
  if (payload.length > 2.5 * 1024 * 1024) return;

  if (inPlayables) {
    try {
      await getSdk()?.game?.saveData(payload);
    } catch {
      // Graceful fallback
    }
    return;
  }

  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, payload);
  } catch {
    // Ignore storage quota errors
  }
}

export async function sendHighScore(bestScore: number): Promise<void> {
  const value = Math.max(0, Math.floor(bestScore));
  if (!inPlayables) return;
  try {
    await getSdk()?.engagement?.sendScore({ value });
  } catch {
    // Graceful no-op
  }
}

export async function requestInterstitialAdSafe(): Promise<void> {
  if (!inPlayables) return;
  try {
    await getSdk()?.ads?.requestInterstitialAd();
  } catch {
    // Ad skipped/unavailable; never block game flow
  }
}

export async function requestRewardedAdSafe(
  rewardId = 'double_coins_reward',
  onAdComplete?: () => void
): Promise<boolean> {
  if (!inPlayables) {
    // Local browser fallback for testing the 2x Coins UX outside YouTube Playables
    onAdComplete?.();
    return true;
  }
  try {
    const sdk = getSdk();
    if (!sdk?.ads?.requestRewardedAd) return false;
    return await sdk.ads.requestRewardedAd(rewardId).then(
      () => {
        onAdComplete?.();
        return true;
      },
      () => false
    );
  } catch {
    return false;
  }
}
