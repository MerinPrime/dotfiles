import { Astal, Gtk, Gdk } from "ags/gtk4"
import app from "ags/gtk4/app"
import GLib from "gi://GLib"
import { createMemo, createState } from "gnim"
import { execAsync } from "ags/process"
import { toggleModal } from "../../services/modal"

interface PowerAction {
  id: string
  label: string
  keyHint: string
  icon: string
  action: () => void
}

const HOTKEY_MAP: Record<string, string> = {
  // English layout
  l: "lock",
  e: "logout",
  u: "suspend",
  h: "hibernate",
  r: "reboot",
  s: "shutdown",
  // Russian layout (same physical keys)
  д: "lock",
  у: "logout",
  г: "suspend",
  р: "hibernate",
  к: "reboot",
  ы: "shutdown",
}

export default function PowerMenu() {
  const pointerCursor = Gdk.Cursor.new_from_name("pointer", null)

  // -1 means no keyboard selection (mouse mode by default)
  const [selectedIndex, setSelectedIndex] = createState(-1)
  let cardRef: Gtk.Box | null = null
  let backdropRef: Gtk.Box | null = null
  let openTimerId: number | null = null

  const clearAnimTimers = () => {
    if (openTimerId !== null) {
      GLib.source_remove(openTimerId)
      openTimerId = null
    }
  }

  const actions: PowerAction[] = [
    {
      id: "lock",
      label: "Lock",
      keyHint: "l",
      icon: "system-lock-screen-symbolic",
      action: () => {
        toggleModal("powermenu")
        execAsync(["hyprlock"]).catch((err) => console.error("lock error:", err))
      },
    },
    {
      id: "logout",
      label: "Logout",
      keyHint: "e",
      icon: "system-log-out-symbolic",
      action: () => {
        toggleModal("powermenu")
        execAsync(["loginctl", "terminate-user", ""]).catch((err) =>
          console.error("logout error:", err)
        )
      },
    },
    {
      id: "suspend",
      label: "Suspend",
      keyHint: "u",
      icon: "system-suspend-symbolic",
      action: () => {
        toggleModal("powermenu")
        execAsync(["systemctl", "suspend"]).catch((err) =>
          console.error("suspend error:", err)
        )
      },
    },
    {
      id: "hibernate",
      label: "Hibernate",
      keyHint: "h",
      icon: "drive-harddisk-symbolic",
      action: () => {
        toggleModal("powermenu")
        execAsync(["systemctl", "hibernate"]).catch((err) =>
          console.error("hibernate error:", err)
        )
      },
    },
    {
      id: "reboot",
      label: "Reboot",
      keyHint: "r",
      icon: "system-reboot-symbolic",
      action: () => {
        toggleModal("powermenu")
        execAsync(["systemctl", "reboot"]).catch((err) =>
          console.error("reboot error:", err)
        )
      },
    },
    {
      id: "shutdown",
      label: "Shutdown",
      keyHint: "s",
      icon: "system-shutdown-symbolic",
      action: () => {
        toggleModal("powermenu")
        execAsync(["systemctl", "poweroff"]).catch((err) =>
          console.error("shutdown error:", err)
        )
      },
    },
  ]

  const keyController = new Gtk.EventControllerKey()
  keyController.set_propagation_phase(Gtk.PropagationPhase.CAPTURE)

  keyController.connect("key-pressed", (_, keyval) => {
    if (keyval === Gdk.KEY_Escape) {
      setSelectedIndex(-1)
      toggleModal("powermenu")
      return true
    }

    // Arrow Left / Right (move across columns)
    if (keyval === Gdk.KEY_Left) {
      const cur = selectedIndex()
      setSelectedIndex(cur === -1 ? 0 : (cur - 1 + actions.length) % actions.length)
      return true
    }

    if (keyval === Gdk.KEY_Right) {
      const cur = selectedIndex()
      setSelectedIndex(cur === -1 ? 0 : (cur + 1) % actions.length)
      return true
    }

    // Arrow Up / Down (move across 2-column rows)
    if (keyval === Gdk.KEY_Up) {
      const cur = selectedIndex()
      setSelectedIndex(cur === -1 ? 0 : (cur - 2 + actions.length) % actions.length)
      return true
    }

    if (keyval === Gdk.KEY_Down) {
      const cur = selectedIndex()
      setSelectedIndex(cur === -1 ? 0 : (cur + 2) % actions.length)
      return true
    }

    // Enter / Space confirms current selection
    if (
      keyval === Gdk.KEY_Return ||
      keyval === Gdk.KEY_KP_Enter ||
      keyval === Gdk.KEY_space
    ) {
      const idx = selectedIndex()
      if (idx >= 0 && idx < actions.length) {
        setSelectedIndex(-1)
        actions[idx].action()
        return true
      }
    }

    // Direct hotkeys (l, e, u, h, r, s) in EN or RU layout
    const unicode = Gdk.keyval_to_unicode(keyval)
    if (unicode > 0) {
      const keyChar = String.fromCharCode(unicode).toLowerCase()
      const actionId = HOTKEY_MAP[keyChar]
      if (actionId) {
        const match = actions.find((a) => a.id === actionId)
        if (match) {
          setSelectedIndex(-1)
          match.action()
          return true
        }
      }
    }

    return false
  })

  return (
    <window
      name="powermenu"
      namespace="logout_dialog"
      class="PowerMenuWindow"
      layer={Astal.Layer.OVERLAY}
      visible={false}
      exclusivity={Astal.Exclusivity.IGNORE}
      keymode={Astal.Keymode.EXCLUSIVE}
      anchor={
        Astal.WindowAnchor.TOP |
        Astal.WindowAnchor.BOTTOM |
        Astal.WindowAnchor.LEFT |
        Astal.WindowAnchor.RIGHT
      }
      application={app}
      onRealize={(self: any) => {
        if (self?.add_controller) {
          self.add_controller(keyController)
        }
        self.connect("notify::visible", () => {
          clearAnimTimers()
          if (!self.visible) {
            setSelectedIndex(-1)
            if (cardRef) cardRef.remove_css_class("open")
            if (backdropRef) backdropRef.remove_css_class("open")
          } else {
            if (cardRef) cardRef.remove_css_class("open")
            if (backdropRef) backdropRef.remove_css_class("open")
            openTimerId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 15, () => {
              openTimerId = null
              if (backdropRef) backdropRef.add_css_class("open")
              if (cardRef) cardRef.add_css_class("open")
              return GLib.SOURCE_REMOVE
            })
          }
        })
      }}
    >
      <box
        class="powermenu-backdrop"
        hexpand={true}
        vexpand={true}
        can_target={true}
        onRealize={(self: Gtk.Box) => {
          backdropRef = self
          const bgClick = new Gtk.GestureClick()
          bgClick.connect("pressed", (_gesture, _n, x, y) => {
            try {
              const picked = self.pick(x, y, 0)
              if (picked) {
                // If clicked on any button or inside cardRef, let button onClicked handle it
                if (
                  picked === cardRef ||
                  (picked.get_ancestor && picked.get_ancestor(Gtk.Button) !== null) ||
                  (picked.is_ancestor && cardRef && picked.is_ancestor(cardRef))
                ) {
                  return
                }
              }
            } catch (err) {
              console.error("PowerMenu click check error:", err)
              return
            }
            setSelectedIndex(-1)
            toggleModal("powermenu")
          })
          self.add_controller(bgClick)
        }}
      >
        <box
          name="powermenu-card"
          orientation={Gtk.Orientation.VERTICAL}
          spacing={8}
          width_request={350}
          hexpand={false}
          vexpand={false}
          halign={Gtk.Align.CENTER}
          valign={Gtk.Align.CENTER}
          can_target={true}
          onRealize={(self: Gtk.Box) => {
            cardRef = self
          }}
        >
          {[0, 2, 4].map((rowStart) => (
            <box
              orientation={Gtk.Orientation.HORIZONTAL}
              spacing={8}
              homogeneous={true}
            >
              {actions.slice(rowStart, rowStart + 2).map((act, offset) => {
                const index = rowStart + offset
                const isSelected = createMemo(() => selectedIndex() === index)

                return (
                  <button
                    class={createMemo(() =>
                      `powermenu-btn powermenu-btn-${act.id} ${isSelected() ? "selected" : ""}`
                    )}
                    cursor={pointerCursor}
                    hexpand={true}
                    can_focus={false}
                    focusable={false}
                    focus_on_click={false}
                    onClicked={() => {
                      setSelectedIndex(-1)
                      act.action()
                    }}
                  >
                    <box
                      orientation={Gtk.Orientation.HORIZONTAL}
                      spacing={10}
                      valign={Gtk.Align.CENTER}
                      hexpand={true}
                      can_target={false}
                    >
                      <image
                        icon_name={act.icon}
                        pixel_size={16}
                        class="powermenu-icon"
                        can_target={false}
                      />
                      <label
                        label={act.label}
                        class="powermenu-label"
                        halign={Gtk.Align.START}
                        hexpand={true}
                        xalign={0}
                        can_target={false}
                      />
                      <label
                        label={act.keyHint.toUpperCase()}
                        class="powermenu-key"
                        halign={Gtk.Align.END}
                        can_target={false}
                      />
                    </box>
                  </button>
                )
              })}
            </box>
          ))}
        </box>
      </box>
    </window>
  )
}
