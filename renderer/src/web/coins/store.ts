import { computed, shallowRef } from "vue";
import {
  fetchHud,
  fetchNewest,
  isStale,
  refreshText,
  setAlerts,
  type Hud,
} from "./monitor";

const MESSAGE_MS = 6000;

/** the last answer, `shown` stays behind it until the player asks */
const latest = shallowRef<Hud | null>(null);
const shown = shallowRef<Hud | null>(null);
const failed = shallowRef(false);
const refreshing = shallowRef(false);
const message = shallowRef("");
let messageTimer: ReturnType<typeof setTimeout> | undefined;

function say(text: string) {
  message.value = text;
  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => {
    message.value = "";
  }, MESSAGE_MS);
}

/** Inside of the same hour there is no new price, only what the player did. */
export function shouldShow(
  next: Hud,
  current: Hud | null,
  auto: boolean,
): boolean {
  return auto || current?.hora == null || current.hora === next.hora;
}

/** There is one monitor, so the panel and the configurator share its answer. */
export function useCoins() {
  async function poll(auto: boolean) {
    try {
      const hud = await fetchHud();
      // an answer that left before the player asked must not undo it
      if (refreshing.value) return;
      latest.value = hud;
      if (shouldShow(hud, shown.value, auto)) shown.value = hud;
      failed.value = false;
    } catch {
      failed.value = true;
    }
  }

  async function refresh() {
    if (refreshing.value) return;
    refreshing.value = true;
    const before = shown.value?.hora ?? null;
    try {
      const hud = await fetchNewest();
      latest.value = shown.value = hud;
      failed.value = false;
      say(refreshText(before, hud));
    } catch {
      say("O monitor de moedas não respondeu");
    } finally {
      refreshing.value = false;
    }
  }

  async function changeAlerts(on: boolean) {
    await setAlerts(on).catch(() => {
      say("O monitor de moedas não respondeu");
    });
    await poll(false);
  }

  return {
    hud: shown,
    failed,
    refreshing,
    message,
    alerts: computed(() => latest.value?.avisar ?? true),
    hasNewer: computed(
      () =>
        shown.value != null &&
        latest.value?.hora != null &&
        latest.value.hora !== shown.value.hora,
    ),
    stale: computed(
      () => shown.value != null && isStale(shown.value, latest.value?.agora),
    ),
    poll,
    refresh,
    changeAlerts,
  };
}
