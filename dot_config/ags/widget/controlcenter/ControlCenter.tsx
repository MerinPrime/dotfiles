import GLib from "gi://GLib?version=2.0";
import Pango from "gi://Pango?version=1.0";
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
	muted,
	setAudioVolume,
	setDefaultSpeaker,
	speakerName,
	speakers,
	toggleBluetooth,
	toggleDeviceConnection,
	toggleMute,
	volume,
	type AudioOutputItem,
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
	const dayOfWeek = createPoll("", 60000, "date '+%A'");
	const dateRest = createPoll("", 60000, "date '+%d %B'");

	const [showBtList, setShowBtList] = createState(false);
	const [showAudioList, setShowAudioList] = createState(false);
	const [sliderHovered, setSliderHovered] = createState(false);
	let cardRef: Gtk.Box | null = null;

	const volumeIcon = createMemo(() => {
		if (muted() || volume() <= 0.004) return "audio-volume-muted-symbolic";
		if (volume() < 0.34) return "audio-volume-low-symbolic";
		if (volume() < 0.67) return "audio-volume-medium-symbolic";
		return "audio-volume-high-symbolic";
	});

	return (
		<window
			name="controlcenter"
			namespace="ags-controlcenter"
			class="ControlCenterWindow"
			layer={Astal.Layer.OVERLAY}
			visible={false}
			resizable={false}
			keymode={Astal.Keymode.NONE}
			exclusivity={Astal.Exclusivity.IGNORE}
			anchor={Astal.WindowAnchor.TOP | Astal.WindowAnchor.RIGHT}
			margin_top={54}
			margin_right={24}
			application={app}
			onRealize={(self: any) => {
				self.connect("notify::visible", () => {
					if (!self.visible) {
						setShowBtList(false);
						setShowAudioList(false);
						if (cardRef) cardRef.remove_css_class("open");
					} else {
						if (cardRef) {
							cardRef.remove_css_class("open");
							GLib.timeout_add(GLib.PRIORITY_DEFAULT, 16, () => {
								if (cardRef && self.visible) cardRef.add_css_class("open");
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
				width_request={316}
				spacing={10}
				$={(self: Gtk.Box) => {
					cardRef = self;
				}}
			>
				{/* Minimal Header */}
				<box
					orientation={Gtk.Orientation.HORIZONTAL}
					spacing={6}
					class="cc-header"
					valign={Gtk.Align.BASELINE}
				>
					<label
						label={dayOfWeek}
						class="cc-date-day"
						halign={Gtk.Align.START}
					/>
					<label
						label={dateRest}
						class="cc-date-rest"
						halign={Gtk.Align.START}
						hexpand={true}
						xalign={0}
					/>
				</box>

				{/* Quick Toggles Row (compact flat pills, no heavy boxes) */}
				<box
					orientation={Gtk.Orientation.HORIZONTAL}
					homogeneous={true}
					spacing={8}
					class="cc-toggles"
				>
					{/* VPN */}
					<button
						class={createMemo(
							() => `cc-pill ${vpnStatus() === "connected" ? "active" : ""}`,
						)}
						cursor={pointerCursor}
						hexpand={true}
						onClicked={toggleVpn}
					>
						<box
							orientation={Gtk.Orientation.HORIZONTAL}
							spacing={9}
							valign={Gtk.Align.CENTER}
							hexpand={true}
						>
							<image
								icon_name="network-vpn-symbolic"
								pixel_size={16}
								class="cc-pill-icon"
							/>
							<box
								orientation={Gtk.Orientation.VERTICAL}
								spacing={0}
								valign={Gtk.Align.CENTER}
								hexpand={true}
							>
								<label
									label="VPN"
									class="cc-pill-title"
									halign={Gtk.Align.START}
									xalign={0}
								/>
								<label
									label={createMemo(() => {
										const st = vpnStatus();
										if (st === "connected") return "Connected";
										if (st === "connecting") return "Switching...";
										if (st === "error") return "Error";
										return "Off";
									})}
									class="cc-pill-sub"
									halign={Gtk.Align.START}
									xalign={0}
									max_width_chars={11}
									ellipsize={Pango.EllipsizeMode.END}
									single_line_mode={true}
								/>
							</box>
						</box>
					</button>

					{/* Bluetooth */}
					<box
						class={createMemo(
							() =>
								`cc-pill cc-pill-split ${btPowered() ? "active" : ""} ${showBtList() ? "expanded" : ""}`,
						)}
						orientation={Gtk.Orientation.HORIZONTAL}
						hexpand={true}
					>
						<button
							class="cc-pill-main"
							cursor={pointerCursor}
							hexpand={true}
							onClicked={toggleBluetooth}
						>
							<box
								orientation={Gtk.Orientation.HORIZONTAL}
								spacing={9}
								valign={Gtk.Align.CENTER}
								hexpand={true}
							>
								<image
									icon_name="bluetooth-symbolic"
									pixel_size={16}
									class="cc-pill-icon"
								/>
								<box
									orientation={Gtk.Orientation.VERTICAL}
									spacing={0}
									valign={Gtk.Align.CENTER}
									hexpand={true}
								>
									<label
										label="Bluetooth"
										class="cc-pill-title"
										halign={Gtk.Align.START}
										xalign={0}
									/>
									<label
										label={createMemo(() => {
											if (!btPowered()) return "Off";
											return btConnectedName() || "On";
										})}
										class="cc-pill-sub"
										halign={Gtk.Align.START}
										xalign={0}
										max_width_chars={10}
										ellipsize={Pango.EllipsizeMode.END}
										single_line_mode={true}
									/>
								</box>
							</box>
						</button>

						<button
							class="cc-pill-chevron"
							cursor={pointerCursor}
							onClicked={() => {
								const next = !showBtList();
								setShowBtList(next);
								if (next) setShowAudioList(false);
							}}
						>
							<image
								icon_name={createMemo(() =>
									showBtList() ? "pan-up-symbolic" : "pan-down-symbolic",
								)}
								pixel_size={12}
							/>
						</button>
					</box>
				</box>

				{/* Bluetooth Devices Accordion */}
				<Gtk.Revealer
					reveal_child={createMemo(() => btPowered() && showBtList())}
					transition_type={Gtk.RevealerTransitionType.SLIDE_DOWN}
					transition_duration={200}
				>
					<box
						orientation={Gtk.Orientation.VERTICAL}
						spacing={2}
						class="cc-drawer"
					>
						<box
							visible={createMemo(() => btDevices().length === 0)}
							class="cc-drawer-empty"
							halign={Gtk.Align.CENTER}
						>
							<label label="No paired devices" class="cc-drawer-empty-label" />
						</box>
						<For each={btDevices} id={(d: any) => d.address || d.name}>
							{(item: any) => (
								<button
									class={createMemo(
										() => `cc-drawer-item ${item.connected ? "connected" : ""}`,
									)}
									cursor={pointerCursor}
									onClicked={() => toggleDeviceConnection(item.device)}
								>
									<box
										orientation={Gtk.Orientation.HORIZONTAL}
										spacing={9}
										valign={Gtk.Align.CENTER}
									>
										<image
											icon_name={item.icon}
											pixel_size={14}
											class="cc-drawer-icon"
										/>
										<label
											label={item.name}
											class="cc-drawer-name"
											halign={Gtk.Align.START}
											hexpand={true}
											xalign={0}
											max_width_chars={22}
											ellipsize={Pango.EllipsizeMode.END}
											single_line_mode={true}
										/>
										{item.battery >= 0 ? (
											<label
												label={`${item.battery}%`}
												class="cc-drawer-battery"
												halign={Gtk.Align.END}
											/>
										) : null}
										<box
											class={createMemo(
												() => `cc-status-dot ${item.connected ? "on" : ""}`,
											)}
											valign={Gtk.Align.CENTER}
										/>
									</box>
								</button>
							)}
						</For>
					</box>
				</Gtk.Revealer>

				<box class="cc-separator" />

				{/* Volume Section (clean, borderless, Spotify-style slim slider) */}
				<box
					orientation={Gtk.Orientation.VERTICAL}
					spacing={6}
					class="cc-volume-block"
				>
					<box
						orientation={Gtk.Orientation.HORIZONTAL}
						spacing={6}
						valign={Gtk.Align.CENTER}
					>
						<button
							class={createMemo(
								() => `cc-vol-mute ${muted() ? "muted" : ""}`,
							)}
							cursor={pointerCursor}
							onClicked={toggleMute}
						>
							<image
								icon_name={volumeIcon}
								pixel_size={15}
								class="cc-vol-icon"
							/>
						</button>

						<label
							label={speakerName}
							class="cc-vol-device"
							halign={Gtk.Align.START}
							hexpand={true}
							xalign={0}
							max_width_chars={22}
							ellipsize={Pango.EllipsizeMode.END}
							single_line_mode={true}
						/>

						<label
							label={createMemo(() =>
								muted() ? "Muted" : `${Math.round(volume() * 100)}%`,
							)}
							class={createMemo(
								() => `cc-vol-pct ${muted() ? "muted" : ""}`,
							)}
							halign={Gtk.Align.END}
						/>

						<button
							class={createMemo(
								() => `cc-vol-chevron ${showAudioList() ? "active" : ""}`,
							)}
							visible={createMemo(() => speakers().length > 1)}
							cursor={pointerCursor}
							onClicked={() => {
								const next = !showAudioList();
								setShowAudioList(next);
								if (next) setShowBtList(false);
							}}
						>
							<image
								icon_name={createMemo(() =>
									showAudioList() ? "pan-up-symbolic" : "pan-down-symbolic",
								)}
								pixel_size={12}
							/>
						</button>
					</box>

					<drawingarea
						class="cc-volume-canvas"
						cursor={pointerCursor}
						contentHeight={16}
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

							const motion = new Gtk.EventControllerMotion();
							motion.connect("enter", () => setSliderHovered(true));
							motion.connect("leave", () => setSliderHovered(false));
							self.add_controller(motion);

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
								if (w <= 0 || h <= 0) return;
								const padX = 5;
								const trackW = Math.max(1, w - padX * 2);
								const barH = sliderHovered() ? 5 : 4;
								const r = barH / 2;
								const y = (h - barH) / 2;
								const val = Math.max(0, Math.min(1, volume()));
								const isMuted = muted();

								const drawPill = (
									px: number,
									py: number,
									pw: number,
									ph: number,
									pr: number,
								) => {
									const crR = Math.min(pr, pw / 2, ph / 2);
									cr.newSubPath();
									cr.arc(px + pw - crR, py + crR, crR, -Math.PI / 2, Math.PI / 2);
									cr.arc(px + crR, py + crR, crR, Math.PI / 2, (3 * Math.PI) / 2);
									cr.closePath();
								};

								// Track
								cr.setSourceRGBA(1, 1, 1, 0.09);
								drawPill(padX, y, trackW, barH, r);
								cr.fill();

								// Fill
								if (val > 0.004) {
									const fillW = Math.max(barH, trackW * val);
									if (isMuted) {
										cr.setSourceRGBA(1, 1, 1, 0.22);
									} else {
										cr.setSourceRGBA(196 / 255, 67 / 255, 86 / 255, 0.9);
									}
									drawPill(padX, y, fillW, barH, r);
									cr.fill();
								}

								// Subtle knob
								const knobR = sliderHovered() ? 5.5 : 4.5;
								const kx = padX + trackW * val;
								const ky = h / 2;
								cr.setSourceRGBA(
									1,
									1,
									1,
									isMuted ? 0.55 : sliderHovered() ? 1 : 0.9,
								);
								cr.arc(kx, ky, knobR, 0, Math.PI * 2);
								cr.fill();
							});

							createEffect(() => {
								volume();
								muted();
								sliderHovered();
								self.queue_draw();
							});
						}}
					/>

					{/* Audio Output Accordion */}
					<Gtk.Revealer
						reveal_child={createMemo(
							() => showAudioList() && speakers().length > 1,
						)}
						transition_type={Gtk.RevealerTransitionType.SLIDE_DOWN}
						transition_duration={200}
					>
						<box
							orientation={Gtk.Orientation.VERTICAL}
							spacing={2}
							class="cc-drawer cc-audio-drawer"
						>
							<For each={speakers} id={(s: AudioOutputItem) => String(s.id)}>
								{(item: AudioOutputItem) => (
									<button
										class={createMemo(
											() => `cc-drawer-item ${item.isDefault ? "connected" : ""}`,
										)}
										cursor={pointerCursor}
										onClicked={() => setDefaultSpeaker(item.endpoint)}
									>
										<box
											orientation={Gtk.Orientation.HORIZONTAL}
											spacing={9}
											valign={Gtk.Align.CENTER}
										>
											<image
												icon_name={item.icon}
												pixel_size={14}
												class="cc-drawer-icon"
											/>
											<label
												label={item.name}
												class="cc-drawer-name"
												halign={Gtk.Align.START}
												hexpand={true}
												xalign={0}
												max_width_chars={24}
												ellipsize={Pango.EllipsizeMode.END}
												single_line_mode={true}
											/>
											<box
												class={createMemo(
													() => `cc-status-dot ${item.isDefault ? "on" : ""}`,
												)}
												valign={Gtk.Align.CENTER}
											/>
										</box>
									</button>
								)}
							</For>
						</box>
					</Gtk.Revealer>
				</box>
			</box>
		</window>
	);
}
