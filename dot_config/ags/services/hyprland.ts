import AstalHyprland from "gi://AstalHyprland"
import { createState } from "gnim"
import { execAsync } from "ags/process"

const hypr = AstalHyprland.get_default()

function getWsList(): number[] {
  const ids = new Set<number>([1, 2, 3])
  try {
    for (const w of hypr.get_workspaces() || []) {
      if (w.id > 0) ids.add(w.id)
    }
  } catch {}
  return Array.from(ids).sort((a, b) => a - b)
}

const [wsList, setWsList] = createState<number[]>(getWsList())
const [activeWs, setActiveWs] = createState<number>(hypr.focused_workspace?.id || 1)

hypr.connect("notify::focused-workspace", () => {
  if (hypr.focused_workspace?.id) {
    setActiveWs(hypr.focused_workspace.id)
  }
})

hypr.connect("event", (_, event: string) => {
  if (event === "workspace" || event === "focusedmon") {
    if (hypr.focused_workspace?.id) {
      setActiveWs(hypr.focused_workspace.id)
    }
  } else if (event === "createworkspace" || event === "destroyworkspace") {
    setWsList(getWsList())
  }
})

hypr.connect("workspace-added", () => setWsList(getWsList()))
hypr.connect("workspace-removed", () => setWsList(getWsList()))

export const workspaces = wsList
export const activeWorkspace = activeWs

export function focusWorkspace(id: number): void {
	execAsync(`hyprctl dispatch "hl.dsp.focus({ workspace = ${id} })"`).catch(
		() => {},
	);
}
