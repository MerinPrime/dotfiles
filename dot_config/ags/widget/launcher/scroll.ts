import GLib from "gi://GLib?version=2.0";
import { Gtk } from "ags/gtk4";

export class SmoothScroller {
	private tickCallbackId: number | null = null;
	private scrollWindow: Gtk.ScrolledWindow | null = null;
	private listContainer: Gtk.Box | null = null;
	public targetScrollPos: number | null = null;

	setScrollWindow(sw: Gtk.ScrolledWindow | null): void {
		if (this.scrollWindow === sw) return;
		this.scrollWindow = sw;
		if (sw) {
			const ctrl = new Gtk.EventControllerScroll({
				flags: Gtk.EventControllerScrollFlags.VERTICAL,
				propagation_phase: Gtk.PropagationPhase.CAPTURE,
			});
			ctrl.connect("scroll", (_c, _dx, dy) => {
				return this.handleScroll(dy);
			});
			sw.add_controller(ctrl);
		}
	}

	setListContainer(box: Gtk.Box | null): void {
		this.listContainer = box;
	}

	scrollTo(targetValue: number, durationMs = 200): void {
		if (!this.scrollWindow) return;
		const vadj = this.scrollWindow.get_vadjustment();
		if (!vadj) return;

		if (this.tickCallbackId !== null) {
			this.scrollWindow.remove_tick_callback(this.tickCallbackId);
			this.tickCallbackId = null;
		}

		const startValue = vadj.get_value();
		const diff = targetValue - startValue;

		if (Math.abs(diff) < 0.5) {
			vadj.set_value(targetValue);
			this.targetScrollPos = null;
			return;
		}

		let startTime: number | null = null;

		this.tickCallbackId = this.scrollWindow.add_tick_callback(
			(_, frameClock) => {
				const frameTime = frameClock.get_frame_time() / 1000;
				if (startTime === null) {
					startTime = frameTime;
				}

				const elapsed = frameTime - startTime;
				const progress = Math.min(1, elapsed / durationMs);
				const ease = 1 - (1 - progress) ** 3;
				vadj.set_value(startValue + diff * ease);

				if (progress >= 1) {
					vadj.set_value(targetValue);
					this.tickCallbackId = null;
					this.targetScrollPos = null;
					return GLib.SOURCE_REMOVE;
				}

				return GLib.SOURCE_CONTINUE;
			},
		);
	}

	scrollToIndex(index: number): void {
		if (!this.scrollWindow || !this.listContainer) return;
		const vadj = this.scrollWindow.get_vadjustment();
		if (!vadj) return;

		let child = this.listContainer.get_first_child();
		for (let i = 0; i < index && child; i++) {
			child = child.get_next_sibling();
		}

		let targetTop = index * 65;
		let targetHeight = 60;

		if (child) {
			try {
				const [ok, bounds] = child.compute_bounds(this.listContainer);
				if (ok && bounds) {
					targetTop = bounds.get_y();
					targetHeight = bounds.get_height();
				}
			} catch {}
		}

		const targetBottom = targetTop + targetHeight;
		const currentScroll = vadj.get_value();
		const pageSize = vadj.get_page_size();
		const maxScroll = Math.max(0, vadj.get_upper() - pageSize);

		if (targetTop < currentScroll) {
			this.scrollTo(Math.max(0, targetTop), 180);
		} else if (targetBottom > currentScroll + pageSize) {
			this.scrollTo(Math.min(maxScroll, targetBottom - pageSize), 180);
		}
	}

	handleScroll(dy: number): boolean {
		if (!this.scrollWindow) return false;
		const vadj = this.scrollWindow.get_vadjustment();
		if (!vadj) return false;

		const max = Math.max(0, vadj.get_upper() - vadj.get_page_size());
		if (max <= 0) return false;

		const current = vadj.get_value();
		if (this.targetScrollPos === null) {
			this.targetScrollPos = current;
		}

		const SCROLL_STEP = 130;
		this.targetScrollPos = Math.max(
			0,
			Math.min(max, this.targetScrollPos + dy * SCROLL_STEP),
		);

		this.scrollTo(this.targetScrollPos, 220);
		return true;
	}

	reset(): void {
		this.targetScrollPos = null;
		if (this.scrollWindow) {
			if (this.tickCallbackId !== null) {
				this.scrollWindow.remove_tick_callback(this.tickCallbackId);
				this.tickCallbackId = null;
			}
			this.scrollWindow.get_vadjustment()?.set_value(0);
		}
	}
}
