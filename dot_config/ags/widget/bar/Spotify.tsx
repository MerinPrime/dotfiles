import { Gdk, Gtk } from "ags/gtk4";
import Pango from "gi://Pango";
import { createEffect, createMemo } from "gnim";
import {
	hasSpotifyTrack,
	isSpotifyVisible,
	spotifyStatus,
	spotifyTrackArtist,
	spotifyTrackCover,
	spotifyTrackTitle,
	toggleSpotify,
} from "../../services/spotify";
import {
	cancelOpenSpotifyIsland,
	isSpotifyIslandActive,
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
		requestCloseSpotifyIsland(180);
	});

	const hasCover = createMemo(() => spotifyTrackCover().length > 0);
	const hasNoCover = createMemo(() => spotifyTrackCover().length === 0);

	const barText = createMemo(() => {
		const title = spotifyTrackTitle().trim();
		const artist = spotifyTrackArtist().trim();
		if (title && artist) {
			return `${title} — ${artist}`;
		}
		if (title) return title;
		if (artist) return artist;
		return spotifyStatus();
	});

	let boxRef: Gtk.Box | null = null;

	return (
		<box
			$type="center"
			name="center"
			halign={Gtk.Align.CENTER}
			valign={Gtk.Align.CENTER}
			visible={isSpotifyVisible}
			can_target={true}
			onRealize={(self: Gtk.Box) => {
				boxRef = self;
				self.add_controller(motion);
				createEffect(() => {
					if (isSpotifyIslandActive()) {
						self.add_css_class("island-open");
					} else {
						self.remove_css_class("island-open");
					}
				});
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
						requestCloseSpotifyIsland(180);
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
				<box orientation={Gtk.Orientation.HORIZONTAL} valign={Gtk.Align.CENTER} class="bar-spotify-box">
					<image
						file={spotifyTrackCover}
						pixel_size={18}
						class="bar-spotify-cover"
						visible={hasCover}
					/>
					<box
						class="bar-spotify-fallback"
						width_request={18}
						height_request={18}
						valign={Gtk.Align.CENTER}
						halign={Gtk.Align.CENTER}
						visible={hasNoCover}
					>
						<image icon_name="media-optical-audio-symbolic" pixel_size={12} />
					</box>

					<label
						label={barText}
						class="bar-spotify-label"
						ellipsize={Pango.EllipsizeMode.END}
						max_width_chars={26}
					/>

					<box class="bar-spotify-indicator" valign={Gtk.Align.CENTER} spacing={2}>
						<box class="bar-pip pip-1" />
						<box class="bar-pip pip-2" />
						<box class="bar-pip pip-3" />
					</box>
				</box>
			</button>
		</box>
	);
}
