import { Gtk, Gdk } from "ags/gtk4"
import { createMemo, For } from "gnim"
import { workspaces, activeWorkspace, focusWorkspace } from "../../services/hyprland"

export default function Workspaces() {
  const pointerCursor = Gdk.Cursor.new_from_name("pointer", null)

  return (
    <box name="workspaces">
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
