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
			toggleSpotifyPin();
		} else {
			toggleSpotify();
		}
	});

	const motion = new Gtk.EventControllerMotion();
	motion.set_propagation_phase(Gtk.PropagationPhase.CAPTURE);
	motion.connect("enter", () => {
		requestOpenSpotifyIsland(60);
	});
	motion.connect("leave", () => {
		cancelOpenSpotifyIsland();
		requestCloseSpotifyIsland(300);
	});

	return (
		<box
			$type="center"
			name="center"
			halign={Gtk.Align.CENTER}
			valign={Gtk.Align.CENTER}
			visible={isSpotifyVisible}
			can_target={true}
			onRealize={(self: Gtk.Box) => {
				self.add_controller(motion);
			}}
		>
			<button
				name="custom-spotify"
				cursor={pointerCursor}
				can_target={true}
				onRealize={(self: Gtk.Button) => {
					self.add_controller(clickController);

					const btnMotion = new Gtk.EventControllerMotion();
					btnMotion.set_propagation_phase(Gtk.PropagationPhase.CAPTURE);
					btnMotion.connect("enter", () => {
						requestOpenSpotifyIsland(60);
					});
					btnMotion.connect("leave", () => {
						cancelOpenSpotifyIsland();
						requestCloseSpotifyIsland(300);
					});
					self.add_controller(btnMotion);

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
