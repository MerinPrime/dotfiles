import { Astal, Gdk, Gtk } from "ags/gtk4"
import app from "ags/gtk4/app"
import { execAsync } from "ags/process"
import { createMemo, createState, For } from "gnim"
import Pango from "gi://Pango?version=1.0"
import GLib from "gi://GLib?version=2.0"
import { SmoothScroller } from "../launcher/scroll"

interface WallpaperItem {
  name: string
  path: string
}

export default function Wallpaper() {
  const pointerCursor = Gdk.Cursor.new_from_name("pointer", null)
  const [items, setItems] = createState<WallpaperItem[]>([])
  const [query, setQuery] = createState("")
  const [selectedIndex, setSelectedIndex] = createState(0)

  const scroller = new SmoothScroller()
  let searchEntry: Gtk.Entry | null = null
  let windowRef: any = null
  let wasActive = false

  async function loadWallpapers() {
    try {
      const home = GLib.get_home_dir()
      const wallDir = `${home}/.local/share/wallpapers`
      const out = await execAsync(`ls -1 "${wallDir}"`)
      const files = out.split("\n").filter((f) => {
        const lower = f.toLowerCase().trim()
        return (
          lower.endsWith(".png") ||
          lower.endsWith(".jpg") ||
          lower.endsWith(".jpeg") ||
          lower.endsWith(".webp") ||
          lower.endsWith(".heic")
        )
      })
      setItems(
        files.map((f) => ({
          name: f.trim(),
          path: `${wallDir}/${f.trim()}`,
        }))
      )
    } catch {
      setItems([])
    }
  }

  loadWallpapers()

  function selectIndex(idx: number) {
    setSelectedIndex(idx)
    scroller.scrollToIndex(idx)
  }

  const filteredItems = createMemo(() => {
    const q = query().toLowerCase().trim()
    const all = items()
    if (!q) return all
    return all.filter((i) => i.name.toLowerCase().includes(q))
  })

  const isEmpty = createMemo(() => filteredItems().length === 0)
  const hasItems = createMemo(() => filteredItems().length > 0)

  function handleSelect(item: WallpaperItem) {
    const script = `
FULL_PATH="$1"
matugen image "$FULL_PATH" --type scheme-tonal-spot --prefer lightness -m dark --lightness-dark 0.075
mkdir -p "$HOME/.config/active-theme"
ln -sfn "$FULL_PATH" "$HOME/.config/active-theme/wallpaper"
notify-send "Wallpaper changed" -i "$FULL_PATH"
~/.config/hypr/scripts/ags-reload.sh
`
    execAsync(["bash", "-c", script, "--", item.path]).catch(() => {})
    if (windowRef) {
      windowRef.set_visible(false)
    } else {
      app.toggle_window("wallpaper")
    }
  }

  const keyController = new Gtk.EventControllerKey()
  keyController.connect("key-pressed", (_, keyval) => {
    if (keyval === Gdk.KEY_Escape) {
      try {
        if (windowRef) windowRef.set_visible(false)
        else app.toggle_window("wallpaper")
      } catch {}
      return true
    }
    if (keyval === Gdk.KEY_Down) {
      const max = filteredItems().length - 1
      if (max >= 0) {
        selectIndex(Math.min(selectedIndex() + 1, max))
      }
      return true
    }
    if (keyval === Gdk.KEY_Up) {
      selectIndex(Math.max(selectedIndex() - 1, 0))
      return true
    }
    if (keyval === Gdk.KEY_Return || keyval === Gdk.KEY_KP_Enter) {
      const list = filteredItems()
      const sel = selectedIndex()
      if (list[sel]) {
        handleSelect(list[sel])
      } else if (list.length > 0) {
        handleSelect(list[0])
      }
      return true
    }
    return false
  })

  const scrollController = new Gtk.EventControllerScroll({
    flags:
      Gtk.EventControllerScrollFlags.VERTICAL |
      Gtk.EventControllerScrollFlags.SMOOTH,
  })

  scrollController.connect("scroll", (_, _dx, dy) => scroller.handleScroll(dy))

  return (
    <window
      name="wallpaper"
      namespace="ags-launcher"
      class="Wallpaper"
      visible={false}
      exclusivity={Astal.Exclusivity.IGNORE}
      keymode={Astal.Keymode.ON_DEMAND}
      application={app}
      onRealize={(self: any) => {
        windowRef = self
        if (self?.add_controller) {
          self.add_controller(keyController)
          self.add_controller(scrollController)
        }
        self.connect("notify::is-active", () => {
          if (self.is_active) {
            wasActive = true
          } else if (wasActive && self.visible) {
            wasActive = false
            self.set_visible(false)
          }
        })
        self.connect("notify::visible", () => {
          if (self.visible) {
            loadWallpapers()
            setQuery("")
            setSelectedIndex(0)
            scroller.reset()
            if (searchEntry) {
              searchEntry.set_text("")
              searchEntry.grab_focus()
            }
          } else {
            wasActive = false
          }
        })
      }}
    >
      <box
        name="outer-box"
        orientation={Gtk.Orientation.VERTICAL}
        width_request={520}
      >
        <box name="input" spacing={6} valign={Gtk.Align.CENTER}>
          <image
            icon_name="preferences-desktop-wallpaper-symbolic"
            pixel_size={16}
            class="search-icon"
          />
          <entry
            hexpand={true}
            placeholder_text="Search wallpaper..."
            onRealize={(self) => {
              searchEntry = self
            }}
            onChanged={(self) => {
              setQuery(self.get_text() ?? "")
              setSelectedIndex(0)
              scroller.reset()
            }}
            onActivate={() => {
              const current = filteredItems()
              const sel = selectedIndex()
              if (current[sel]) {
                handleSelect(current[sel])
              } else if (current.length > 0) {
                handleSelect(current[0])
              }
            }}
          />
          {query() ? (
            <button
              class="clear-btn"
              cursor={pointerCursor}
              onClicked={() => {
                if (searchEntry) searchEntry.set_text("")
              }}
            >
              <image icon_name="edit-clear-symbolic" pixel_size={14} />
            </button>
          ) : null}
        </box>

        <scrolledwindow
          name="scroll"
          height_request={320}
          hscrollbar_policy={Gtk.PolicyType.NEVER}
          vscrollbar_policy={Gtk.PolicyType.AUTOMATIC}
          kinetic_scrolling={false}
          onRealize={(self) => {
            scroller.setScrollWindow(self)
          }}
        >
          <box orientation={Gtk.Orientation.VERTICAL}>
            <box
              orientation={Gtk.Orientation.VERTICAL}
              valign={Gtk.Align.CENTER}
              halign={Gtk.Align.CENTER}
              spacing={8}
              vexpand={true}
              class="empty-state"
              visible={isEmpty}
            >
              <image icon_name="preferences-desktop-wallpaper-symbolic" pixel_size={36} />
              <label label="No wallpapers found" class="empty-title" />
            </box>

            <box
              orientation={Gtk.Orientation.VERTICAL}
              spacing={5}
              visible={hasItems}
              onRealize={(self) => {
                scroller.setListContainer(self)
              }}
            >
              <For each={filteredItems} id={(item: WallpaperItem) => item.path}>
                {(item: WallpaperItem, index) => {
                  const entryClass = createMemo(() =>
                    selectedIndex() === index() ? "selected" : ""
                  )
                  return (
                    <button
                      name="entry"
                      class={entryClass}
                      cursor={pointerCursor}
                      height_request={60}
                      onClicked={() => handleSelect(item)}
                      onRealize={(btn: Gtk.Button) => {
                        const motion = new Gtk.EventControllerMotion()
                        motion.connect("enter", () => setSelectedIndex(index()))
                        btn.add_controller(motion)
                      }}
                    >
                      <box valign={Gtk.Align.CENTER}>
                        <label
                          class="app-title"
                          label={item.name}
                          halign={Gtk.Align.START}
                          hexpand={true}
                          ellipsize={Pango.EllipsizeMode.END}
                        />
                      </box>
                    </button>
                  )
                }}
              </For>
            </box>
          </box>
        </scrolledwindow>
      </box>
    </window>
  )
}
