import { Gtk } from "ags/gtk4";
import { createEffect } from "gnim";
import Cairo from "gi://cairo?version=1.0";

export interface ProgressCircleProps {
	progress: () => number; // 0 to 1
	icon: string;
	className?: string;
	size?: number;
	strokeWidth?: number;
	color?: string; // hex or rgb
	bgColor?: string;
	showArc?: () => boolean;
}

export default function ProgressCircle({
	progress,
	icon,
	className = "progress-circle",
	size = 34,
	strokeWidth = 2,
	color = "#ff3c5c",
	bgColor = "rgba(255, 255, 255, 0.12)",
	showArc = () => true,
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
		<drawingarea
			class={`progress-circle-canvas ${className}`}
			contentWidth={size}
			contentHeight={size}
			valign={Gtk.Align.CENTER}
			halign={Gtk.Align.CENTER}
			onRealize={(self: Gtk.DrawingArea) => {
				self.set_draw_func((_area, cr: any, w, h) => {
					const cx = w / 2;
					const cy = h / 2;
					const radius = Math.max(1, Math.min(w, h) / 2 - strokeWidth);

					// 1. Draw background track circle
					if (bgA > 0.01) {
						cr.setLineWidth(strokeWidth);
						cr.setSourceRGBA(bgR, bgG, bgB, bgA);
						cr.arc(cx, cy, radius, 0, 2 * Math.PI);
						cr.stroke();
					}

					// 2. Draw progress arc
					if (showArc() && currentVal > 0.005) {
						cr.setLineWidth(strokeWidth);
						cr.setSourceRGBA(fgR, fgG, fgB, fgA);
						try {
							cr.setLineCap(Cairo.LineCap.ROUND);
						} catch {}
						const startAngle = -Math.PI / 2;
						const endAngle = startAngle + currentVal * 2 * Math.PI;
						cr.arc(cx, cy, radius, startAngle, endAngle);
						cr.stroke();
					}

					// 3. Draw perfectly centered icon glyph via Cairo textExtents
					try {
						cr.selectFontFace("JetBrainsMono Nerd Font", 0, 1);
						const fontSize = size * 0.44;
						cr.setFontSize(fontSize);
						cr.setSourceRGBA(0.95, 0.96, 0.98, 0.95);

						const ext = cr.textExtents(icon);
						const x = cx - ext.width / 2 - ext.xBearing;
						const y = cy - ext.height / 2 - ext.yBearing;

						cr.moveTo(x, y);
						cr.showText(icon);
					} catch (e) {
						console.error("Error drawing icon text in circle:", e);
					}
				});

				createEffect(() => {
					currentVal = Math.max(0, Math.min(1, progress() || 0));
					showArc();
					self.queue_draw();
				});
			}}
		/>
	);
}
