import { Gdk, Gtk } from "ags/gtk4";
import GLib from "gi://GLib";
import { execAsync } from "ags/process";
import { createEffect, createState } from "gnim";

export default function PowerPill() {
	const pointerCursor = Gdk.Cursor.new_from_name("pointer", null);
	const [hovered, setHovered] = createState(false);

	let enterTimer: any = null;
	let leaveTimer: any = null;

	const motion = new Gtk.EventControllerMotion();
	motion.connect("enter", () => {
		if (leaveTimer) {
			clearTimeout(leaveTimer);
			leaveTimer = null;
		}
		if (!hovered() && !enterTimer) {
			enterTimer = setTimeout(() => {
				setHovered(true);
				enterTimer = null;
			}, 110);
		}
	});

	motion.connect("leave", () => {
		if (enterTimer) {
			clearTimeout(enterTimer);
			enterTimer = null;
		}
		if (hovered() && !leaveTimer) {
			leaveTimer = setTimeout(() => {
				setHovered(false);
				leaveTimer = null;
			}, 180);
		}
	});

	const reloadScript = `${GLib.get_home_dir()}/.config/hypr/scripts/ags-reload.sh`;

	return (
		<box
			class="power-pill-standalone"
			valign={Gtk.Align.CENTER}
		>
			<box
				class="power-pill-box"
				valign={Gtk.Align.CENTER}
				onRealize={(self: Gtk.Box) => {
					self.add_controller(motion);
					createEffect(() => {
						if (hovered()) {
							self.add_css_class("hovered");
						} else {
							self.remove_css_class("hovered");
						}
					});
				}}
			>
				<revealer
					transitionType={Gtk.RevealerTransitionType.SLIDE_LEFT}
					transitionDuration={240}
					revealChild={false}
					onRealize={(self: Gtk.Revealer) => {
						createEffect(() => {
							self.set_reveal_child(hovered());
						});
					}}
				>
					<box
						class="power-pill-actions"
						orientation={Gtk.Orientation.HORIZONTAL}
						spacing={2}
						valign={Gtk.Align.CENTER}
					>
						<button
							class="power-action-btn"
							cursor={pointerCursor}
							valign={Gtk.Align.CENTER}
							tooltipText="Reload Shell"
							onClicked={() => {
								execAsync([reloadScript]).catch((e) =>
									console.error("reload error:", e),
								);
							}}
						>
							<image
								icon_name="view-refresh-symbolic"
								pixel_size={14}
								class="power-action-icon"
								valign={Gtk.Align.CENTER}
								halign={Gtk.Align.CENTER}
							/>
						</button>
						<button
							class="power-action-btn"
							cursor={pointerCursor}
							valign={Gtk.Align.CENTER}
							tooltipText="Display Off"
							onClicked={() => {
								execAsync(["hyprctl", "dispatch", "dpms", "off"]).catch((e) =>
									console.error("dpms error:", e),
								);
							}}
						>
							<image
								icon_name="video-display-symbolic"
								pixel_size={14}
								class="power-action-icon"
								valign={Gtk.Align.CENTER}
								halign={Gtk.Align.CENTER}
							/>
						</button>
						<button
							class="power-action-btn power-action-reboot"
							cursor={pointerCursor}
							valign={Gtk.Align.CENTER}
							tooltipText="Reboot"
							onClicked={() => {
								execAsync(["systemctl", "reboot"]).catch((e) =>
									console.error("reboot error:", e),
								);
							}}
						>
							<image
								icon_name="system-reboot-symbolic"
								pixel_size={14}
								class="power-action-icon"
								valign={Gtk.Align.CENTER}
								halign={Gtk.Align.CENTER}
							/>
						</button>
					</box>
				</revealer>

				<button
					class="power-main-btn"
					cursor={pointerCursor}
					valign={Gtk.Align.CENTER}
					tooltipText="Shutdown"
					onClicked={() => {
						execAsync(["systemctl", "poweroff"]).catch((e) =>
							console.error("shutdown error:", e),
						);
					}}
				>
					<image
						icon_name="system-shutdown-symbolic"
						pixel_size={15}
						class="power-main-icon"
						valign={Gtk.Align.CENTER}
						halign={Gtk.Align.CENTER}
					/>
				</button>
			</box>
		</box>
	);
}
