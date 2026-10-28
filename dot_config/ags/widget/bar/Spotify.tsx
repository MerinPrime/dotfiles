import { Gdk, Gtk } from "ags/gtk4";
import { toggleModal } from "../../services/modal";
import {
	isSpotifyVisible,
	spotifyStatus,
	toggleSpotify,
} from "../../services/spotify";

export default function Spotify() {
	const pointerCursor = Gdk.Cursor.new_from_name("pointer", null);

	const clickController = new Gtk.GestureClick({ button: 0 });
	clickController.connect("pressed", (_gesture, _n) => {
		const btn = clickController.get_current_button();
		if (btn === Gdk.BUTTON_SECONDARY) {
			toggleModal("spotify");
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
				}}
			>
				<label label={spotifyStatus} />
			</button>
		</box>
	);
}
