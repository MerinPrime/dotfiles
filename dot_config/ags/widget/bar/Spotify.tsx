import { Gdk, Gtk } from "ags/gtk4";
import { createEffect } from "gnim";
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
import ProgressCircle from "./ProgressCircle";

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

	const clickControllerPill = new Gtk.GestureClick({ button: 0 });
	clickControllerPill.connect("pressed", () => {
		handleAction(clickControllerPill.get_current_button());
	});

	const clickControllerCircle = new Gtk.GestureClick({ button: 0 });
	clickControllerCircle.connect("pressed", () => {
		handleAction(clickControllerCircle.get_current_button());
	});

	const clickControllerHeart = new Gtk.GestureClick({ button: 0 });
	clickControllerHeart.connect("pressed", () => {
		toggleSpotifyLike();
	});

	let labelWidget: Gtk.Label;

	return (
		<box
			$type="center"
			name="center"
			class="spotify-pill-group"
			spacing={6}
			halign={Gtk.Align.CENTER}
			valign={Gtk.Align.CENTER}
			visible={isSpotifyVisible}
		>
			<button
				class="spotify-circle-btn"
				cursor={pointerCursor}
				valign={Gtk.Align.CENTER}
				visible={hasSpotifyTrack}
				onRealize={(self) => {
					self.add_controller(clickControllerCircle);
				}}
			>
				<ProgressCircle
					progress={spotifySmoothProgress}
					icon={spotifyIconFile}
					size={34}
					iconSize={16}
					strokeWidth={2}
					color="rgba(196, 67, 86, 0.48)"
					bgColor="transparent"
					minPip={0}
					className="spotify"
				/>
			</button>

			<button
				name="custom-spotify"
				cursor={pointerCursor}
				valign={Gtk.Align.FILL}
				vexpand={true}
				onRealize={(self) => {
					self.add_controller(clickControllerPill);
					createEffect(() => {
						if (hasSpotifyTrack()) {
							self.remove_css_class("placeholder");
						} else {
							self.add_css_class("placeholder");
						}
					});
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

			<button
				class="spotify-circle-btn spotify-heart-btn"
				cursor={pointerCursor}
				valign={Gtk.Align.CENTER}
				visible={hasSpotifyTrack}
				onRealize={(self) => {
					self.add_controller(clickControllerHeart);
				}}
			>
				<image
					file={spotifyHeartIconFile}
					pixel_size={16}
					class="spotify-circle-icon"
					valign={Gtk.Align.CENTER}
					halign={Gtk.Align.CENTER}
				/>
			</button>
		</box>
	);
}
