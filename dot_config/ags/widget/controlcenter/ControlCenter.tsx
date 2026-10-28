import GLib from "gi://GLib?version=2.0";
import { Astal, Gdk, Gtk } from "ags/gtk4";
import app from "ags/gtk4/app";
import { createPoll } from "ags/time";
import { createMemo, createState, For } from "gnim";
import { toggleVpn, vpnStatus } from "../../services/amneziawg";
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
	const click = new Gtk.GestureClick({ button: 0 });
	click.connect("pressed", () => {
		toggleModal("controlcenter");
	});

	return (
		<window
			name="controlcenter-backdrop"
			namespace="ags-backdrop"
			class="ControlCenterBackdrop"
			layer={Astal.Layer.OVERLAY}
			visible={false}
			exclusivity={Astal.Exclusivity.IGNORE}
			anchor={
				Astal.WindowAnchor.TOP |
				Astal.WindowAnchor.BOTTOM |
				Astal.WindowAnchor.LEFT |
				Astal.WindowAnchor.RIGHT
			}
			application={app}
			can_target={true}
			onRealize={(self: any) => {
				if (self?.add_controller) {
					self.add_controller(click);
				}
			}}
		>
			<box hexpand={true} vexpand={true} can_target={true} />
		</window>
	);
}

export default function ControlCenter() {
	const pointerCursor = Gdk.Cursor.new_from_name("pointer", null);
	const dateStr = createPoll("", 60000, "date '+%A, %d %B'");

	const [showBtList, setShowBtList] = createState(false);
	let wasActive = false;
	let cardRef: any = null;

	const keyController = new Gtk.EventControllerKey();
	keyController.connect("key-pressed", (_ctrl, keyval) => {
		if (keyval === Gdk.KEY_Escape) {
			toggleModal("controlcenter");
			return true;
		}
		return false;
	});

	return (
		<window
			name="controlcenter"
			namespace="ags-controlcenter"
			class="ControlCenterWindow"
			layer={Astal.Layer.OVERLAY}
			visible={false}
			keymode={Astal.Keymode.ON_DEMAND}
			exclusivity={Astal.Exclusivity.IGNORE}
			anchor={Astal.WindowAnchor.TOP | Astal.WindowAnchor.RIGHT}
			margin_top={60}
			margin_right={16}
			application={app}
			onRealize={(self: any) => {
				if (self?.add_controller) {
					self.add_controller(keyController);
				}
				self.connect("notify::is-active", () => {
					if (self.is_active) {
						wasActive = true;
					} else if (wasActive && self.visible) {
						wasActive = false;
						toggleModal("controlcenter");
					}
				});
				self.connect("notify::visible", () => {
					if (!self.visible) {
						wasActive = false;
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
									label="Amnezia"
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

					<Gtk.Scale
						orientation={Gtk.Orientation.HORIZONTAL}
						hexpand={true}
						draw_value={false}
						round_digits={2}
						cursor={pointerCursor}
						class="cc-volume-scale"
						onRealize={(self: Gtk.Scale) => {
							self.set_range(0, 1);
							self.set_increments(0.05, 0.1);
							self.set_value(volume());
							self.connect("value-changed", () => {
								setAudioVolume(self.get_value());
							});
						}}
					/>
				</box>
			</box>
		</window>
	);
}
