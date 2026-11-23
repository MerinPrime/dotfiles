import { Gtk, Gdk } from "ags/gtk4"
import { createMemo, For } from "gnim"
import {
  workspaces,
  activeWorkspace,
  focusWorkspace,
  isMessagingSpecialOpen,
  toggleMessagingSpecial,
} from "../../services/hyprland"

export default function Workspaces() {
  const pointerCursor = Gdk.Cursor.new_from_name("pointer", null)

  const specialClass = createMemo(() =>
    isMessagingSpecialOpen() ? "special-ws active" : "special-ws"
  )

  return (
    <box name="workspaces">
      <button
        class={specialClass}
        cursor={pointerCursor}
        onClicked={toggleMessagingSpecial}
      >
        <label
          label="話"
          halign={Gtk.Align.CENTER}
          valign={Gtk.Align.CENTER}
        />
      </button>

      <For each={workspaces} id={(id: number) => id}>
        {(wsId: number) => {
          const wsClass = createMemo(() =>
            activeWorkspace() === wsId ? "active" : ""
          )
          return (
            <button
              class={wsClass}
              cursor={pointerCursor}
              onClicked={() => focusWorkspace(wsId)}
            >
              <label
                label={String(wsId)}
                halign={Gtk.Align.CENTER}
                valign={Gtk.Align.CENTER}
              />
            </button>
          )
        }}
      </For>
    </box>
  )
}
