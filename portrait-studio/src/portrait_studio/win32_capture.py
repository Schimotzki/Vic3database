"""Win32 window verification, screen capture (mss / PrintWindow), and click injection."""

from __future__ import annotations

import ctypes
import ctypes.wintypes
import time
from dataclasses import dataclass

import mss
from PIL import Image
import win32api
import win32con
import win32gui
import win32process
import win32ui

from .config import CaptureLayout


_DPI_INIT = False


def enable_dpi_awareness() -> None:
    global _DPI_INIT
    if _DPI_INIT:
        return
    try:
        # DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = -4
        ctypes.windll.user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))
    except Exception:
        try:
            ctypes.windll.user32.SetProcessDPIAware()
        except Exception:
            pass
    _DPI_INIT = True


@dataclass(frozen=True)
class WindowInfo:
    hwnd: int
    title: str
    client_origin_screen: tuple[int, int]
    client_size: tuple[int, int]


def _get_process_name(hwnd: int) -> str:
    try:
        _, pid = win32process.GetWindowThreadProcessId(hwnd)
        handle = win32api.OpenProcess(
            win32con.PROCESS_QUERY_INFORMATION | win32con.PROCESS_VM_READ,
            False,
            pid,
        )
        try:
            exe = win32process.GetModuleFileNameEx(handle, 0)
            return exe.rsplit("\\", 1)[-1].lower()
        finally:
            win32api.CloseHandle(handle)
    except Exception:
        return ""


def find_game_window(title_pattern: str = "Victoria 3") -> WindowInfo:
    enable_dpi_awareness()
    candidates: list[tuple[int, int, str]] = []

    def enum_cb(hwnd: int, _extra: object) -> bool:
        if not win32gui.IsWindowVisible(hwnd):
            return True
        if win32gui.IsIconic(hwnd):
            return True
        title = win32gui.GetWindowText(hwnd) or ""
        if not title:
            return True
        if title_pattern.lower() not in title.lower():
            return True
        proc = _get_process_name(hwnd)
        score = 0
        if proc == "victoria3.exe":
            score += 100
        if title.strip().lower() == title_pattern.lower():
            score += 50
        rect = win32gui.GetClientRect(hwnd)
        w = rect[2] - rect[0]
        h = rect[3] - rect[1]
        if w >= 800 and h >= 600:
            score += 10
        candidates.append((score, hwnd, title))
        return True

    win32gui.EnumWindows(enum_cb, None)
    if not candidates:
        raise RuntimeError(
            f"Could not find visible, non-minimized window matching '{title_pattern}'."
        )

    candidates.sort(key=lambda item: item[0], reverse=True)
    _, hwnd, title = candidates[0]
    rect = win32gui.GetClientRect(hwnd)
    width = rect[2] - rect[0]
    height = rect[3] - rect[1]
    origin_x, origin_y = win32gui.ClientToScreen(hwnd, (0, 0))
    return WindowInfo(
        hwnd=hwnd,
        title=title,
        client_origin_screen=(int(origin_x), int(origin_y)),
        client_size=(int(width), int(height)),
    )


def validate_game_window(layout: CaptureLayout) -> WindowInfo:
    info = find_game_window(layout.window_title_pattern)
    if win32gui.IsIconic(info.hwnd):
        raise RuntimeError("Game window is minimized; restore it before capturing.")

    exp_w, exp_h = layout.expected_client_size
    if info.client_size != (exp_w, exp_h):
        raise RuntimeError(
            f"Game client area must be {exp_w}x{exp_h} at 100% UI scale, "
            f"but got {info.client_size[0]}x{info.client_size[1]} (title='{info.title}'). "
            "On 2K/4K displays, switch game Display Mode from Fullscreen/Borderless to 'Windowed' "
            f"at {exp_w}x{exp_h} so the Windows client area actually resizes to {exp_w}x{exp_h}."
        )

    v_left = win32api.GetSystemMetrics(win32con.SM_XVIRTUALSCREEN)
    v_top = win32api.GetSystemMetrics(win32con.SM_YVIRTUALSCREEN)
    v_width = win32api.GetSystemMetrics(win32con.SM_CXVIRTUALSCREEN)
    v_height = win32api.GetSystemMetrics(win32con.SM_CYVIRTUALSCREEN)
    ox, oy = info.client_origin_screen
    if (
        ox < v_left
        or oy < v_top
        or ox + exp_w > v_left + v_width
        or oy + exp_h > v_top + v_height
    ):
        raise RuntimeError(
            f"Game client area ({ox}, {oy}, {exp_w}x{exp_h}) extends outside "
            f"virtual desktop ({v_left}, {v_top}, {v_width}x{v_height})."
        )
    return info


def capture_client_mss(info: WindowInfo) -> Image.Image:
    ox, oy = info.client_origin_screen
    w, h = info.client_size
    with mss.mss() as sct:
        shot = sct.grab({"left": ox, "top": oy, "width": w, "height": h})
        return Image.frombytes("RGB", shot.size, shot.bgra, "raw", "BGRX")


def capture_client_printwindow(info: WindowInfo) -> Image.Image:
    w, h = info.client_size
    hwnd_dc = win32gui.GetDC(info.hwnd)
    mfc_dc = win32ui.CreateDCFromHandle(hwnd_dc)
    save_dc = mfc_dc.CreateCompatibleDC()
    bitmap = win32ui.CreateBitmap()
    bitmap.CreateCompatibleBitmap(mfc_dc, w, h)
    save_dc.SelectObject(bitmap)
    try:
        # PW_CLIENTONLY (1) | PW_RENDERFULLCONTENT (2) = 3
        res = ctypes.windll.user32.PrintWindow(info.hwnd, save_dc.GetSafeHdc(), 3)
        if res == 0:
            res = ctypes.windll.user32.PrintWindow(info.hwnd, save_dc.GetSafeHdc(), 2)
        if res == 0:
            raise RuntimeError("PrintWindow returned 0")
        bmp_info = bitmap.GetInfo()
        bmp_bytes = bitmap.GetBitmapBits(True)
        return Image.frombuffer(
            "RGB",
            (bmp_info["bmWidth"], bmp_info["bmHeight"]),
            bmp_bytes,
            "raw",
            "BGRX",
            0,
            1,
        )
    finally:
        win32gui.DeleteObject(bitmap.GetHandle())
        save_dc.DeleteDC()
        mfc_dc.DeleteDC()
        win32gui.ReleaseDC(info.hwnd, hwnd_dc)


def capture_client_frame(info: WindowInfo, backend: str = "mss") -> Image.Image:
    if backend == "printwindow":
        return capture_client_printwindow(info)
    if backend == "mss":
        return capture_client_mss(info)
    raise ValueError(f"Unsupported capture backend: {backend}")


def bring_to_foreground(hwnd: int) -> None:
    try:
        if win32gui.GetForegroundWindow() != hwnd:
            win32gui.SetForegroundWindow(hwnd)
            time.sleep(0.08)
    except Exception:
        pass


def click_client_point(info: WindowInfo, client_xy: tuple[int, int]) -> None:
    bring_to_foreground(info.hwnd)
    sx = info.client_origin_screen[0] + client_xy[0]
    sy = info.client_origin_screen[1] + client_xy[1]
    win32api.SetCursorPos((sx, sy))
    time.sleep(0.03)
    win32api.mouse_event(win32con.MOUSEEVENTF_LEFTDOWN, 0, 0, 0, 0)
    time.sleep(0.03)
    win32api.mouse_event(win32con.MOUSEEVENTF_LEFTUP, 0, 0, 0, 0)
