import app from "ags/gtk4/app"
import { Astal, Gtk, Gdk } from "ags/gtk4"
import Workspaces from "./Workspaces"
import Temperature from "./Temperature"
import Spotify from "./Spotify"
import Clock from "./Clock"
import { closeActiveModals } from "../../services/modal"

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
          name="left"
          halign={Gtk.Align.START}
          valign={Gtk.Align.CENTER}
        >
          <Workspaces />
          <Temperature />
        </box>

        <Spotify />

        <box
          $type="end"
          name="right"
          halign={Gtk.Align.END}
          valign={Gtk.Align.CENTER}
        >
          <Clock />
        </box>
      </centerbox>
    </window>
  )
}
