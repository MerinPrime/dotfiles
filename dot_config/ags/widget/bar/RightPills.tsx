import { Gdk, Gtk } from "ags/gtk4";
import GLib from "gi://GLib";
import { createEffect, createState } from "gnim";
import {
	brightness,
	initBrightnessService,
	setBrightness,
} from "../../services/brightness";
import { toggleVpn, vpnStatus } from "../../services/vpn";
import ProgressCircle from "./ProgressCircle";

function VpnPill() {
	const pointerCursor = Gdk.Cursor.new_from_name("pointer", null);

	return (
		<button
			class="right-pill-box vpn-pill-box"
			cursor={pointerCursor}
			valign={Gtk.Align.CENTER}
			tooltipText="VPN"
			onClicked={() => {
				void toggleVpn();
			}}
			onRealize={(self: Gtk.Button) => {
				createEffect(() => {
					if (vpnStatus() === "connected") {
						self.add_css_class("active");
					} else {
						self.remove_css_class("active");
					}
				});
			}}
		>
			<image
				icon_name="network-vpn-symbolic"
				pixel_size={15}
				class="right-pill-icon"
				valign={Gtk.Align.CENTER}
				halign={Gtk.Align.CENTER}
			/>
		</button>
	);
}

function BrightnessPill({ connector }: { connector: string | null }) {
	const [hovered, setHovered] = createState(false);
	const [displayRing, setDisplayRing] = createState(0);

	let enterTimer: any = null;
	let leaveTimer: any = null;
	let animSourceId: any = null;
	let currentVal = 0;
	let lastTime = Date.now();
	let scaleRef: Gtk.Scale | null = null;
	let updatingFromState = false;

	const startRingAnim = () => {
		if (animSourceId) return;
		lastTime = Date.now();
		animSourceId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 16, () => {
			const now = Date.now();
			const dt = Math.min(0.1, (now - lastTime) / 1000);
			lastTime = now;

			const target = hovered() ? Math.max(0.02, brightness()) : 0;
			const diff = target - currentVal;

			if (Math.abs(diff) < 0.002) {
				currentVal = target;
				setDisplayRing(currentVal);
				animSourceId = null;
				return GLib.SOURCE_REMOVE;
			}

			currentVal += diff * (1 - Math.exp(-dt * 9.0));
			setDisplayRing(currentVal);
			return GLib.SOURCE_CONTINUE;
		});
	};

	createEffect(() => {
		hovered();
		brightness();
		startRingAnim();
	});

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
			}, 120);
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

	const scrollController = new Gtk.EventControllerScroll({
		flags: Gtk.EventControllerScrollFlags.VERTICAL,
	});
	scrollController.connect("scroll", (_ctrl, _dx, dy) => {
		const step = dy < 0 ? 0.05 : -0.05;
		setBrightness(brightness() + step, connector);
		return true;
	});

	return (
		<box
			class="right-pill-box brightness-pill-box"
			valign={Gtk.Align.CENTER}
			onRealize={(self: Gtk.Box) => {
				self.add_controller(motion);
				self.add_controller(scrollController);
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
				<Gtk.Scale
					class="brightness-scale"
					orientation={Gtk.Orientation.HORIZONTAL}
					draw_value={false}
					valign={Gtk.Align.CENTER}
					width_request={76}
					onRealize={(self: Gtk.Scale) => {
						scaleRef = self;
						self.set_range(0, 100);
						self.set_increments(5, 10);
						self.set_value(Math.round(brightness() * 100));

						self.connect("value-changed", () => {
							if (updatingFromState) return;
							setBrightness(self.get_value() / 100, connector);
						});

						createEffect(() => {
							const pct = Math.round(brightness() * 100);
							if (scaleRef && Math.abs(scaleRef.get_value() - pct) > 0.5) {
								updatingFromState = true;
								scaleRef.set_value(pct);
								updatingFromState = false;
							}
						});
					}}
				/>
			</revealer>
			<ProgressCircle
				progress={displayRing}
				icon="display-brightness-symbolic"
				size={34}
				iconSize={15}
				strokeWidth={2}
				color="rgba(196, 67, 86, 0.48)"
				bgColor="transparent"
				minPip={0}
				showArc={() => displayRing() > 0.005}
				className="brightness"
			/>
		</box>
	);
}

export default function RightPills({
	gdkmonitor,
}: {
	gdkmonitor?: Gdk.Monitor;
}) {
	const connector = gdkmonitor?.get_connector?.() ?? null;
	initBrightnessService(connector);

	return (
		<box class="right-pills-standalone" valign={Gtk.Align.CENTER}>
			<VpnPill />
			<BrightnessPill connector={connector} />
		</box>
	);
}
