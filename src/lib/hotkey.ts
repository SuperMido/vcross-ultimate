import { register, unregister, isRegistered } from "@tauri-apps/plugin-global-shortcut";

const Z_KEY = "Z";

export async function startZListener(onPress: () => void) {
  if (await isRegistered(Z_KEY)) await unregister(Z_KEY);
  await register(Z_KEY, (event) => {
    if (event.state === "Pressed") onPress();
  });
}

export async function stopZListener() {
  if (await isRegistered(Z_KEY)) await unregister(Z_KEY);
}
