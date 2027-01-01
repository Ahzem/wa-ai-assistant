#[cfg(windows)]
mod win32_tray {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use std::ptr;
    use std::sync::OnceLock;

    use windows_sys::Win32::Foundation::{HWND, LPARAM, LRESULT, POINT, WPARAM};
    use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows_sys::Win32::UI::Shell::{
        ShellExecuteW, Shell_NotifyIconW, NIF_ICON, NIF_MESSAGE, NIF_TIP, NIM_ADD, NIM_DELETE,
        NIM_MODIFY, NOTIFYICONDATAW,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        AppendMenuW, CreatePopupMenu, CreateWindowExW, DefWindowProcW, DestroyMenu, DestroyWindow,
        DispatchMessageW, GetCursorPos, GetMessageW, LoadIconW, PostQuitMessage, RegisterClassW,
        SetForegroundWindow, TrackPopupMenu, TranslateMessage, IDI_APPLICATION, MF_CHECKED,
        MF_SEPARATOR, MF_STRING, MF_UNCHECKED, MSG, TPM_BOTTOMALIGN, TPM_LEFTALIGN,
        TPM_RIGHTBUTTON, WM_COMMAND, WM_DESTROY, WM_RBUTTONUP, WM_USER, WNDCLASSW,
    };

    use crate::cdp::CdpState;
    use crate::logging::{log_info, logs_dir};

    const WM_TRAYICON: u32 = WM_USER + 101;
    const TRAY_ICON_ID: u32 = 1;

    const CMD_OPEN_WHATSAPP: usize = 1001;
    const CMD_TOGGLE_PAUSE: usize = 1002;
    const CMD_ENABLE_CDP: usize = 1003;
    const CMD_OPEN_LOGS: usize = 1004;
    const CMD_QUIT: usize = 1005;

    static TRAY_STATE: OnceLock<CdpState> = OnceLock::new();

    fn wide(s: &str) -> Vec<u16> {
        OsStr::new(s)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect()
    }

    fn set_tip(nid: &mut NOTIFYICONDATAW, text: &str) {
        let w = wide(text);
        let len = w.len().min(nid.szTip.len());
        nid.szTip[..len].copy_from_slice(&w[..len]);
        if len == nid.szTip.len() {
            nid.szTip[len - 1] = 0;
        }
    }

    fn open_shell(target: &str, args: Option<&str>) {
        let verb = wide("open");
        let file = wide(target);
        let params = args.map(wide);
        unsafe {
            ShellExecuteW(
                ptr::null_mut(),
                verb.as_ptr(),
                file.as_ptr(),
                params.as_ref().map(|p| p.as_ptr()).unwrap_or(ptr::null()),
                ptr::null(),
                1,
            );
        }
    }

    fn run_enable_cdp_script() {
        let exe_dir = std::env::current_exe()
            .ok()
            .and_then(|p| p.parent().map(|d| d.to_path_buf()));
        let candidates = [
            exe_dir
                .as_ref()
                .map(|d| d.join("scripts").join("enable-cdp.ps1")),
            exe_dir
                .as_ref()
                .and_then(|d| d.parent())
                .map(|d| d.join("scripts").join("enable-cdp.ps1")),
            Some(std::path::PathBuf::from("scripts/enable-cdp.ps1")),
        ];
        for cand in candidates.into_iter().flatten() {
            if cand.exists() {
                let verb = wide("runas");
                let ps = wide("powershell.exe");
                let args = wide(&format!(
                    "-NoProfile -ExecutionPolicy Bypass -File \"{}\"",
                    cand.display()
                ));
                unsafe {
                    ShellExecuteW(
                        ptr::null_mut(),
                        verb.as_ptr(),
                        ps.as_ptr(),
                        args.as_ptr(),
                        ptr::null(),
                        1,
                    );
                }
                log_info("tray", "Launched elevated enable-cdp.ps1 setup script.");
                return;
            }
        }
        log_info("tray", "Could not find scripts/enable-cdp.ps1");
    }

    unsafe extern "system" fn wnd_proc(
        hwnd: HWND,
        msg: u32,
        wparam: WPARAM,
        lparam: LPARAM,
    ) -> LRESULT {
        match msg {
            WM_TRAYICON => {
                let event = (lparam & 0xFFFF) as u32;
                if event == WM_RBUTTONUP || event == 0x0202 /* WM_LBUTTONUP */ {
                    show_menu(hwnd);
                }
                0
            }
            WM_COMMAND => {
                let cmd = wparam & 0xFFFF;
                match cmd {
                    CMD_OPEN_WHATSAPP => {
                        open_shell(
                            "explorer.exe",
                            Some("shell:AppsFolder\\5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App"),
                        );
                    }
                    CMD_TOGGLE_PAUSE => {
                        if let Some(st) = TRAY_STATE.get() {
                            let paused = st.toggle_paused();
                            log_info(
                                "tray",
                                if paused {
                                    "Auto-translation paused via system tray."
                                } else {
                                    "Auto-translation resumed via system tray."
                                },
                            );
                        }
                    }
                    CMD_ENABLE_CDP => {
                        run_enable_cdp_script();
                    }
                    CMD_OPEN_LOGS => {
                        open_shell(&logs_dir().to_string_lossy(), None);
                    }
                    CMD_QUIT => {
                        if let Some(st) = TRAY_STATE.get() {
                            st.request_shutdown();
                        }
                        DestroyWindow(hwnd);
                    }
                    _ => {}
                }
                0
            }
            WM_DESTROY => {
                PostQuitMessage(0);
                0
            }
            _ => DefWindowProcW(hwnd, msg, wparam, lparam),
        }
    }

    unsafe fn show_menu(hwnd: HWND) {
        let menu = CreatePopupMenu();
        if menu.is_null() {
            return;
        }

        let (connected, paused) = TRAY_STATE
            .get()
            .map(|s| (s.is_connected(), s.is_paused()))
            .unwrap_or((false, false));

        let status_label = if !connected {
            "Status: Waiting for WhatsApp Desktop..."
        } else if paused {
            "Status: Connected (Auto-Translate Paused)"
        } else {
            "Status: Connected to WhatsApp Desktop"
        };

        AppendMenuW(menu, MF_STRING | 0x0003 /* MF_GRAYED */, 0, wide(status_label).as_ptr());
        AppendMenuW(menu, MF_SEPARATOR, 0, ptr::null());
        AppendMenuW(menu, MF_STRING, CMD_OPEN_WHATSAPP, wide("Open WhatsApp Desktop").as_ptr());
        AppendMenuW(
            menu,
            MF_STRING | if paused { MF_CHECKED } else { MF_UNCHECKED },
            CMD_TOGGLE_PAUSE,
            wide("Pause Auto-Translation").as_ptr(),
        );
        AppendMenuW(menu, MF_SEPARATOR, 0, ptr::null());
        AppendMenuW(
            menu,
            MF_STRING,
            CMD_ENABLE_CDP,
            wide("Enable WhatsApp Bridge (One-Time Admin)").as_ptr(),
        );
        AppendMenuW(menu, MF_STRING, CMD_OPEN_LOGS, wide("Open Diagnostics Logs").as_ptr());
        AppendMenuW(menu, MF_SEPARATOR, 0, ptr::null());
        AppendMenuW(menu, MF_STRING, CMD_QUIT, wide("Quit WhatsApp AI Assistant").as_ptr());

        let mut pt = POINT { x: 0, y: 0 };
        GetCursorPos(&mut pt);
        SetForegroundWindow(hwnd);
        TrackPopupMenu(
            menu,
            TPM_BOTTOMALIGN | TPM_LEFTALIGN | TPM_RIGHTBUTTON,
            pt.x,
            pt.y,
            0,
            hwnd,
            ptr::null(),
        );
        DestroyMenu(menu);
    }

    pub fn run_tray_loop(state: CdpState) {
        let _ = TRAY_STATE.set(state.clone());

        unsafe {
            let hinst = GetModuleHandleW(ptr::null());
            let class_name = wide("WaAiAssistantTrayWnd");

            let wc = WNDCLASSW {
                style: 0,
                lpfnWndProc: Some(wnd_proc),
                cbClsExtra: 0,
                cbWndExtra: 0,
                hInstance: hinst,
                hIcon: LoadIconW(ptr::null_mut(), IDI_APPLICATION),
                hCursor: ptr::null_mut(),
                hbrBackground: ptr::null_mut(),
                lpszMenuName: ptr::null(),
                lpszClassName: class_name.as_ptr(),
            };
            RegisterClassW(&wc);

            let hwnd = CreateWindowExW(
                0,
                class_name.as_ptr(),
                wide("WhatsApp AI Assistant").as_ptr(),
                0,
                0,
                0,
                0,
                0,
                ptr::null_mut(),
                ptr::null_mut(),
                hinst,
                ptr::null(),
            );

            if hwnd.is_null() {
                log_info("tray", "Failed to create hidden tray window; running headless.");
                while !state.should_shutdown() {
                    std::thread::sleep(std::time::Duration::from_millis(500));
                }
                return;
            }

            let mut nid: NOTIFYICONDATAW = std::mem::zeroed();
            nid.cbSize = std::mem::size_of::<NOTIFYICONDATAW>() as u32;
            nid.hWnd = hwnd;
            nid.uID = TRAY_ICON_ID;
            nid.uFlags = NIF_MESSAGE | NIF_ICON | NIF_TIP;
            nid.uCallbackMessage = WM_TRAYICON;
            nid.hIcon = LoadIconW(ptr::null_mut(), IDI_APPLICATION);
            set_tip(&mut nid, "WhatsApp AI Assistant (Tamil / EN / SI)");

            Shell_NotifyIconW(NIM_ADD, &nid);
            // Update tooltip once in case Windows caches initial icon
            Shell_NotifyIconW(NIM_MODIFY, &nid);

            let mut msg: MSG = std::mem::zeroed();
            while GetMessageW(&mut msg, ptr::null_mut(), 0, 0) > 0 {
                TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }

            Shell_NotifyIconW(NIM_DELETE, &nid);
            state.request_shutdown();
        }
    }
}

pub fn run_tray_loop(state: crate::cdp::CdpState) {
    #[cfg(windows)]
    win32_tray::run_tray_loop(state);

    #[cfg(not(windows))]
    {
        while !state.should_shutdown() {
            std::thread::sleep(std::time::Duration::from_millis(500));
        }
    }
}
