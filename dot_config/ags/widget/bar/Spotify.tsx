import { Gdk, Gtk } from "ags/gtk4";
import { createEffect } from "gnim";
import Cairo from "gi://cairo?version=1.0";
import { toggleModal } from "../../services/modal";
import {
	hasSpotifyTrack,
	isSpotifyVisible,
	spotifyIconFile,
	spotifyIsPlaying,
	spotifySmoothProgress,
	spotifyStatus,
	toggleSpotify,
} from "../../services/spotify";
import { NUM_BARS, initCavaService } from "../../services/cava";
import {
	initSpotifyLikeBridge,
	spotifyHeartIconFile,
	toggleSpotifyLike,
} from "../../services/spotifyLike";

export default function Spotify() {
	const pointerCursor = Gdk.Cursor.new_from_name("pointer", null);

	// Initialize cava audio visualizer
	initCavaService();

	// Initialize Spicetify like bridge
	initSpotifyLikeBridge();

	function handleAction(btn: number) {
		if (btn === Gdk.BUTTON_SECONDARY) {
			if (hasSpotifyTrack()) {
				toggleModal("spotify");
			}
		} else {
			toggleSpotify();
		}
	}

	const clickControllerText = new Gtk.GestureClick({ button: 0 });
	clickControllerText.connect("pressed", () => {
		handleAction(clickControllerText.get_current_button());
	});

	let labelWidget: Gtk.Label;
	let drawingAreaWidget: Gtk.DrawingArea;

	return (
		<overlay
			name="custom-spotify"
			class="spotify-monolith"
			halign={Gtk.Align.CENTER}
			valign={Gtk.Align.CENTER}
			visible={isSpotifyVisible}
			onRealize={(self: Gtk.Overlay) => {
				createEffect(() => {
					if (hasSpotifyTrack()) {
						self.remove_css_class("placeholder");
					} else {
						self.add_css_class("placeholder");
					}
				});
			}}
		>
			<box
				class="spotify-monolith-content"
				valign={Gtk.Align.CENTER}
				halign={Gtk.Align.CENTER}
			>
				{/* Left Play/Pause button */}
				<button
					class="spotify-monolith-btn spotify-play-btn"
					cursor={pointerCursor}
					valign={Gtk.Align.CENTER}
					visible={hasSpotifyTrack}
					onClicked={() => toggleSpotify()}
				>
					<image
						file={spotifyIconFile}
						pixel_size={16}
						valign={Gtk.Align.CENTER}
						halign={Gtk.Align.CENTER}
					/>
				</button>

				{/* Center content: Text & CAVA equalizer bars */}
				<button
					class="spotify-monolith-text-btn"
					cursor={pointerCursor}
					valign={Gtk.Align.FILL}
					vexpand={true}
					onRealize={(self) => {
						self.add_controller(clickControllerText);
					}}
				>
					<overlay
						valign={Gtk.Align.FILL}
						vexpand={true}
						halign={Gtk.Align.CENTER}
						onRealize={(self: Gtk.Overlay) => {
							if (labelWidget) {
								try {
									self.set_measure_overlay(labelWidget, true);
								} catch {}
							}
						}}
					>
						{/* Layer 1: CAVA bars bouncing from bottom */}
						<box
							class="spotify-bars-container"
							valign={Gtk.Align.END}
							halign={Gtk.Align.FILL}
							hexpand={true}
							homogeneous={true}
							visible={hasSpotifyTrack}
						>
							{Array.from({ length: NUM_BARS }, (_, i) => (
								<box
									name={`cava-bar-${i}`}
									class="spotify-bar-pip"
									valign={Gtk.Align.END}
									halign={Gtk.Align.CENTER}
									onRealize={(self: Gtk.Box) => {
										createEffect(() => {
											if (spotifyIsPlaying()) {
												self.add_css_class("playing");
											} else {
												self.remove_css_class("playing");
											}
										});
									}}
								/>
							))}
						</box>

						{/* Layer 2: Track Title / Placeholder */}
						<label
							$type="overlay"
							label={spotifyStatus}
							valign={Gtk.Align.CENTER}
							halign={Gtk.Align.CENTER}
							onRealize={(self: Gtk.Label) => {
								labelWidget = self;
								try {
									const parent = self.get_parent() as Gtk.Overlay;
									if (parent && parent.set_measure_overlay) {
										parent.set_measure_overlay(self, true);
									}
								} catch {}
							}}
						/>
					</overlay>
				</button>

				{/* Right Heart (Like) button */}
				<button
					class="spotify-monolith-btn spotify-heart-btn"
					cursor={pointerCursor}
					valign={Gtk.Align.CENTER}
					visible={hasSpotifyTrack}
					onClicked={() => toggleSpotifyLike()}
				>
					<image
						file={spotifyHeartIconFile}
						pixel_size={16}
						valign={Gtk.Align.CENTER}
						halign={Gtk.Align.CENTER}
					/>
				</button>
			</box>

			{/* Full-width bottom progress line across the entire monolith */}
			<drawingarea
				$type="overlay"
				valign={Gtk.Align.END}
				halign={Gtk.Align.FILL}
				hexpand={false}
				vexpand={false}
				contentHeight={3}
				visible={hasSpotifyTrack}
				onRealize={(self: Gtk.DrawingArea) => {
					drawingAreaWidget = self;
					try {
						self.set_can_target(false);
					} catch {}
					try {
						const parent = self.get_parent() as Gtk.Overlay;
						if (parent && parent.set_measure_overlay) {
							parent.set_measure_overlay(self, false);
						}
					} catch {}
					self.set_draw_func((_area, cr: any, w, h) => {
						const prog = Math.max(0, Math.min(1, spotifySmoothProgress() || 0));
						if (prog <= 0.005) return;

						const lineY = h - 1.5;
						const barH = 2.0;

						// Only filled active progress line, stretched across monolith
						cr.setLineWidth(barH);
						try {
							cr.setLineCap(Cairo.LineCap.ROUND);
						} catch {}
						cr.setSourceRGBA(196 / 255, 67 / 255, 86 / 255, 0.85);
						cr.moveTo(16, lineY);
						cr.lineTo(16 + (w - 32) * prog, lineY);
						cr.stroke();
					});

					createEffect(() => {
						spotifySmoothProgress();
						self.queue_draw();
					});
				}}
			/>
		</overlay>
	);
}
