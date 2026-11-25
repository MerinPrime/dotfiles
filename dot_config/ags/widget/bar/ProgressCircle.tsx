import { Gtk } from "ags/gtk4";
import { createEffect } from "gnim";
import Cairo from "gi://cairo?version=1.0";

export interface ProgressCircleProps {
	progress: () => number; // 0 to 1
	icon: string | (() => string);
	className?: string;
	size?: number;
	strokeWidth?: number;
	color?: string; // hex or rgb
	bgColor?: string;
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
	color = "#ff3c5c",
	bgColor = "transparent",
	showArc = () => true,
	minPip = 0.018,
	iconSize = 14,
}: ProgressCircleProps) {
	let currentVal = progress() || 0;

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
		return [1, 0.24, 0.36, 1.0];
	}

	const [fgR, fgG, fgB, fgA] = parseRgba(color);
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
						const radius = Math.max(1, Math.min(w, h) / 2 - strokeWidth);

						// 1. Draw background track circle if visible
						if (bgA > 0.01) {
							cr.setLineWidth(strokeWidth);
							cr.setSourceRGBA(bgR, bgG, bgB, bgA);
							cr.arc(cx, cy, radius, 0, 2 * Math.PI);
							cr.stroke();
						}

						// 2. Draw progress arc (with minimum pip if specified so it never disappears on 0% load)
						const effectiveVal = Math.max(minPip, currentVal);
						if (showArc() && effectiveVal > 0) {
							cr.setLineWidth(strokeWidth);
							cr.setSourceRGBA(fgR, fgG, fgB, fgA);
							try {
								cr.setLineCap(Cairo.LineCap.ROUND);
							} catch {}
							const startAngle = -Math.PI / 2;
							const endAngle = startAngle + effectiveVal * 2 * Math.PI;
							cr.arc(cx, cy, radius, startAngle, endAngle);
							cr.stroke();
						}
					});

					createEffect(() => {
						currentVal = Math.max(0, Math.min(1, progress() || 0));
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
