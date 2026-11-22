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
}

export default function ProgressCircle({
	progress,
	icon,
	className = "progress-circle",
	size = 22,
	strokeWidth = 2.2,
	color = "#ff3c5c",
	bgColor = "rgba(255, 255, 255, 0.12)",
}: ProgressCircleProps) {
	let drawingArea: Gtk.DrawingArea | null = null;
	let currentVal = progress() || 0;

	// Parse RGBA colors for Cairo
	function parseRgba(col: string): [number, number, number, number] {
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

	const area = (
		<drawingarea
			contentWidth={size}
			contentHeight={size}
			valign={Gtk.Align.CENTER}
			halign={Gtk.Align.CENTER}
			onRealize={(self: Gtk.DrawingArea) => {
				drawingArea = self;
				self.set_draw_func((_area, cr: any, w, h) => {
					const cx = w / 2;
					const cy = h / 2;
					const radius = Math.max(1, Math.min(w, h) / 2 - strokeWidth);

					// 1. Draw background track circle
					cr.setLineWidth(strokeWidth);
					cr.setSourceRGBA(bgR, bgG, bgB, bgA);
					cr.arc(cx, cy, radius, 0, 2 * Math.PI);
					cr.stroke();

					// 2. Draw progress arc
					if (currentVal > 0.01) {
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
				});

				createEffect(() => {
					currentVal = Math.max(0, Math.min(1, progress() || 0));
					self.queue_draw();
				});
			}}
		/>
	);

	return (
		<overlay class={`progress-circle-overlay ${className}`} valign={Gtk.Align.CENTER} halign={Gtk.Align.CENTER}>
			{area}
			<label
				$type="overlay"
				label={icon}
				class="progress-circle-icon"
				valign={Gtk.Align.CENTER}
				halign={Gtk.Align.CENTER}
			/>
		</overlay>
	);
}
