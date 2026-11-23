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
	spotifyTrackAlbum,
	spotifyTrackArtist,
	spotifyTrackBgColor,
	spotifyTrackBgCover,
	spotifyTrackColor,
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

function hexToRgba(hex: string, alpha: number = 0.65): string {
	if (!hex || !hex.startsWith("#")) return `rgba(26, 26, 36, ${alpha})`;
	const cleanHex = hex.replace("#", "");
	if (cleanHex.length === 6) {
		const r = parseInt(cleanHex.substring(0, 2), 16);
		const g = parseInt(cleanHex.substring(2, 4), 16);
		const b = parseInt(cleanHex.substring(4, 6), 16);
		return `rgba(${r}, ${g}, ${b}, ${alpha})`;
	}
	return `rgba(26, 26, 36, ${alpha})`;
}

let openTimer: any = null;
let leaveTimer: any = null;
let windowRef: any = null;
let isPinned = false;
const [isRevealed, setIsRevealed] = createState(false);

function getSpotifyWindow(): any {
	if (windowRef) return windowRef;
	try {
		windowRef = app.get_window("spotify");
	} catch {}
	return windowRef;
}

export function requestOpenSpotifyIsland(delayMs: number = 80) {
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

export function requestCloseSpotifyIsland(delayMs: number = 300) {
	if (isPinned) return;
	cancelOpenSpotifyIsland();
	if (leaveTimer) clearTimeout(leaveTimer);
	leaveTimer = setTimeout(() => {
		leaveTimer = null;
		if (isPinned) return;
		setIsRevealed(false);
		GLib.timeout_add(GLib.PRIORITY_DEFAULT, 320, () => {
			if (!isRevealed() && !isPinned) {
				const win = getSpotifyWindow();
				if (win) win.set_visible(false);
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
	const cardProvider = new Gtk.CssProvider();
	let progressBarRef: Gtk.ProgressBar | null = null;
	let cardBoxRef: Gtk.Box | null = null;

	const display = Gdk.Display.get_default();
	if (display) {
		Gtk.StyleContext.add_provider_for_display(
			display,
			cardProvider,
			800,
		);
	}

	createEffect(() => {
		const color = spotifyTrackColor();
		const bgColor = hexToRgba(spotifyTrackBgColor(), 0.85);
		const bgCover = spotifyTrackBgCover();
		const bgCss = bgCover
			? `
        background-color: transparent;
        background-image: url('file://${bgCover}');
        background-size: 100% 100%;
        background-position: center;
        background-repeat: no-repeat;
      `
			: `
        background-color: ${bgColor};
        background-image: none;
      `;

		cardProvider.load_from_string(`
      #spotify-card {
        ${bgCss}
      }
      progressbar.spotify-progress progress,
      .spotify-progress progress,
      #spotify-card progressbar progress,
      #spotify-card progress {
        background-color: ${color};
        background-image: none;
        background: ${color};
        border-radius: 3px;
        min-height: 5px;
      }
    `);
	});

	const playIconFile = createMemo(() =>
		spotifyIsPlaying()
			? `${ICONS_DIR}/ios-pause.svg`
			: `${ICONS_DIR}/ios-play.svg`,
	);

	const hasAlbum = createMemo(() => {
		const alb = spotifyTrackAlbum();
		const tit = spotifyTrackTitle();
		return alb.length > 0 && alb !== tit;
	});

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
		requestCloseSpotifyIsland(300);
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
				Gtk.StyleContext.add_provider_for_display(
					Gdk.Display.get_default()!,
					cardProvider,
					Gtk.STYLE_PROVIDER_PRIORITY_USER + 10,
				);
				self.connect("notify::visible", () => {
					if (self.visible) {
						setIsRevealed(true);
					} else {
						setIsRevealed(false);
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
					self
						.get_style_context()
						.add_provider(cardProvider, Gtk.STYLE_PROVIDER_PRIORITY_USER);
					createEffect(() => {
						if (isRevealed()) {
							self.add_css_class("expanded");
						} else {
							self.remove_css_class("expanded");
						}
					});
				}}
			>
				{/* Compact Island Header */}
				<box
					name="island-header"
					orientation={Gtk.Orientation.HORIZONTAL}
					valign={Gtk.Align.CENTER}
					spacing={10}
					cursor={pointerCursor}
					can_target={true}
					onRealize={(self: Gtk.Box) => {
						const headerClick = new Gtk.GestureClick();
						headerClick.connect("pressed", () => toggleSpotify());
						self.add_controller(headerClick);
					}}
				>
					<image
						file={spotifyTrackCover}
						pixel_size={22}
						class="island-header-cover"
						visible={hasCover}
					/>
					<box
						class="island-header-fallback-cover"
						width_request={22}
						height_request={22}
						valign={Gtk.Align.CENTER}
						halign={Gtk.Align.CENTER}
						visible={hasNoCover}
					>
						<image icon_name="media-optical-audio-symbolic" pixel_size={14} />
					</box>

					<label
						label={spotifyTrackTitle}
						class="island-header-title"
						hexpand={true}
						halign={Gtk.Align.START}
						ellipsize={Pango.EllipsizeMode.END}
						max_width_chars={26}
					/>

					<box class="island-wave-box" valign={Gtk.Align.CENTER} spacing={3}>
						<box
							class="wave-pip pip-1"
							onRealize={(self: Gtk.Box) => {
								createEffect(() => {
									if (spotifyIsPlaying()) self.add_css_class("playing");
									else self.remove_css_class("playing");
								});
							}}
						/>
						<box
							class="wave-pip pip-2"
							onRealize={(self: Gtk.Box) => {
								createEffect(() => {
									if (spotifyIsPlaying()) self.add_css_class("playing");
									else self.remove_css_class("playing");
								});
							}}
						/>
						<box
							class="wave-pip pip-3"
							onRealize={(self: Gtk.Box) => {
								createEffect(() => {
									if (spotifyIsPlaying()) self.add_css_class("playing");
									else self.remove_css_class("playing");
								});
							}}
						/>
					</box>
				</box>

				{/* Smooth Revealer Body */}
				<revealer
					transitionType={Gtk.RevealerTransitionType.SLIDE_DOWN}
					transitionDuration={300}
					revealChild={isRevealed}
				>
					<box orientation={Gtk.Orientation.VERTICAL} class="island-expanded-body" can_target={true}>
						<box orientation={Gtk.Orientation.HORIZONTAL} spacing={14} margin_top={12}>
							<image
								file={spotifyTrackCover}
								pixel_size={96}
								class="spotify-popup-cover"
								visible={hasCover}
							/>

							<box
								name="spotify-fallback-cover"
								width_request={96}
								height_request={96}
								valign={Gtk.Align.CENTER}
								halign={Gtk.Align.CENTER}
								visible={hasNoCover}
							>
								<image icon_name="media-optical-audio-symbolic" pixel_size={36} />
							</box>

							<box
								orientation={Gtk.Orientation.VERTICAL}
								valign={Gtk.Align.CENTER}
								spacing={4}
								hexpand={true}
							>
								<label
									label={spotifyTrackTitle}
									class="spotify-popup-title"
									halign={Gtk.Align.START}
									ellipsize={Pango.EllipsizeMode.END}
									max_width_chars={20}
								/>
								<label
									label={spotifyTrackArtist}
									class="spotify-popup-artist"
									halign={Gtk.Align.START}
									ellipsize={Pango.EllipsizeMode.END}
									max_width_chars={22}
								/>
								<label
									label={spotifyTrackAlbum}
									class="spotify-popup-album"
									halign={Gtk.Align.START}
									ellipsize={Pango.EllipsizeMode.END}
									max_width_chars={24}
									visible={hasAlbum}
								/>
							</box>
						</box>

						<box orientation={Gtk.Orientation.VERTICAL} spacing={4} margin_top={14}>
							<Gtk.ProgressBar
								fraction={spotifyProgress}
								class="spotify-progress"
								hexpand={true}
								cursor={pointerCursor}
								onRealize={(self: Gtk.ProgressBar) => {
									progressBarRef = self;
									self.get_style_context().add_provider(cardProvider, 800);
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

						<box
							orientation={Gtk.Orientation.HORIZONTAL}
							halign={Gtk.Align.CENTER}
							spacing={36}
							margin_top={4}
						>
							<button
								class="spotify-btn"
								cursor={pointerCursor}
								onClicked={spotifyPrevious}
							>
								<image file={`${ICONS_DIR}/ios-prev.svg`} pixel_size={24} />
							</button>

							<button
								class="spotify-btn"
								cursor={pointerCursor}
								onClicked={toggleSpotify}
							>
								<image file={playIconFile} pixel_size={30} />
							</button>

							<button
								class="spotify-btn"
								cursor={pointerCursor}
								onClicked={spotifyNext}
							>
								<image file={`${ICONS_DIR}/ios-next.svg`} pixel_size={24} />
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
