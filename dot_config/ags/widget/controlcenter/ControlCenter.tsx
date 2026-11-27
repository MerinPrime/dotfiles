import GLib from "gi://GLib?version=2.0";
import { Astal, Gdk, Gtk } from "ags/gtk4";
import app from "ags/gtk4/app";
import { createPoll } from "ags/time";
import { createEffect, createMemo, createState, For } from "gnim";
import Backdrop from "../common/Backdrop";
import { toggleVpn, vpnStatus } from "../../services/vpn";
import {
	btConnectedName,
	btDevices,
	btPowered,
	setAudioVolume,
	speakerName,
	toggleBluetooth,
	toggleDeviceConnection,
	volume,
} from "../../services/controlcenter";
import { toggleModal } from "../../services/modal";

export function toggleControlCenter() {
	toggleModal("controlcenter");
}

export function ControlCenterBackdrop() {
	return (
		<Backdrop
			name="controlcenter-backdrop"
			targetModal="controlcenter"
			className="ControlCenterBackdrop"
		/>
	);
}

export default function ControlCenter() {
	const pointerCursor = Gdk.Cursor.new_from_name("pointer", null);
	const dateStr = createPoll("", 60000, "date '+%A, %d %B'");

	const [showBtList, setShowBtList] = createState(false);
	let cardRef: any = null;

	return (
		<window
			name="controlcenter"
			namespace="ags-controlcenter"
			class="ControlCenterWindow"
			layer={Astal.Layer.OVERLAY}
			visible={false}
			keymode={Astal.Keymode.NONE}
			exclusivity={Astal.Exclusivity.IGNORE}
			anchor={Astal.WindowAnchor.TOP | Astal.WindowAnchor.RIGHT}
			margin_top={60}
			margin_right={16}
			application={app}
			onRealize={(self: any) => {
				self.connect("notify::visible", () => {
					if (!self.visible) {
						setShowBtList(false);
						if (cardRef) cardRef.remove_css_class("open");
					} else {
						if (cardRef) {
							cardRef.remove_css_class("open");
							GLib.timeout_add(GLib.PRIORITY_DEFAULT, 15, () => {
								if (cardRef) cardRef.add_css_class("open");
								return GLib.SOURCE_REMOVE;
							});
						}
					}

					const backdrop = app.get_window("controlcenter-backdrop");
					if (backdrop && backdrop.visible !== self.visible) {
						backdrop.set_visible(self.visible);
					}
				});
			}}
		>
			<box
				class="controlcenter-card"
				orientation={Gtk.Orientation.VERTICAL}
				valign={Gtk.Align.START}
				spacing={14}
				onRealize={(self: any) => {
					cardRef = self;
				}}
			>
				<box
					orientation={Gtk.Orientation.HORIZONTAL}
					spacing={8}
					class="cc-header"
				>
					<label
						label={dateStr}
						class="cc-date"
						halign={Gtk.Align.START}
						hexpand={true}
					/>
				</box>

				<box
					orientation={Gtk.Orientation.HORIZONTAL}
					spacing={10}
					class="cc-toggles"
				>
					<button
						class={createMemo(
							() => `cc-tile ${vpnStatus() === "connected" ? "active" : ""}`,
						)}
						cursor={pointerCursor}
						hexpand={true}
						onClicked={toggleVpn}
					>
						<box
							orientation={Gtk.Orientation.HORIZONTAL}
							spacing={10}
							valign={Gtk.Align.CENTER}
						>
							<image
								icon_name="network-vpn-symbolic"
								pixel_size={20}
								class="cc-tile-icon"
							/>
							<box
								orientation={Gtk.Orientation.VERTICAL}
								spacing={2}
								halign={Gtk.Align.START}
							>
								<label
									label="VPN"
									class="cc-tile-title"
									halign={Gtk.Align.START}
								/>
								<label
									label={createMemo(() =>
										vpnStatus() === "connected" ? "Disable" : "Enable",
									)}
									class="cc-tile-subtitle"
									halign={Gtk.Align.START}
								/>
							</box>
						</box>
					</button>

					<box
						class={createMemo(
							() => `cc-tile cc-tile-bt ${btPowered() ? "active" : ""}`,
						)}
						orientation={Gtk.Orientation.HORIZONTAL}
						hexpand={true}
					>
						<button
							class="cc-tile-btn"
							cursor={pointerCursor}
							hexpand={true}
							onClicked={toggleBluetooth}
						>
							<box
								orientation={Gtk.Orientation.HORIZONTAL}
								spacing={10}
								valign={Gtk.Align.CENTER}
							>
								<image
									icon_name="bluetooth-symbolic"
									pixel_size={20}
									class="cc-tile-icon"
								/>
								<box
									orientation={Gtk.Orientation.VERTICAL}
									spacing={2}
									halign={Gtk.Align.START}
									hexpand={true}
								>
									<label
										label="Bluetooth"
										class="cc-tile-title"
										halign={Gtk.Align.START}
									/>
									<label
										label={createMemo(() => {
											if (!btPowered()) return "Disabled";
											return btConnectedName() || "Enabled";
										})}
										class="cc-tile-subtitle"
										halign={Gtk.Align.START}
									/>
								</box>
							</box>
						</button>

						<button
							class="cc-tile-arrow"
							cursor={pointerCursor}
							onClicked={() => {
								setShowBtList(!showBtList());
							}}
						>
							<image
								icon_name={createMemo(() =>
									showBtList() ? "pan-up-symbolic" : "pan-down-symbolic",
								)}
								pixel_size={14}
							/>
						</button>
					</box>
				</box>

				<Gtk.Revealer
					reveal_child={createMemo(() => btPowered() && showBtList())}
					transition_type={Gtk.RevealerTransitionType.SLIDE_DOWN}
					transition_duration={200}
				>
					<box
						orientation={Gtk.Orientation.VERTICAL}
						spacing={6}
						class="cc-bt-list"
					>
						<For each={btDevices} id={(d: any) => d.name}>
							{(item: any) => (
								<button
									class={createMemo(
										() => `cc-bt-item ${item.connected ? "connected" : ""}`,
									)}
									cursor={pointerCursor}
									onClicked={() => toggleDeviceConnection(item.device)}
								>
									<box
										orientation={Gtk.Orientation.HORIZONTAL}
										spacing={8}
										valign={Gtk.Align.CENTER}
									>
										<image
											icon_name={item.icon}
											pixel_size={16}
											class="cc-bt-item-icon"
										/>
										<label
											label={item.name}
											class="cc-bt-item-name"
											halign={Gtk.Align.START}
											hexpand={true}
										/>
										{item.battery >= 0 ? (
											<label
												label={`${item.battery}%`}
												class="cc-bt-item-battery"
												halign={Gtk.Align.END}
											/>
										) : null}
										<label
											label={item.connected ? "Disconnect" : "Connect"}
											class="cc-bt-item-status"
											halign={Gtk.Align.END}
										/>
									</box>
								</button>
							)}
						</For>
					</box>
				</Gtk.Revealer>

				<box
					orientation={Gtk.Orientation.VERTICAL}
					spacing={8}
					class="cc-slider-card"
				>
					<box orientation={Gtk.Orientation.HORIZONTAL} spacing={8}>
						<image
							icon_name="audio-volume-high-symbolic"
							pixel_size={18}
							class="cc-slider-icon"
						/>
						<label
							label={speakerName}
							class="cc-slider-name"
							halign={Gtk.Align.START}
							hexpand={true}
						/>
						<label
							label={createMemo(() => `${Math.round(volume() * 100)}%`)}
							class="cc-slider-val"
							halign={Gtk.Align.END}
						/>
					</box>

					<drawingarea
						class="cc-volume-canvas"
						cursor={pointerCursor}
						contentHeight={18}
						hexpand={true}
						onRealize={(self: Gtk.DrawingArea) => {
							const updateFromX = (x: number) => {
								const w = self.get_width();
								if (w <= 0) return;
								const norm = Math.max(0, Math.min(1, x / w));
								setAudioVolume(norm);
							};

							let dragStartX = 0;
							const drag = new Gtk.GestureDrag();
							drag.connect("drag-begin", (_g, startX) => {
								dragStartX = startX;
								updateFromX(startX);
							});
							drag.connect("drag-update", (_g, offsetX) => {
								updateFromX(dragStartX + offsetX);
							});
							self.add_controller(drag);

							const scrollCtrl = new Gtk.EventControllerScroll({
								flags: Gtk.EventControllerScrollFlags.VERTICAL,
							});
							scrollCtrl.connect("scroll", (_c, _dx, dy) => {
								const step = dy < 0 ? 0.05 : -0.05;
								setAudioVolume(Math.max(0, Math.min(1, volume() + step)));
								return true;
							});
							self.add_controller(scrollCtrl);

							self.set_draw_func((_area, cr: any, w: number, h: number) => {
								const barH = 5;
								const r = barH / 2;
								const y = (h - barH) / 2;
								const trackW = Math.max(1, w);
								const val = Math.max(0, Math.min(1, volume()));

								const drawPill = (
									px: number,
									py: number,
									pw: number,
									ph: number,
									pr: number,
								) => {
									cr.newSubPath();
									cr.arc(px + pw - pr, py + pr, pr, -Math.PI / 2, Math.PI / 2);
									cr.arc(px + pr, py + pr, pr, Math.PI / 2, (3 * Math.PI) / 2);
									cr.closePath();
								};

								cr.setSourceRGBA(1, 1, 1, 0.09);
								drawPill(0, y, trackW, barH, r);
								cr.fill();

								if (val > 0.004) {
									const fillW = Math.max(barH, trackW * val);
									cr.setSourceRGBA(235 / 255, 78 / 255, 98 / 255, 0.22);
									drawPill(0, y - 1, fillW, barH + 2, r + 1);
									cr.fill();

									cr.setSourceRGBA(235 / 255, 78 / 255, 98 / 255, 0.85);
									drawPill(0, y, fillW, barH, r);
									cr.fill();
								}
							});

							createEffect(() => {
								volume();
								self.queue_draw();
							});
						}}
					/>
				</box>
			</box>
		</window>
	);
}
