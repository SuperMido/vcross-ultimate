use std::sync::atomic::{AtomicBool, AtomicI32, Ordering};
use std::sync::OnceLock;
use std::thread;
use tauri::{AppHandle, Emitter};
use windows::Win32::Foundation::{LPARAM, LRESULT, WPARAM};
use windows::Win32::UI::Input::KeyboardAndMouse::GetAsyncKeyState;
use windows::Win32::UI::WindowsAndMessaging::{
    CallNextHookEx, DispatchMessageW, GetMessageW, SetWindowsHookExW, HC_ACTION,
    KBDLLHOOKSTRUCT, MSG, WH_KEYBOARD_LL, WM_KEYDOWN, WM_SYSKEYDOWN,
};

// VK codes for modifier keys
const VK_SHIFT: i32 = 0x10;
const VK_CONTROL: i32 = 0x11;
const VK_MENU: i32 = 0x12; // Alt

// Global state shared with the C-style hook callback
static TARGET_VK: AtomicI32 = AtomicI32::new(-1);
static NEED_CTRL: AtomicBool = AtomicBool::new(false);
static NEED_ALT: AtomicBool = AtomicBool::new(false);
static NEED_SHIFT: AtomicBool = AtomicBool::new(false);
static HOOK_APP: OnceLock<AppHandle> = OnceLock::new();

unsafe extern "system" fn keyboard_hook(code: i32, w_param: WPARAM, l_param: LPARAM) -> LRESULT {
    if code == HC_ACTION as i32 {
        let msg_type = w_param.0 as u32;
        if msg_type == WM_KEYDOWN || msg_type == WM_SYSKEYDOWN {
            let kb = &*(l_param.0 as *const KBDLLHOOKSTRUCT);
            let target = TARGET_VK.load(Ordering::Relaxed);
            if target >= 0 && kb.vkCode as i32 == target {
                // Check that required modifier keys are currently held
                let ctrl_ok = !NEED_CTRL.load(Ordering::Relaxed)
                    || (GetAsyncKeyState(VK_CONTROL) as u16 & 0x8000) != 0;
                let alt_ok = !NEED_ALT.load(Ordering::Relaxed)
                    || (GetAsyncKeyState(VK_MENU) as u16 & 0x8000) != 0;
                let shift_ok = !NEED_SHIFT.load(Ordering::Relaxed)
                    || (GetAsyncKeyState(VK_SHIFT) as u16 & 0x8000) != 0;

                if ctrl_ok && alt_ok && shift_ok {
                    if let Some(app) = HOOK_APP.get() {
                        let _ = app.emit("key-pressed", ());
                    }
                }
            }
        }
    }
    CallNextHookEx(None, code, w_param, l_param)
}

fn key_name_to_vk(key: &str) -> Option<i32> {
    match key.to_uppercase().as_str() {
        "A" => Some(0x41), "B" => Some(0x42), "C" => Some(0x43), "D" => Some(0x44),
        "E" => Some(0x45), "F" => Some(0x46), "G" => Some(0x47), "H" => Some(0x48),
        "I" => Some(0x49), "J" => Some(0x4A), "K" => Some(0x4B), "L" => Some(0x4C),
        "M" => Some(0x4D), "N" => Some(0x4E), "O" => Some(0x4F), "P" => Some(0x50),
        "Q" => Some(0x51), "R" => Some(0x52), "S" => Some(0x53), "T" => Some(0x54),
        "U" => Some(0x55), "V" => Some(0x56), "W" => Some(0x57), "X" => Some(0x58),
        "Y" => Some(0x59), "Z" => Some(0x5A),
        "0" => Some(0x30), "1" => Some(0x31), "2" => Some(0x32), "3" => Some(0x33),
        "4" => Some(0x34), "5" => Some(0x35), "6" => Some(0x36), "7" => Some(0x37),
        "8" => Some(0x38), "9" => Some(0x39),
        "F1"  => Some(0x70), "F2"  => Some(0x71), "F3"  => Some(0x72), "F4"  => Some(0x73),
        "F5"  => Some(0x74), "F6"  => Some(0x75), "F7"  => Some(0x76), "F8"  => Some(0x77),
        "F9"  => Some(0x78), "F10" => Some(0x79), "F11" => Some(0x7A), "F12" => Some(0x7B),
        "SPACE" => Some(0x20),
        _ => None,
    }
}

#[tauri::command]
fn start_key_listener(key: String) {
    // Parse "ALT+Z", "CTRL+SHIFT+F", "Z", etc.
    let mut need_ctrl = false;
    let mut need_alt = false;
    let mut need_shift = false;
    let mut vk: Option<i32> = None;

    for part in key.split('+') {
        match part.trim().to_uppercase().as_str() {
            "CTRL" | "CONTROL" => need_ctrl = true,
            "ALT" => need_alt = true,
            "SHIFT" => need_shift = true,
            other => vk = key_name_to_vk(other),
        }
    }

    if let Some(vk_code) = vk {
        NEED_CTRL.store(need_ctrl, Ordering::Relaxed);
        NEED_ALT.store(need_alt, Ordering::Relaxed);
        NEED_SHIFT.store(need_shift, Ordering::Relaxed);
        TARGET_VK.store(vk_code, Ordering::Relaxed);
    }
}

#[tauri::command]
fn stop_key_listener() {
    TARGET_VK.store(-1, Ordering::Relaxed);
    NEED_CTRL.store(false, Ordering::Relaxed);
    NEED_ALT.store(false, Ordering::Relaxed);
    NEED_SHIFT.store(false, Ordering::Relaxed);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .invoke_handler(tauri::generate_handler![start_key_listener, stop_key_listener])
        .setup(|app| {
            // Store app handle so the hook callback can emit events
            HOOK_APP.set(app.handle().clone()).ok();

            // Install a low-level keyboard hook in a dedicated thread.
            // WH_KEYBOARD_LL is called by Windows for every keypress system-wide,
            // regardless of which application has focus — including fullscreen games.
            thread::spawn(|| unsafe {
                let _hook = SetWindowsHookExW(WH_KEYBOARD_LL, Some(keyboard_hook), None, 0)
                    .expect("Failed to install WH_KEYBOARD_LL keyboard hook");

                // A message loop is required to keep the hook alive and receive events.
                let mut msg = MSG::default();
                while GetMessageW(&mut msg, None, 0, 0).as_bool() {
                    DispatchMessageW(&msg);
                }
            });

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
