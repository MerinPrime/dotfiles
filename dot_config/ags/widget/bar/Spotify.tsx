import { Gdk, Gtk } from "ags/gtk4";
import { createEffect } from "gnim";
import { toggleModal } from "../../services/modal";
import {
	hasSpotifyTrack,
	isSpotifyVisible,
	spotifyIsPlaying,
	spotifyStatus,
	toggleSpotify,
} from "../../services/spotify";
import { NUM_BARS, initCavaService } from "../../services/cava";

export default function Spotify() {
	const pointerCursor = Gdk.Cursor.new_from_name("pointer", null);

	// Initialize cava audio visualizer
	initCavaService();

	const clickController = new Gtk.GestureClick({ button: 0 });
	clickController.connect("pressed", (_gesture, _n) => {
		const btn = clickController.get_current_button();
		if (btn === Gdk.BUTTON_SECONDARY) {
			if (hasSpotifyTrack()) {
				toggleModal("spotify");
			}
		} else {
			toggleSpotify();
		}
	});

	return (
		<box
			$type="center"
			name="center"
			halign={Gtk.Align.CENTER}
			valign={Gtk.Align.CENTER}
			visible={isSpotifyVisible}
		>
			<button
				name="custom-spotify"
				cursor={pointerCursor}
				onRealize={(self) => {
					self.add_controller(clickController);
					createEffect(() => {
						if (hasSpotifyTrack()) {
							self.remove_css_class("placeholder");
						} else {
							self.add_css_class("placeholder");
						}
					});
				}}
			>
				<box orientation={Gtk.Orientation.VERTICAL} valign={Gtk.Align.CENTER}>
					<label label={spotifyStatus} halign={Gtk.Align.CENTER} />
					<box
						class="spotify-bars-container"
						valign={Gtk.Align.CENTER}
						halign={Gtk.Align.FILL}
						hexpand={true}
						homogeneous={true}
						visible={hasSpotifyTrack}
					>
						{Array.from({ length: NUM_BARS }, (_, i) => (
							<box
								name={`cava-bar-${i}`}
								class="spotify-bar-pip"
								valign={Gtk.Align.CENTER}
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
				</box>
			</button>
		</box>
	);
}
