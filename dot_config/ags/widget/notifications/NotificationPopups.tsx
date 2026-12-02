import GLib from "gi://GLib?version=2.0"
import Gtk4LayerShell from "gi://Gtk4LayerShell?version=1.0"
import { Astal, Gtk, Gdk } from "ags/gtk4"
import app from "ags/gtk4/app"
import { createEffect, createMemo, createState, For } from "gnim"
import {
  notifications,
  getNotifAnchor,
  isNotifDropdownOpen,
  setNotifCardHovered,
  invokeAction,
  runNotifTransition,
} from "../../services/notifications"

interface CachedAction {
  id: string
  label: string
}

export default function NotificationPopups() {
  const pointerCursor = Gdk.Cursor.new_from_name("pointer", null)
  const shouldBeOpen = createMemo(() => isNotifDropdownOpen())
  const [cardOpen, setCardOpen] = createState(false)
  const [cachedActions, setCachedActions] = createState<CachedAction[]>([])
  const [cachedNotifId, setCachedNotifId] = createState<number | null>(null)
  const [cachedValue, setCachedValue] = createState<number | null>(null)

  let winRef: Gtk.Window | null = null
  let openTimer: number | null = null
  let closeTimer: number | null = null

  const applyPosition = () => {
    const win = winRef ?? (app.get_window("notifications") as Gtk.Window | null)
    if (!win) return
    winRef = win
    const { rightMargin, connector } = getNotifAnchor()
    if (connector) {
      const gdkMon = app.get_monitors().find((m) => m.get_connector() === connector)
      if (gdkMon) {
        Gtk4LayerShell.set_monitor(win, gdkMon)
      }
    }
    // Subtract 4px right padding inside .notif-actions-shell so visual edge aligns pixel-perfectly
    Gtk4LayerShell.set_margin(
      win,
      Gtk4LayerShell.Edge.RIGHT,
      Math.max(20, rightMargin - 4),
    )
  }

  // Keep cached actions/value alive while close animation plays
  createEffect(() => {
    const top = notifications()[0] ?? null
    if (!top) return
    const rawActions = top.notif.get_actions?.() || []
    const extra: CachedAction[] = rawActions
      .filter((a: any) => a.id !== "default")
      .map((a: any) => ({ id: String(a.id), label: String(a.label) }))
    if (extra.length > 0 || top.value !== null) {
      setCachedNotifId(top.id)
      setCachedActions(extra)
      setCachedValue(top.value)
    }
  })

  createEffect(() => {
    const open = shouldBeOpen()
    getNotifAnchor()
    const win = winRef ?? (app.get_window("notifications") as Gtk.Window | null)
    if (win) winRef = win

    if (open) {
      if (closeTimer !== null) {
        GLib.source_remove(closeTimer)
        closeTimer = null
      }
      applyPosition()
      if (win && !win.visible) {
        setCardOpen(false)
        win.set_visible(true)
        if (openTimer !== null) GLib.source_remove(openTimer)
        // 32ms ensures Wayland maps frame 1 at opacity: 0 / translateY(-10px) before animating in
        openTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 32, () => {
          openTimer = null
          if (shouldBeOpen()) setCardOpen(true)
          return GLib.SOURCE_REMOVE
        })
      } else {
        setCardOpen(true)
      }
    } else {
      if (openTimer !== null) {
        GLib.source_remove(openTimer)
        openTimer = null
      }
      setCardOpen(false)
      if (win?.visible && closeTimer === null) {
        closeTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 260, () => {
          closeTimer = null
          if (!shouldBeOpen() && winRef) {
            winRef.set_visible(false)
          }
          return GLib.SOURCE_REMOVE
        })
      }
    }
  })

  const hasValue = createMemo(() => cachedValue() !== null)
  const fraction = createMemo(() => {
    const v = cachedValue()
    return v !== null ? v / 100 : 0
  })

  return (
    <window
      name="notifications"
      namespace="notifications"
      class="NotificationsWindow"
      layer={Astal.Layer.OVERLAY}
      visible={false}
      resizable={false}
      exclusivity={Astal.Exclusivity.IGNORE}
      anchor={Astal.WindowAnchor.TOP | Astal.WindowAnchor.RIGHT}
      margin_top={40}
      application={app}
      $={(self: Gtk.Window) => {
        winRef = self
      }}
    >
      <box
        class="notif-actions-shell"
        can_target={true}
        onRealize={(self: Gtk.Box) => {
          const motion = new Gtk.EventControllerMotion()
          motion.connect("enter", () => setNotifCardHovered(true))
          motion.connect("motion", () => setNotifCardHovered(true))
          motion.connect("leave", () => setNotifCardHovered(false))
          self.add_controller(motion)
        }}
      >
        <box
          orientation={Gtk.Orientation.VERTICAL}
          spacing={6}
          class={createMemo(() => `notif-actions-float ${cardOpen() ? "open" : ""}`)}
        >
          <box
            orientation={Gtk.Orientation.VERTICAL}
            class="notif-progress-pill"
            visible={hasValue}
          >
            <Gtk.ProgressBar
              fraction={fraction}
              class="notification-progress"
              hexpand={true}
            />
          </box>

          <box
            orientation={Gtk.Orientation.HORIZONTAL}
            spacing={2}
            halign={Gtk.Align.END}
            class="notif-actions-island"
            visible={createMemo(() => cachedActions().length > 0)}
          >
            <For each={cachedActions} id={(act: CachedAction) => act.id}>
              {(act: CachedAction) => (
                <button
                  class="notification-action-btn"
                  focusable={false}
                  cursor={pointerCursor}
                  onClicked={() => {
                    const id = cachedNotifId()
                    if (id !== null) {
                      runNotifTransition(() => invokeAction(id, act.id))
                    }
                  }}
                >
                  <label label={act.label} />
                </button>
              )}
            </For>
          </box>
        </box>
      </box>
    </window>
  )
}
