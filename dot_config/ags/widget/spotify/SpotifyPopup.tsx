import GLib from "gi://GLib";
import Pango from "gi://Pango";
import { Astal, Gdk, Gtk } from "ags/gtk4";
import app from "ags/gtk4/app";
import { createEffect, createMemo, createState } from "gnim";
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

export default function SpotifyPopup() {
	const pointerCursor = Gdk.Cursor.new_from_name("pointer", null);
	const [isOpen, setIsOpen] = createState(false);
	let openTimer: number | null = null;
	let progressCanvasRef: Gtk.DrawingArea | null = null;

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
			margin_top={60}
			application={app}
			onRealize={(self: any) => {
				self.connect("notify::visible", () => {
					if (openTimer !== null) {
						GLib.source_remove(openTimer);
						openTimer = null;
					}
					if (!self.visible) {
						setIsOpen(false);
					} else {
						setIsOpen(false);
						openTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 15, () => {
							openTimer = null;
							setIsOpen(true);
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
				class={createMemo(() =>
					`${isOpen() ? "open " : ""}${spotifyIsPlaying() ? "playing" : ""}`.trim(),
				)}
				orientation={Gtk.Orientation.VERTICAL}
				width_request={350}
			>
				<box orientation={Gtk.Orientation.HORIZONTAL} spacing={14}>
					<box
						class="spotify-cover-wrap"
						width_request={88}
						height_request={88}
						overflow={Gtk.Overflow.HIDDEN}
						valign={Gtk.Align.CENTER}
						visible={hasCover}
					>
						<image
							file={spotifyTrackCover}
							pixel_size={88}
							class="spotify-popup-cover"
						/>
					</box>

					<box
						name="spotify-fallback-cover"
						width_request={88}
						height_request={88}
						valign={Gtk.Align.CENTER}
						halign={Gtk.Align.CENTER}
						visible={hasNoCover}
					>
						<image icon_name="media-optical-audio-symbolic" pixel_size={34} />
					</box>

					<box
						orientation={Gtk.Orientation.VERTICAL}
						valign={Gtk.Align.CENTER}
						spacing={3}
						hexpand={true}
					>
						<label
							label={spotifyTrackTitle}
							class="spotify-popup-title"
							halign={Gtk.Align.START}
							ellipsize={Pango.EllipsizeMode.END}
							max_width_chars={21}
						/>
						<label
							label={spotifyTrackArtist}
							class="spotify-popup-artist"
							halign={Gtk.Align.START}
							ellipsize={Pango.EllipsizeMode.END}
							max_width_chars={24}
						/>
						<label
							label={spotifyTrackAlbum}
							class="spotify-popup-album"
							halign={Gtk.Align.START}
							ellipsize={Pango.EllipsizeMode.END}
							max_width_chars={26}
							visible={hasAlbum}
						/>
					</box>
				</box>

				<box orientation={Gtk.Orientation.VERTICAL} spacing={4} margin_top={14}>
					<drawingarea
						class="spotify-progress-canvas"
						cursor={pointerCursor}
						contentHeight={16}
						hexpand={true}
						onRealize={(self: Gtk.DrawingArea) => {
							progressCanvasRef = self;

							const seekFromX = (x: number) => {
								const w = self.get_width();
								if (w <= 0) return;
								const norm = Math.max(0, Math.min(1, x / w));
								seekSpotify(norm);
							};

							let dragStartX = 0;
							const drag = new Gtk.GestureDrag();
							drag.connect("drag-begin", (_g, startX) => {
								dragStartX = startX;
								seekFromX(startX);
							});
							drag.connect("drag-update", (_g, offsetX) => {
								seekFromX(dragStartX + offsetX);
							});
							self.add_controller(drag);

							self.set_draw_func((_area, cr: any, w: number, h: number) => {
								const barH = 4;
								const r = barH / 2;
								const y = (h - barH) / 2;
								const trackW = Math.max(1, w);
								const val = Math.max(0, Math.min(1, spotifyProgress()));

								const drawPill = (
									px: number,
									py: number,
									pw: number,
									ph: number,
									pr: number,
								) => {
									cr.newSubPath();
									cr.arc(px + pw - pr, py + pr, pr, -Math.PI / 2, Math.PI / 2);
									cr.arc(px + pr, py + pr, pr, Math.PI / 2, (3 * Math.PI) / 2);
									cr.closePath();
								};

								cr.setSourceRGBA(1, 1, 1, 0.1);
								drawPill(0, y, trackW, barH, r);
								cr.fill();

								if (val > 0.004) {
									const fillW = Math.max(barH, trackW * val);
									cr.setSourceRGBA(196 / 255, 67 / 255, 86 / 255, 0.78);
									drawPill(0, y, fillW, barH, r);
									cr.fill();
								}
							});

							createEffect(() => {
								spotifyProgress();
								progressCanvasRef?.queue_draw();
							});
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
					valign={Gtk.Align.CENTER}
					spacing={32}
					margin_top={4}
				>
					<button
						class="spotify-btn"
						cursor={pointerCursor}
						onClicked={spotifyPrevious}
					>
						<image file={`${ICONS_DIR}/ios-prev.svg`} pixel_size={22} />
					</button>

					<button
						class="spotify-btn"
						cursor={pointerCursor}
						onClicked={toggleSpotify}
					>
						<image file={playIconFile} pixel_size={28} />
					</button>

					<button
						class="spotify-btn"
						cursor={pointerCursor}
						onClicked={spotifyNext}
					>
						<image file={`${ICONS_DIR}/ios-next.svg`} pixel_size={22} />
					</button>
				</box>
			</box>
		</window>
	);
}
