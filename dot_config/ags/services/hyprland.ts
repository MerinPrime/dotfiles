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

function checkMessagingSpecial(): boolean {
  try {
    const raw = hypr.message("j/monitors")
    if (!raw) return false
    const mons = JSON.parse(raw)
    return mons.some((m: any) => m.specialWorkspace?.name === "special:messaging")
  } catch {
    return false
  }
}

const [wsList, setWsList] = createState<number[]>(getWsList())
const [activeWs, setActiveWs] = createState<number>(hypr.focused_workspace?.id || 1)
const [messagingOpen, setMessagingOpen] = createState<boolean>(checkMessagingSpecial())

function updateMessagingSpecial() {
  setMessagingOpen(checkMessagingSpecial())
}

hypr.connect("notify::focused-workspace", () => {
  if (hypr.focused_workspace?.id) {
    setActiveWs(hypr.focused_workspace.id)
  }
  updateMessagingSpecial()
})

hypr.connect("event", (_, event: string) => {
  if (event === "workspace" || event === "focusedmon") {
    if (hypr.focused_workspace?.id) {
      setActiveWs(hypr.focused_workspace.id)
    }
    updateMessagingSpecial()
  } else if (event === "createworkspace" || event === "destroyworkspace") {
    setWsList(getWsList())
  } else if (event === "activespecial" || event === "activespecialv2") {
    updateMessagingSpecial()
  }
})

hypr.connect("workspace-added", () => setWsList(getWsList()))
hypr.connect("workspace-removed", () => setWsList(getWsList()))

export const workspaces = wsList
export const activeWorkspace = activeWs
export const isMessagingSpecialOpen = messagingOpen

export function focusWorkspace(id: number): void {
	execAsync(`hyprctl dispatch "hl.dsp.focus({ workspace = ${id} })"`).catch(
		() => {},
	);
}

export function toggleMessagingSpecial(): void {
	execAsync('hyprctl eval "hl.dispatch(hl.dsp.workspace.toggle_special(\\"messaging\\"))"').catch(
		() => {},
	);
}
