import GLib from "gi://GLib";
import Pango from "gi://Pango";
import { Astal, Gdk, Gtk } from "ags/gtk4";
import app from "ags/gtk4/app";
import { createEffect, createMemo } from "gnim";
import { initCavaService, cavaHeights } from "../../services/cava";
import {
	collapseSpotifyIsland,
	expandSpotifyIsland,
	spotifyExpandedMonitor,
} from "../../services/modal";
import {
	hasSpotifyTrack,
	isSpotifyVisible,
	seekSpotify,
	spotifyIsPlaying,
	spotifyLengthFormatted,
	spotifyNext,
	spotifyPositionFormatted,
	spotifyPrevious,
	spotifyProgress,
	spotifyStatus,
	spotifyTrackAlbum,
	spotifyTrackArtist,
	spotifyTrackCover,
	spotifyTrackTitle,
	toggleSpotify,
} from "../../services/spotify";

const ICONS_DIR = `${GLib.get_home_dir()}/.config/ags/assets/icons`;

const COLLAPSED_H = 34;
const MIN_COLLAPSED_W = 64;
const MAX_COLLAPSED_W = 420;
const EXPANDED_W = 372;
const FALLBACK_EXPANDED_H = 172;

export default function SpotifyPopup(gdkmonitor: Gdk.Monitor) {
	const connector = gdkmonitor.get_connector() ?? "default";
	const pointerCursor = Gdk.Cursor.new_from_name("pointer", null);

	// Initialize cava audio visualizer (idempotent across monitors)
	initCavaService();

	const isExpanded = createMemo(() => spotifyExpandedMonitor() === connector);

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

	// Widget refs for VSync spring morphing
	let winRef: Astal.Window | null = null;
	let sizerRef: Gtk.Box | null = null;
	let compactBoxRef: Gtk.Box | null = null;
	let compactLabelRef: Gtk.Label | null = null;
	let lastCompactText = "";
	let lastCompactTrackKey = "";
	let compactFadeTimer: number | null = null;

	let infoBoxRef: Gtk.Box | null = null;
	let titleLabelRef: Gtk.Label | null = null;
	let artistLabelRef: Gtk.Label | null = null;
	let albumLabelRef: Gtk.Label | null = null;
	let lastInfoKey = "";
	let infoFadeTimer: number | null = null;

	let expandedBoxRef: Gtk.Box | null = null;
	let cavaCanvasRef: Gtk.DrawingArea | null = null;
	let expandedCavaRef: Gtk.DrawingArea | null = null;
	let progressCanvasRef: Gtk.DrawingArea | null = null;

	// Spring state (runs strictly on GTK4 frame clock when moving, 0% CPU when idle)
	let morphPos = 0; // 0 = collapsed pill, 1 = expanded player
	let morphVel = 0;
	let morphTarget = 0;

	let pillWPos = 200;
	let pillWVel = 0;
	let pillWTarget = 200;

	let expandedH = FALLBACK_EXPANDED_H;
	let tickId = 0;
	let lastFrameUs = 0;
	let isIslandHovered = false;
	let hoverLeaveTimer: number | null = null;

	const clearHoverLeaveTimer = () => {
		if (hoverLeaveTimer !== null) {
			GLib.source_remove(hoverLeaveTimer);
			hoverLeaveTimer = null;
		}
	};

	const scheduleHoverCollapse = (delayMs = 500) => {
		clearHoverLeaveTimer();
		if (!isExpanded()) return;
		hoverLeaveTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, delayMs, () => {
			hoverLeaveTimer = null;
			if (isExpanded() && !isIslandHovered) {
				collapseSpotifyIsland();
			}
			return GLib.SOURCE_REMOVE;
		});
	};

	const measureCollapsedW = (): number => {
		if (!compactLabelRef) return pillWTarget;
		try {
			const [, natW] = compactLabelRef.measure(Gtk.Orientation.HORIZONTAL, -1);
			if (natW > 0) {
				// 30px (#custom-spotify padding) + 4px (border) + 2px safety margin
				return Math.max(MIN_COLLAPSED_W, Math.min(MAX_COLLAPSED_W, natW + 36));
			}
		} catch {}
		return pillWTarget;
	};

	const measureExpandedH = (): number => {
		if (!expandedBoxRef) return FALLBACK_EXPANDED_H;
		try {
			const [, natH] = expandedBoxRef.measure(
				Gtk.Orientation.VERTICAL,
				EXPANDED_W,
			);
			if (natH > 0) {
				return Math.max(152, Math.min(220, natH));
			}
		} catch {}
		return FALLBACK_EXPANDED_H;
	};

	const applyFrame = () => {
		if (!sizerRef) return;
		const m = Math.max(0, Math.min(1.06, morphPos));
		const curW = Math.max(
			MIN_COLLAPSED_W,
			Math.round(pillWPos + (EXPANDED_W - pillWPos) * m),
		);
		const curH = Math.max(
			COLLAPSED_H,
			Math.round(COLLAPSED_H + (expandedH - COLLAPSED_H) * m),
		);

		sizerRef.set_size_request(curW, curH);

		// Fast, clean crossfade with zero overlap/ghosting
		const compactOp = Math.max(0, Math.min(1, 1 - morphPos / 0.3));
		const expandedOp = Math.max(0, Math.min(1, (morphPos - 0.22) / 0.58));

		if (compactBoxRef) {
			compactBoxRef.set_opacity(compactOp);
			compactBoxRef.set_can_target(compactOp > 0.25);
		}
		if (expandedBoxRef) {
			expandedBoxRef.set_opacity(expandedOp);
			expandedBoxRef.set_can_target(expandedOp > 0.35);
		}
	};

	const ensureAnimating = () => {
		if (tickId !== 0 || !sizerRef) return;
		lastFrameUs = 0;
		tickId = sizerRef.add_tick_callback((_widget, frameClock) => {
			const nowUs = frameClock.get_frame_time();
			const dt =
				lastFrameUs > 0
					? Math.min(0.05, Math.max(0.001, (nowUs - lastFrameUs) / 1_000_000))
					: 1 / 60;
			lastFrameUs = nowUs;

			// Organic Dynamic Island spring: gentle ~3.5% overshoot on open, crisp damped retract on close
			const expanding = morphTarget > 0.5;
			const mStiff = expanding ? 265 : 340;
			const mDamp = expanding ? 23.5 : 32;
			const mForce = (morphTarget - morphPos) * mStiff;
			morphVel += (mForce - morphVel * mDamp) * dt;
			morphPos += morphVel * dt;

			// Smooth pill width spring when song title changes
			const wForce = (pillWTarget - pillWPos) * 240;
			pillWVel += (wForce - pillWVel * 27) * dt;
			pillWPos += pillWVel * dt;

			const morphSettled =
				Math.abs(morphTarget - morphPos) < 0.001 && Math.abs(morphVel) < 0.005;
			const widthSettled =
				Math.abs(pillWTarget - pillWPos) < 0.5 && Math.abs(pillWVel) < 2;

			if (morphSettled) {
				morphPos = morphTarget;
				morphVel = 0;
			}
			if (widthSettled) {
				pillWPos = pillWTarget;
				pillWVel = 0;
			}

			applyFrame();

			if (morphSettled && widthSettled) {
				tickId = 0;
				return GLib.SOURCE_REMOVE;
			}
			return GLib.SOURCE_CONTINUE;
		});
	};

	// Auto-collapse if Spotify closes or stops
	createEffect(() => {
		if (!isSpotifyVisible() || !hasSpotifyTrack()) {
			if (isExpanded()) {
				collapseSpotifyIsland();
			}
		}
	});

	// React to expand/collapse changes
	createEffect(() => {
		const expanded = isExpanded();
		morphTarget = expanded ? 1 : 0;
		clearHoverLeaveTimer();
		if (expanded) {
			expandedH = measureExpandedH();
			// If opened via IPC/hotkey while pointer is outside, auto-collapse after grace period
			if (!isIslandHovered) {
				scheduleHoverCollapse(2200);
			}
		} else {
			pillWTarget = measureCollapsedW();
		}
		ensureAnimating();
	});

	// Clean fade-out -> swap + width spring -> fade-in (no overlapping text)
	createEffect(() => {
		const next = spotifyStatus();
		const t = spotifyTrackTitle();
		const a = spotifyTrackArtist();
		const trackKey = `${a}\n${t}`;

		if (compactLabelRef) {
			if (!lastCompactText) {
				lastCompactText = next;
				lastCompactTrackKey = trackKey;
				compactLabelRef.set_label(next);
			} else if (trackKey === lastCompactTrackKey) {
				// Only play/pause icon changed on the same track: swap immediately without fading
				if (next !== lastCompactText) {
					lastCompactText = next;
					if (compactFadeTimer === null) {
						compactLabelRef.set_label(next);
					}
				}
			} else if (next !== lastCompactText) {
				lastCompactText = next;
				lastCompactTrackKey = trackKey;
				if (compactFadeTimer !== null) {
					GLib.source_remove(compactFadeTimer);
					compactFadeTimer = null;
				}
				compactLabelRef.add_css_class("fading");
				compactFadeTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 110, () => {
					compactFadeTimer = null;
					if (compactLabelRef) {
						compactLabelRef.set_label(spotifyStatus());
						const nextW = measureCollapsedW();
						if (Math.abs(nextW - pillWTarget) >= 2) {
							pillWTarget = nextW;
							ensureAnimating();
						}
						compactLabelRef.remove_css_class("fading");
					}
					return GLib.SOURCE_REMOVE;
				});
			}
		}

		const alb = spotifyTrackAlbum();
		const showAlb = alb.length > 0 && alb !== t;
		const infoKey = `${t}\n${a}\n${alb}`;
		if (infoBoxRef && titleLabelRef && artistLabelRef && albumLabelRef) {
			if (!lastInfoKey) {
				lastInfoKey = infoKey;
				titleLabelRef.set_label(t);
				artistLabelRef.set_label(a);
				albumLabelRef.set_label(alb);
				albumLabelRef.set_visible(showAlb);
			} else if (infoKey !== lastInfoKey) {
				lastInfoKey = infoKey;
				if (infoFadeTimer !== null) {
					GLib.source_remove(infoFadeTimer);
					infoFadeTimer = null;
				}
				infoBoxRef.add_css_class("fading");
				infoFadeTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 110, () => {
					infoFadeTimer = null;
					if (titleLabelRef && artistLabelRef && albumLabelRef && infoBoxRef) {
						titleLabelRef.set_label(t);
						artistLabelRef.set_label(a);
						albumLabelRef.set_label(alb);
						albumLabelRef.set_visible(showAlb);
						const nextH = measureExpandedH();
						if (Math.abs(nextH - expandedH) >= 2) {
							expandedH = nextH;
							if (morphPos > 0.01 || morphTarget > 0.5) ensureAnimating();
						}
						infoBoxRef.remove_css_class("fading");
					}
					return GLib.SOURCE_REMOVE;
				});
			}
		}
	});

	// Click controller on compact pill: LMB toggles play/pause, RMB expands island
	const compactClick = new Gtk.GestureClick({ button: 0 });
	compactClick.connect("pressed", () => {
		const btn = compactClick.get_current_button();
		if (btn === Gdk.BUTTON_SECONDARY && hasSpotifyTrack()) {
			expandSpotifyIsland(connector);
		} else {
			toggleSpotify();
		}
	});

	// Right-click anywhere on expanded card collapses the island
	const expandedClick = new Gtk.GestureClick({ button: Gdk.BUTTON_SECONDARY });
	expandedClick.connect("pressed", () => {
		collapseSpotifyIsland();
	});

	// Track pointer enter/leave on the island: collapse smoothly 450ms after cursor leaves
	const islandMotion = new Gtk.EventControllerMotion();
	islandMotion.connect("enter", () => {
		isIslandHovered = true;
		clearHoverLeaveTimer();
	});
	islandMotion.connect("leave", () => {
		isIslandHovered = false;
		if (isExpanded()) {
			scheduleHoverCollapse(500);
		}
	});

	return (
		<window
			name={`spotify-island-${connector}`}
			namespace="ags-spotify"
			class="SpotifyPopup"
			gdkmonitor={gdkmonitor}
			layer={createMemo(() =>
				isExpanded() ? Astal.Layer.OVERLAY : Astal.Layer.TOP,
			)}
			visible={isSpotifyVisible}
			exclusivity={Astal.Exclusivity.IGNORE}
			keymode={Astal.Keymode.NONE}
			anchor={Astal.WindowAnchor.TOP}
			margin_top={10}
			resizable={false}
			application={app}
			onRealize={(self: Astal.Window) => {
				winRef = self;
				self.set_default_size(1, 1);
				GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
					pillWTarget = measureCollapsedW();
					pillWPos = pillWTarget;
					expandedH = measureExpandedH();
					applyFrame();
					return GLib.SOURCE_REMOVE;
				});
			}}
		>
			<box
				name="spotify-island"
				class={createMemo(() =>
					`${spotifyIsPlaying() ? "playing " : ""}${isExpanded() ? "expanded" : ""}`.trim(),
				)}
				overflow={Gtk.Overflow.HIDDEN}
				halign={Gtk.Align.CENTER}
				valign={Gtk.Align.START}
				$={(self: Gtk.Box) => {
					self.add_controller(islandMotion);
				}}
			>
				<overlay>
					{/* Base child drives exact VSync spring width & height */}
					<box
						class="island-sizer"
						width_request={200}
						height_request={COLLAPSED_H}
						onRealize={(self: Gtk.Box) => {
							sizerRef = self;
						}}
					/>

					{/* Collapsed compact pill view */}
					<box
						$type="overlay"
						class="island-compact"
						halign={Gtk.Align.FILL}
						valign={Gtk.Align.FILL}
						onRealize={(self: Gtk.Box) => {
							compactBoxRef = self;
							self.set_opacity(1);
							self.set_can_target(true);
						}}
					>
						<button
							name="custom-spotify"
							class={createMemo(() => (hasSpotifyTrack() ? "" : "placeholder"))}
							cursor={pointerCursor}
							hexpand={true}
							vexpand={true}
							valign={Gtk.Align.FILL}
							onRealize={(self: Gtk.Button) => {
								self.add_controller(compactClick);
							}}
						>
							<overlay
								valign={Gtk.Align.FILL}
								vexpand={true}
								halign={Gtk.Align.FILL}
								hexpand={true}
							>
								<drawingarea
									class="spotify-cava-canvas"
									valign={Gtk.Align.FILL}
									vexpand={true}
									halign={Gtk.Align.FILL}
									hexpand={true}
									can_target={false}
									visible={hasSpotifyTrack}
									$={(self: Gtk.DrawingArea) => {
										cavaCanvasRef = self;
										self.set_draw_func((_area, cr: any, w: number, h: number) => {
											const bars = cavaHeights();
											if (!bars || bars.length === 0 || w <= 0 || h <= 0) return;
											let maxVal = 0;
											for (let i = 0; i < bars.length; i++) {
												if (bars[i] > maxVal) maxVal = bars[i];
											}
											if (maxVal <= 0.05) return;

											const n = bars.length;
											const padX = 10;
											const usableW = w - padX * 2;
											if (usableW <= 4) return;

											const barW = 2;
											const gap = 3;
											const step = barW + gap;
											const count = Math.max(2, Math.floor((usableW + gap) / step));
											const totalW = count * barW + (count - 1) * gap;
											const startX = (w - totalW) / 2;
											const maxBarH = Math.min(16, h * 0.5);

											cr.setSourceRGBA(196 / 255, 67 / 255, 86 / 255, 0.36);

											for (let i = 0; i < count; i++) {
												const pos = (i / (count - 1)) * (n - 1);
												const idx0 = Math.floor(pos);
												const idx1 = Math.min(n - 1, idx0 + 1);
												const frac = pos - idx0;
												const val = bars[idx0] * (1 - frac) + bars[idx1] * frac;
												if (val <= 0.25) continue;

												const bh = Math.max(2, (val / 15) * maxBarH);
												const bx = startX + i * step;
												const by = h - bh;
												const r = 1;

												cr.newSubPath();
												cr.arc(bx + r, by + r, r, Math.PI, (3 * Math.PI) / 2);
												cr.arc(bx + barW - r, by + r, r, -Math.PI / 2, 0);
												cr.lineTo(bx + barW, h);
												cr.lineTo(bx, h);
												cr.closePath();
												cr.fill();
											}
										});

										createEffect(() => {
											cavaHeights();
											cavaCanvasRef?.queue_draw();
										});
									}}
								/>
								<label
									$type="overlay"
									class="spotify-compact-label"
									label={spotifyStatus()}
									ellipsize={Pango.EllipsizeMode.END}
									valign={Gtk.Align.CENTER}
									halign={Gtk.Align.CENTER}
									$={(self: Gtk.Label) => {
										compactLabelRef = self;
									}}
								/>
							</overlay>
						</button>
					</box>

					{/* Subtle ambient cava bars along the bottom edge when expanded */}
					<drawingarea
						$type="overlay"
						class="spotify-expanded-cava-bg"
						valign={Gtk.Align.END}
						halign={Gtk.Align.FILL}
						hexpand={true}
						contentHeight={34}
						can_target={false}
						visible={isExpanded}
						$={(self: Gtk.DrawingArea) => {
							expandedCavaRef = self;
							self.set_draw_func((_area, cr: any, w: number, h: number) => {
								const bars = cavaHeights();
								if (!bars || bars.length === 0 || w <= 0 || h <= 0) return;
								let maxVal = 0;
								for (let i = 0; i < bars.length; i++) {
									if (bars[i] > maxVal) maxVal = bars[i];
								}
								if (maxVal <= 0.05) return;

								const n = bars.length;
								const padX = 24;
								const usableW = w - padX * 2;
								if (usableW <= 8) return;

								const barW = 2;
								const gap = 3;
								const step = barW + gap;
								const count = Math.max(2, Math.floor((usableW + gap) / step));
								const totalW = count * barW + (count - 1) * gap;
								const startX = (w - totalW) / 2;

								cr.setSourceRGBA(196 / 255, 67 / 255, 86 / 255, 0.22);

								for (let i = 0; i < count; i++) {
									const pos = (i / (count - 1)) * (n - 1);
									const idx0 = Math.floor(pos);
									const idx1 = Math.min(n - 1, idx0 + 1);
									const frac = pos - idx0;
									const val = bars[idx0] * (1 - frac) + bars[idx1] * frac;
									if (val <= 0.25) continue;

									const bh = Math.max(2, (val / 15) * (h - 2));
									const bx = startX + i * step;
									const by = h - bh;
									const r = 1;

									cr.newSubPath();
									cr.arc(bx + r, by + r, r, Math.PI, (3 * Math.PI) / 2);
									cr.arc(bx + barW - r, by + r, r, -Math.PI / 2, 0);
									cr.lineTo(bx + barW, h);
									cr.lineTo(bx, h);
									cr.closePath();
									cr.fill();
								}
							});

							createEffect(() => {
								cavaHeights();
								expandedCavaRef?.queue_draw();
							});
						}}
					/>

					{/* Expanded Dynamic Island player view */}
					<box
						$type="overlay"
						class="island-expanded"
						orientation={Gtk.Orientation.VERTICAL}
						width_request={EXPANDED_W}
						halign={Gtk.Align.CENTER}
						valign={Gtk.Align.START}
						onRealize={(self: Gtk.Box) => {
							expandedBoxRef = self;
							self.set_opacity(0);
							self.set_can_target(false);
							self.add_controller(expandedClick);
						}}
					>
						<box orientation={Gtk.Orientation.HORIZONTAL} spacing={12}>
							<box
								class="spotify-cover-wrap"
								width_request={72}
								height_request={72}
								overflow={Gtk.Overflow.HIDDEN}
								valign={Gtk.Align.CENTER}
								visible={hasCover}
							>
								<image
									file={spotifyTrackCover}
									pixel_size={72}
									class="spotify-popup-cover"
								/>
							</box>

							<box
								name="spotify-fallback-cover"
								width_request={72}
								height_request={72}
								valign={Gtk.Align.CENTER}
								halign={Gtk.Align.CENTER}
								visible={hasNoCover}
							>
								<image
									icon_name="media-optical-audio-symbolic"
									pixel_size={28}
								/>
							</box>

							<box
								class="spotify-info-col"
								orientation={Gtk.Orientation.VERTICAL}
								valign={Gtk.Align.CENTER}
								spacing={2}
								hexpand={true}
								$={(self: Gtk.Box) => {
									infoBoxRef = self;
								}}
							>
								<label
									label={spotifyTrackTitle()}
									class="spotify-popup-title"
									halign={Gtk.Align.START}
									hexpand={true}
									ellipsize={Pango.EllipsizeMode.END}
									max_width_chars={24}
									$={(self: Gtk.Label) => {
										titleLabelRef = self;
									}}
								/>
								<label
									label={spotifyTrackArtist()}
									class="spotify-popup-artist"
									halign={Gtk.Align.START}
									ellipsize={Pango.EllipsizeMode.END}
									max_width_chars={24}
									$={(self: Gtk.Label) => {
										artistLabelRef = self;
									}}
								/>
								<label
									label={spotifyTrackAlbum()}
									class="spotify-popup-album"
									halign={Gtk.Align.START}
									ellipsize={Pango.EllipsizeMode.END}
									max_width_chars={26}
									visible={hasAlbum()}
									$={(self: Gtk.Label) => {
										albumLabelRef = self;
									}}
								/>
							</box>
						</box>

						<box
							class="spotify-progress-block"
							orientation={Gtk.Orientation.VERTICAL}
							spacing={2}
							margin_top={10}
						>
							<drawingarea
								class="spotify-progress-canvas"
								cursor={pointerCursor}
								contentHeight={12}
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
											cr.arc(
												px + pw - pr,
												py + pr,
												pr,
												-Math.PI / 2,
												Math.PI / 2,
											);
											cr.arc(
												px + pr,
												py + pr,
												pr,
												Math.PI / 2,
												(3 * Math.PI) / 2,
											);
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
							class="spotify-controls-row"
							orientation={Gtk.Orientation.HORIZONTAL}
							halign={Gtk.Align.CENTER}
							valign={Gtk.Align.CENTER}
							spacing={32}
							margin_top={0}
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
				</overlay>
			</box>
		</window>
	);
}
