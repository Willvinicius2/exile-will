<template>
  <button
    v-if="state"
    :class="[$style.button, { [$style.ready]: state.action === install }]"
    :disabled="!state.action"
    :title="state.title"
    @click="state.action?.()"
  >
    <i class="fas" :class="state.icon" /> {{ state.text }}
  </button>
</template>

<script setup lang="ts">
import { computed, shallowRef } from "vue";
import { useI18n } from "vue-i18n";
import { Host } from "@/web/background/IPC";
import { RELEASES_URL } from "@/web/app";

/** Without `always` it only appears when there is something to install. */
const props = defineProps<{ always?: boolean }>();
const { t } = useI18n();

const isInstalling = shallowRef(false);

function check() {
  Host.sendEvent({
    name: "CLIENT->MAIN::user-action",
    payload: { action: "check-for-update" },
  });
}
function install() {
  isInstalling.value = true;
  Host.sendEvent({
    name: "CLIENT->MAIN::user-action",
    payload: { action: "update-and-restart" },
  });
}
function openDownloads() {
  window.open(RELEASES_URL);
}

const state = computed<{
  text: string;
  icon: string;
  title?: string;
  action?: () => void;
} | null>(() => {
  const info = Host.updateInfo.value;
  if (isInstalling.value) {
    return { text: t("updates.installing"), icon: "fa-circle-notch fa-spin" };
  }
  switch (info.state) {
    case "update-downloaded":
      return {
        text: t("updates.update_to", [info.version]),
        icon: "fa-download",
        title: t("updates.update_hint"),
        action: install,
      };
    case "update-available":
      return info.noDownloadReason
        ? {
            text: t("updates.update_to", [info.version]),
            icon: "fa-external-link-alt",
            title: t("updates.download_manually"),
            action: openDownloads,
          }
        : { text: t("updates.downloading"), icon: "fa-circle-notch fa-spin" };
  }
  if (!props.always) return null;
  switch (info.state) {
    case "checking-for-update":
      return { text: t("updates.checking"), icon: "fa-circle-notch fa-spin" };
    case "update-not-available":
      return {
        text: t("updates.latest"),
        icon: "fa-check",
        title: t("updates.check_now"),
        action: check,
      };
    case "error":
      return {
        text: t("updates.error"),
        icon: "fa-redo",
        title: t("updates.check_now"),
        action: check,
      };
    default:
      return {
        text: t("updates.check_now"),
        icon: "fa-sync-alt",
        action: check,
      };
  }
});
</script>

<style lang="postcss" module>
.button {
  @apply whitespace-nowrap rounded-full px-3 py-1 text-sm;
  color: #d8c7f5;
  background: rgba(168, 85, 247, 0.14);

  &:not(:disabled):hover {
    background: rgba(168, 85, 247, 0.32);
    color: #fff;
  }
}

.ready,
.ready:not(:disabled):hover {
  font-weight: 600;
  color: #052e16;
  background: #4ade80;
}

.ready:hover {
  filter: brightness(1.1);
}
</style>
