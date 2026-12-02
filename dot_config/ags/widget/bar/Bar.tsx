import app from "ags/gtk4/app"
import { Astal, Gtk, Gdk } from "ags/gtk4"
import Workspaces from "./Workspaces"
import Hardware from "./Hardware"
import RightPills from "./RightPills"
import NotificationPill from "./NotificationPill"
import Clock from "./Clock"
import PowerPill from "./PowerPill"

export default function Bar(gdkmonitor: Gdk.Monitor) {
  const { TOP, LEFT, RIGHT } = Astal.WindowAnchor

  return (
    <window
      visible
      name="bar"
      namespace="ags-bar"
      gdkmonitor={gdkmonitor}
      exclusivity={Astal.Exclusivity.EXCLUSIVE}
      anchor={TOP | LEFT | RIGHT}
      application={app}
    >
      <centerbox cssName="centerbox" can_target={true}>
        <box
          $type="start"
          class="start-container"
          halign={Gtk.Align.START}
          valign={Gtk.Align.CENTER}
        >
          <box
            name="left"
            class="workspaces-island"
            halign={Gtk.Align.START}
            valign={Gtk.Align.CENTER}
          >
            <Workspaces />
          </box>
          <Hardware />
        </box>

        <box $type="center" />

        <box
          $type="end"
          class="end-container"
          halign={Gtk.Align.END}
          valign={Gtk.Align.CENTER}
        >
          <NotificationPill />
          <RightPills gdkmonitor={gdkmonitor} />
          <box
            name="right"
            halign={Gtk.Align.END}
            valign={Gtk.Align.CENTER}
          >
            <Clock />
          </box>
          <PowerPill />
        </box>
      </centerbox>
    </window>
  )
}
