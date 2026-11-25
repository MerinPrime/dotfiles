import GLib from "gi://GLib";
import Pango from "gi://Pango";
import { Astal, Gdk, Gtk } from "ags/gtk4";
import app from "ags/gtk4/app";
import { createEffect, createMemo } from "gnim";
import Backdrop from "../common/Backdrop";
import {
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

export default function SpotifyPopup() {
	const pointerCursor = Gdk.Cursor.new_from_name("pointer", null);
	const cardProvider = new Gtk.CssProvider();
	let windowRef: any = null;
	let cardRef: Gtk.Box | null = null;
	let progressBarRef: Gtk.ProgressBar | null = null;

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
		const bgColor = hexToRgba(spotifyTrackBgColor(), 0.80);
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

	return (
		<window
			name="spotify"
			namespace="ags-spotify"
			class="SpotifyPopup"
			layer={Astal.Layer.OVERLAY}
			visible={false}
			exclusivity={Astal.Exclusivity.IGNORE}
			keymode={Astal.Keymode.NONE}
			anchor={Astal.WindowAnchor.TOP}
			margin_top={68}
			application={app}
			onRealize={(self: any) => {
				windowRef = self;
				Gtk.StyleContext.add_provider_for_display(
					Gdk.Display.get_default()!,
					cardProvider,
					Gtk.STYLE_PROVIDER_PRIORITY_USER + 10,
				);
				self.connect("notify::visible", () => {
					if (!self.visible) {
						if (cardRef) cardRef.remove_css_class("open");
					} else if (cardRef) {
						cardRef.remove_css_class("open");
						GLib.timeout_add(GLib.PRIORITY_DEFAULT, 15, () => {
							if (cardRef) cardRef.add_css_class("open");
							return GLib.SOURCE_REMOVE;
						});
					}

					const backdrop = app.get_window("spotify-backdrop");
					if (backdrop && backdrop.visible !== self.visible) {
						backdrop.set_visible(self.visible);
					}
				});
			}}
		>
			<box
				name="spotify-card"
				orientation={Gtk.Orientation.VERTICAL}
				width_request={360}
				onRealize={(self: Gtk.Box) => {
					cardRef = self;
					self
						.get_style_context()
						.add_provider(cardProvider, Gtk.STYLE_PROVIDER_PRIORITY_USER);
				}}
			>
				<box orientation={Gtk.Orientation.HORIZONTAL} spacing={14}>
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
					margin_top={2}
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
		</window>
	);
}
