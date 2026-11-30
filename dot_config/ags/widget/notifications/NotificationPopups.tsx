import GLib from "gi://GLib?version=2.0"
import { Astal, Gtk, Gdk } from "ags/gtk4"
import app from "ags/gtk4/app"
import Pango from "gi://Pango?version=1.0"
import { createMemo, createState, For } from "gnim"
import {
  notifications,
  dismissNotification,
  activateNotification,
  invokeAction,
  PopupNotification,
} from "../../services/notifications"

function NotificationIcon({ notif }: { notif: any }) {
  const icon = notif.image || notif.app_icon || "dialog-information-symbolic"
  if (typeof icon === "string" && (icon.startsWith("/") || icon.startsWith("file://"))) {
    return (
      <image
        file={icon.replace("file://", "")}
        pixel_size={36}
        class="notification-icon-img"
        valign={Gtk.Align.START}
      />
    )
  }
  return (
    <image
      icon_name={icon}
      pixel_size={28}
      class="notification-icon"
      valign={Gtk.Align.START}
    />
  )
}

function NotificationItem({ item }: { item: PopupNotification }) {
  const pointerCursor = Gdk.Cursor.new_from_name("pointer", null)
  const notif = item.notif

  const appName = notif.app_name || ""
  const summary = notif.summary || ""
  const body = notif.body || ""
  const actions = notif.get_actions?.() || []
  const extraActions = actions.filter((a: any) => a.id !== "default")
  const hasValue = item.value !== null
  const fraction = hasValue ? item.value! / 100 : 0

  const [showActions, setShowActions] = createState(false)

  const clickController = new Gtk.GestureClick({ button: 0 })
  clickController.connect("pressed", () => {
    const btn = clickController.get_current_button()
    if (btn === Gdk.BUTTON_MIDDLE) {
      if (extraActions.length > 0) {
        setShowActions(!showActions())
      }
    } else if (btn === Gdk.BUTTON_SECONDARY) {
      dismissNotification(item.id)
    } else if (btn === Gdk.BUTTON_PRIMARY) {
      activateNotification(item.id)
    }
  })

  return (
    <box
      class="notification-card"
      orientation={Gtk.Orientation.HORIZONTAL}
      spacing={12}
      cursor={pointerCursor}
      can_target={true}
      onRealize={(self: Gtk.Box) => {
        self.add_controller(clickController)
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, 15, () => {
          self.add_css_class("visible")
          return GLib.SOURCE_REMOVE
        })
      }}
    >
      <NotificationIcon notif={notif} />

      <box orientation={Gtk.Orientation.VERTICAL} spacing={4} hexpand={true}>
        <box orientation={Gtk.Orientation.HORIZONTAL} spacing={8}>
          {summary ? (
            <label
              label={summary}
              class="notification-summary"
              halign={Gtk.Align.START}
              xalign={0}
              hexpand={true}
              wrap={true}
              lines={2}
              ellipsize={Pango.EllipsizeMode.END}
            />
          ) : null}

          {appName ? (
            <label
              label={appName}
              class="notification-app"
              halign={Gtk.Align.END}
            />
          ) : null}
        </box>

        {body ? (
          <label
            label={body}
            class="notification-body"
            halign={Gtk.Align.START}
            xalign={0}
            wrap={true}
            lines={4}
            ellipsize={Pango.EllipsizeMode.END}
          />
        ) : null}

        {hasValue ? (
          <box orientation={Gtk.Orientation.VERTICAL} spacing={2} margin_top={4}>
            <Gtk.ProgressBar
              fraction={fraction}
              class="notification-progress"
              hexpand={true}
            />
          </box>
        ) : null}

        {extraActions.length > 0 ? (
          <Gtk.Revealer
            reveal_child={showActions}
            transition_type={Gtk.RevealerTransitionType.SLIDE_DOWN}
            transition_duration={250}
          >
            <box
              orientation={Gtk.Orientation.HORIZONTAL}
              spacing={8}
              margin_top={6}
            >
              {extraActions.map((act: any) => (
                <button
                  class="notification-action-btn"
                  cursor={pointerCursor}
                  onClicked={() => invokeAction(item.id, act.id)}
                >
                  <label label={act.label} />
                </button>
              ))}
            </box>
          </Gtk.Revealer>
        ) : null}
      </box>
    </box>
  )
}

export default function NotificationPopups() {
  const hasNotifications = createMemo(() => notifications().length > 0)

  return (
    <window
      name="notifications"
      namespace="notifications"
      class="NotificationsWindow"
      layer={Astal.Layer.OVERLAY}
      visible={hasNotifications}
      resizable={false}
      exclusivity={Astal.Exclusivity.IGNORE}
      anchor={Astal.WindowAnchor.TOP | Astal.WindowAnchor.RIGHT}
      margin_top={60}
      margin_right={16}
      application={app}
    >
      <box
        orientation={Gtk.Orientation.VERTICAL}
        spacing={10}
        class="notifications-container"
      >
        <For each={notifications} id={(n: PopupNotification) => n.id}>
          {(item: PopupNotification) => <NotificationItem item={item} />}
        </For>
      </box>
    </window>
  )
}
