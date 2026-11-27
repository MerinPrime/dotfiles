import { Gtk } from "ags/gtk4";
import { createEffect } from "gnim";
import Cairo from "gi://cairo?version=1.0";

export interface ProgressCircleProps {
	progress: () => number; // 0 to 1
	icon: string | (() => string);
	className?: string;
	size?: number;
	strokeWidth?: number;
	color?: string | (() => string); // hex or rgba
	bgColor?: string;
	alpha?: number | (() => number);
	showArc?: () => boolean;
	minPip?: number;
	iconSize?: number;
}

export default function ProgressCircle({
	progress,
	icon,
	className = "progress-circle",
	size = 34,
	strokeWidth = 2,
	color = "rgba(235, 78, 98, 0.88)",
	bgColor = "rgba(255, 255, 255, 0.06)",
	alpha = 1,
	showArc = () => true,
	minPip = 0,
	iconSize = 14,
}: ProgressCircleProps) {
	let currentVal = progress() || 0;
	let currentAlpha = typeof alpha === "function" ? alpha() : alpha;

	// Parse RGBA colors for Cairo
	function parseRgba(col: string): [number, number, number, number] {
		if (!col || col === "transparent") {
			return [0, 0, 0, 0];
		}
		if (col.startsWith("#")) {
			const hex = col.slice(1);
			if (hex.length === 6) {
				const r = parseInt(hex.slice(0, 2), 16) / 255;
				const g = parseInt(hex.slice(2, 4), 16) / 255;
				const b = parseInt(hex.slice(4, 6), 16) / 255;
				return [r, g, b, 1.0];
			}
			if (hex.length === 8) {
				const r = parseInt(hex.slice(0, 2), 16) / 255;
				const g = parseInt(hex.slice(2, 4), 16) / 255;
				const b = parseInt(hex.slice(4, 6), 16) / 255;
				const a = parseInt(hex.slice(6, 8), 16) / 255;
				return [r, g, b, a];
			}
		} else if (col.startsWith("rgba")) {
			const m = col.match(/rgba\s*\(\s*([\d\.]+)\s*,\s*([\d\.]+)\s*,\s*([\d\.]+)\s*,\s*([\d\.]+)\s*\)/);
			if (m) {
				return [
					parseFloat(m[1]) / 255,
					parseFloat(m[2]) / 255,
					parseFloat(m[3]) / 255,
					parseFloat(m[4]),
				];
			}
		}
		return [235 / 255, 78 / 255, 98 / 255, 0.88];
	}

	const [bgR, bgG, bgB, bgA] = parseRgba(bgColor);

	return (
		<overlay
			class={`progress-circle-overlay ${className}`}
			valign={Gtk.Align.CENTER}
			halign={Gtk.Align.CENTER}
		>
			<drawingarea
				contentWidth={size}
				contentHeight={size}
				valign={Gtk.Align.CENTER}
				halign={Gtk.Align.CENTER}
				onRealize={(self: Gtk.DrawingArea) => {
					self.set_draw_func((_area, cr: any, w, h) => {
						const cx = w / 2;
						const cy = h / 2;
						const radius = Math.max(1, Math.min(w, h) / 2 - 4);
						const resolvedColor = typeof color === "function" ? color() : color;
						const [fgR, fgG, fgB, fgA] = parseRgba(resolvedColor);

						// 1. Draw subtle background track circle
						if (bgA > 0.005) {
							cr.setLineWidth(Math.max(1.4, strokeWidth - 0.5));
							cr.setSourceRGBA(bgR, bgG, bgB, bgA);
							cr.arc(cx, cy, radius, 0, 2 * Math.PI);
							cr.stroke();
						}

						// 2. Draw progress arc with subtle crimson glow (hidden completely when value is 0)
						const effectiveVal = currentVal > 0.002 ? Math.max(minPip, currentVal) : 0;
						const arcAlpha = fgA * Math.max(0, Math.min(1, currentAlpha));
						if (showArc() && effectiveVal > 0 && arcAlpha > 0.005) {
							try {
								cr.setLineCap(Cairo.LineCap.ROUND);
							} catch {}
							const startAngle = -Math.PI / 2;
							const endAngle = startAngle + effectiveVal * 2 * Math.PI;

							// Soft outer glow
							cr.setLineWidth(strokeWidth + 2.5);
							cr.setSourceRGBA(fgR, fgG, fgB, arcAlpha * 0.22);
							cr.arc(cx, cy, radius, startAngle, endAngle);
							cr.stroke();

							// Crisp main arc
							cr.setLineWidth(strokeWidth);
							cr.setSourceRGBA(fgR, fgG, fgB, arcAlpha);
							cr.arc(cx, cy, radius, startAngle, endAngle);
							cr.stroke();
						}
					});

					createEffect(() => {
						currentVal = Math.max(0, Math.min(1, progress() || 0));
						currentAlpha = typeof alpha === "function" ? alpha() : alpha;
						if (typeof color === "function") color();
						showArc();
						self.queue_draw();
					});
				}}
			/>
			{typeof icon === "string" && icon.endsWith("-symbolic") ? (
				<image
					$type="overlay"
					icon_name={icon}
					pixel_size={iconSize}
					class="progress-circle-icon"
					valign={Gtk.Align.CENTER}
					halign={Gtk.Align.CENTER}
				/>
			) : typeof icon === "function" || (typeof icon === "string" && (icon.endsWith(".svg") || icon.includes("/"))) ? (
				<image
					$type="overlay"
					file={icon as any}
					pixel_size={iconSize}
					class="progress-circle-icon"
					valign={Gtk.Align.CENTER}
					halign={Gtk.Align.CENTER}
				/>
			) : (
				<label
					$type="overlay"
					label={icon as any}
					class="progress-circle-icon"
					valign={Gtk.Align.CENTER}
					halign={Gtk.Align.CENTER}
				/>
			)}
		</overlay>
	);
}
