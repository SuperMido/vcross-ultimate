import { check, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";

export interface UpdateInfo {
  available: boolean;
  version?: string;
  notes?: string | null;
  install: () => Promise<void>;
}

export async function checkForUpdate(): Promise<UpdateInfo> {
  let update: Update | null;
  try {
    update = await check();
  } catch {
    return { available: false, install: async () => {} };
  }
  if (!update) return { available: false, install: async () => {} };

  return {
    available: true,
    version: update.version,
    notes: update.body,
    install: async () => {
      await update!.downloadAndInstall();
      await relaunch();
    },
  };
}
