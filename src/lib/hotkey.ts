import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

let unlisten: UnlistenFn | null = null;

export async function startKeyListener(key: string, onPress: () => void) {
  await stopKeyListener();
  // Tell Rust which key to watch
  await invoke("start_key_listener", { key: key.toUpperCase() });
  // Listen for key-pressed events from Rust
  unlisten = await listen<string>("key-pressed", () => {
    onPress();
  });
}

export async function stopKeyListener() {
  if (unlisten) {
    unlisten();
    unlisten = null;
  }
  await invoke("stop_key_listener");
}
