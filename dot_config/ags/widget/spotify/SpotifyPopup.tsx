import GLib from "gi://GLib";
import Pango from "gi://Pango";
import { Astal, Gdk, Gtk } from "ags/gtk4";
import app from "ags/gtk4/app";
import { createEffect, createMemo, createState } from "gnim";
import Backdrop from "../common/Backdrop";
import {
	hasSpotifyTrack,
	seekSpotify,
	spotifyIsPlaying,
	spotifyLengthFormatted,
	spotifyNext,
	spotifyPositionFormatted,
	spotifyPrevious,
	spotifyProgress,
	spotifyTrackArtist,
	spotifyTrackCover,
	spotifyTrackTitle,
	toggleSpotify,
} from "../../services/spotify";

const ICONS_DIR = `${GLib.get_home_dir()}/.config/ags/assets/icons`;

export function SpotifyBackdrop() {
	return (
		<Backdrop
			name="spotify-backdrop"
			targetModal="spotify"
			className="SpotifyBackdrop"
		/>
	);
}

let openTimer: any = null;
let leaveTimer: any = null;
let windowRef: any = null;
let isPinned = false;
const [isRevealed, setIsRevealed] = createState(false);
const [isIslandActive, setIsIslandActive] = createState(false);

export const isSpotifyIslandActive = isIslandActive;

function getSpotifyWindow(): any {
	if (windowRef) return windowRef;
	try {
		windowRef = app.get_window("spotify");
	} catch {}
	return windowRef;
}

export function requestOpenSpotifyIsland(delayMs: number = 60) {
	const hasTrack = hasSpotifyTrack() || spotifyTrackTitle().trim().length > 0;
	if (!hasTrack) return;

	if (leaveTimer) {
		clearTimeout(leaveTimer);
		leaveTimer = null;
	}
	if (openTimer) clearTimeout(openTimer);
	openTimer = setTimeout(() => {
		openTimer = null;
		const win = getSpotifyWindow();
		if (win) {
			setIsIslandActive(true);
			win.set_visible(true);
			GLib.timeout_add(GLib.PRIORITY_DEFAULT, 20, () => {
				setIsRevealed(true);
				return GLib.SOURCE_REMOVE;
			});
		}
	}, delayMs);
}

export function cancelOpenSpotifyIsland() {
	if (openTimer) {
		clearTimeout(openTimer);
		openTimer = null;
	}
}

export function keepSpotifyIslandOpen() {
	cancelOpenSpotifyIsland();
	if (leaveTimer) {
		clearTimeout(leaveTimer);
		leaveTimer = null;
	}
}

export function requestCloseSpotifyIsland(delayMs: number = 180) {
	if (isPinned) return;
	cancelOpenSpotifyIsland();
	if (leaveTimer) clearTimeout(leaveTimer);
	leaveTimer = setTimeout(() => {
		leaveTimer = null;
		if (isPinned) return;
		setIsRevealed(false);
		GLib.timeout_add(GLib.PRIORITY_DEFAULT, 220, () => {
			if (!isRevealed() && !isPinned) {
				const win = getSpotifyWindow();
				if (win) win.set_visible(false);
				setIsIslandActive(false);
			}
			return GLib.SOURCE_REMOVE;
		});
	}, delayMs);
}

export function toggleSpotifyPin() {
	const hasTrack = hasSpotifyTrack() || spotifyTrackTitle().trim().length > 0;
	if (!hasTrack) return;
	isPinned = !isPinned;
	if (isPinned) {
		cancelOpenSpotifyIsland();
		if (leaveTimer) {
			clearTimeout(leaveTimer);
			leaveTimer = null;
		}
		const win = getSpotifyWindow();
		if (win) {
			setIsIslandActive(true);
			win.set_visible(true);
			GLib.timeout_add(GLib.PRIORITY_DEFAULT, 20, () => {
				setIsRevealed(true);
				return GLib.SOURCE_REMOVE;
			});
		}
	} else {
		requestCloseSpotifyIsland(0);
	}
}

export default function SpotifyPopup() {
	const pointerCursor = Gdk.Cursor.new_from_name("pointer", null);
	let progressBarRef: Gtk.ProgressBar | null = null;
	let cardBoxRef: Gtk.Box | null = null;

	const playIconFile = createMemo(() =>
		spotifyIsPlaying()
			? `${ICONS_DIR}/ios-pause.svg`
			: `${ICONS_DIR}/ios-play.svg`,
	);

	const hasCover = createMemo(() => spotifyTrackCover().length > 0);
	const hasNoCover = createMemo(() => spotifyTrackCover().length === 0);

	const progressClick = new Gtk.GestureClick();
	progressClick.connect("pressed", (_gesture, _n, x) => {
		if (progressBarRef) {
			const width = progressBarRef.get_width();
			if (width > 0) {
				seekSpotify(x / width);
			}
		}
	});

	const cardMotion = new Gtk.EventControllerMotion();
	cardMotion.set_propagation_phase(Gtk.PropagationPhase.CAPTURE);
	cardMotion.connect("enter", () => {
		keepSpotifyIslandOpen();
	});
	cardMotion.connect("motion", () => {
		keepSpotifyIslandOpen();
	});
	cardMotion.connect("leave", () => {
		requestCloseSpotifyIsland(180);
	});

	const win = (
		<window
			name="spotify"
			namespace="ags-spotify"
			class="SpotifyPopup"
			layer={Astal.Layer.OVERLAY}
			visible={false}
			exclusivity={Astal.Exclusivity.IGNORE}
			keymode={Astal.Keymode.NONE}
			anchor={Astal.WindowAnchor.TOP}
			margin_top={8}
			application={app}
			can_target={true}
			onRealize={(self: any) => {
				windowRef = self;
				self.connect("notify::visible", () => {
					if (self.visible) {
						setIsRevealed(true);
						setIsIslandActive(true);
					} else {
						setIsRevealed(false);
						setIsIslandActive(false);
						isPinned = false;
					}
				});
			}}
		>
			<box
				name="spotify-card"
				orientation={Gtk.Orientation.VERTICAL}
				can_target={true}
				onRealize={(self: Gtk.Box) => {
					cardBoxRef = self;
					self.add_controller(cardMotion);
				}}
			>
				<revealer
					transitionType={Gtk.RevealerTransitionType.SLIDE_DOWN}
					transitionDuration={220}
					revealChild={isRevealed}
				>
					<box
						orientation={Gtk.Orientation.VERTICAL}
						class="island-expanded-body"
						can_target={true}
					>
						{/* Top block (gap: 14px) */}
						<box orientation={Gtk.Orientation.HORIZONTAL} spacing={14}>
							{/* Cover Art 72x72 */}
							<image
								file={spotifyTrackCover}
								pixel_size={72}
								class="spotify-popup-cover"
								visible={hasCover}
							/>

							<box
								name="spotify-fallback-cover"
								width_request={72}
								height_request={72}
								valign={Gtk.Align.CENTER}
								halign={Gtk.Align.CENTER}
								visible={hasNoCover}
							>
								<image icon_name="media-optical-audio-symbolic" pixel_size={28} />
							</box>

							{/* Right vertical stack: Title + Equalizer, Artist */}
							<box
								orientation={Gtk.Orientation.VERTICAL}
								valign={Gtk.Align.CENTER}
								spacing={4}
								hexpand={true}
							>
								<box orientation={Gtk.Orientation.HORIZONTAL} spacing={8} valign={Gtk.Align.CENTER}>
									<label
										label={spotifyTrackTitle}
										class="spotify-popup-title"
										halign={Gtk.Align.START}
										hexpand={true}
										ellipsize={Pango.EllipsizeMode.END}
										max_width_chars={18}
									/>
									<box class="island-eq-box" valign={Gtk.Align.CENTER} spacing={2}>
										<box class="eq-pip pip-1" />
										<box class="eq-pip pip-2" />
										<box class="eq-pip pip-3" />
										<box class="eq-pip pip-4" />
									</box>
								</box>

								<label
									label={spotifyTrackArtist}
									class="spotify-popup-artist"
									halign={Gtk.Align.START}
									ellipsize={Pango.EllipsizeMode.END}
									max_width_chars={22}
								/>
							</box>
						</box>

						{/* Progress Bar & Timestamps */}
						<box orientation={Gtk.Orientation.VERTICAL} spacing={4} margin_top={12}>
							<Gtk.ProgressBar
								fraction={spotifyProgress}
								class="spotify-progress"
								hexpand={true}
								cursor={pointerCursor}
								onRealize={(self: Gtk.ProgressBar) => {
									progressBarRef = self;
									self.add_controller(progressClick);
								}}
							/>

							<box orientation={Gtk.Orientation.HORIZONTAL}>
								<label
									label={spotifyPositionFormatted}
									class="spotify-popup-time"
									halign={Gtk.Align.START}
								/>
								<label
									label={spotifyLengthFormatted}
									class="spotify-popup-time"
									hexpand={true}
									halign={Gtk.Align.END}
								/>
							</box>
						</box>

						{/* Control Buttons */}
						<box
							orientation={Gtk.Orientation.HORIZONTAL}
							halign={Gtk.Align.CENTER}
							spacing={20}
							margin_top={8}
						>
							<button
								class="spotify-btn"
								cursor={pointerCursor}
								onClicked={spotifyPrevious}
							>
								<image file={`${ICONS_DIR}/ios-prev.svg`} pixel_size={20} />
							</button>

							<button
								class="spotify-play-btn"
								cursor={pointerCursor}
								valign={Gtk.Align.CENTER}
								halign={Gtk.Align.CENTER}
								onClicked={toggleSpotify}
							>
								<image file={playIconFile} pixel_size={20} />
							</button>

							<button
								class="spotify-btn"
								cursor={pointerCursor}
								onClicked={spotifyNext}
							>
								<image file={`${ICONS_DIR}/ios-next.svg`} pixel_size={20} />
							</button>
						</box>
					</box>
				</revealer>
			</box>
		</window>
	);

	windowRef = win;
	return win;
}
