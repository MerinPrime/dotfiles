import app from "ags/gtk4/app"
import AstalHyprland from "gi://AstalHyprland"

const hypr = AstalHyprland.get_default()

export const MODAL_WINDOWS = [
  "launcher",
  "clipboard",
  "wallpaper",
  "spotify",
  "powermenu",
  "controlcenter",
] as const
export type ModalWindow = (typeof MODAL_WINDOWS)[number]

export function closeModal(target: ModalWindow): void {
  try {
    const targetWin = app.get_window(target)
    if (targetWin?.visible) {
      targetWin.set_visible(false)
    }
    if (target === "spotify") {
      const backdrop = app.get_window("spotify-backdrop")
      if (backdrop?.visible) backdrop.set_visible(false)
    }
    if (target === "controlcenter") {
      const backdrop = app.get_window("controlcenter-backdrop")
      if (backdrop?.visible) backdrop.set_visible(false)
    }
  } catch {}
}

export function closeActiveModals(): void {
  for (const name of MODAL_WINDOWS) {
    closeModal(name)
  }
}

export function toggleModal(target: ModalWindow): void {
  const targetWin = app.get_window(target)
  const willShow = !targetWin?.visible

  for (const name of MODAL_WINDOWS) {
    if (name !== target) {
      try {
        const other = app.get_window(name)
        if (other?.visible) other.set_visible(false)
        if (name === "spotify") {
          const backdrop = app.get_window("spotify-backdrop")
          if (backdrop?.visible) backdrop.set_visible(false)
        }
        if (name === "controlcenter") {
          const backdrop = app.get_window("controlcenter-backdrop")
          if (backdrop?.visible) backdrop.set_visible(false)
        }
      } catch {}
    }
  }

  if (target === "spotify") {
    try {
      const backdrop = app.get_window("spotify-backdrop")
      if (backdrop) backdrop.set_visible(willShow)
    } catch {}
  }

  if (target === "controlcenter") {
    try {
      const backdrop = app.get_window("controlcenter-backdrop")
      if (backdrop) backdrop.set_visible(willShow)
    } catch {}
  }

  if (targetWin) {
    targetWin.set_visible(willShow)
  } else {
    app.toggle_window(target)
  }
}
