import { Gdk, Gtk } from "ags/gtk4";
import { createEffect } from "gnim";
import {
	hasSpotifyTrack,
	isSpotifyVisible,
	spotifyStatus,
	toggleSpotify,
} from "../../services/spotify";
import {
	cancelOpenSpotifyIsland,
	requestCloseSpotifyIsland,
	requestOpenSpotifyIsland,
	toggleSpotifyPin,
} from "../spotify/SpotifyPopup";

export default function Spotify() {
	const pointerCursor = Gdk.Cursor.new_from_name("pointer", null);

	const clickController = new Gtk.GestureClick({ button: 0 });
	clickController.connect("pressed", (_gesture, _n) => {
		const btn = clickController.get_current_button();
		if (btn === Gdk.BUTTON_SECONDARY) {
			if (hasSpotifyTrack()) {
				toggleSpotifyPin();
			}
		} else {
			toggleSpotify();
		}
	});

	const motion = new Gtk.EventControllerMotion();
	motion.connect("enter", () => {
		requestOpenSpotifyIsland(130);
	});
	motion.connect("leave", () => {
		cancelOpenSpotifyIsland();
		requestCloseSpotifyIsland(260);
	});

	return (
		<box
			$type="center"
			name="center"
			halign={Gtk.Align.CENTER}
			valign={Gtk.Align.CENTER}
			visible={isSpotifyVisible}
			onRealize={(self) => {
				self.add_controller(motion);
			}}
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
				<label label={spotifyStatus} />
			</button>
		</box>
	);
}
