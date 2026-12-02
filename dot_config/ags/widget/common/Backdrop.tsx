import { Astal, Gdk, Gtk } from "ags/gtk4";
import app from "ags/gtk4/app";
import { closeModal, type ModalWindow } from "../../services/modal";

export interface BackdropProps {
	name: string;
	targetModal?: ModalWindow;
	className?: string;
	layer?: Astal.Layer;
	gdkmonitor?: Gdk.Monitor;
	onClick?: () => void;
}

export default function Backdrop({
	name,
	targetModal,
	className = "Backdrop",
	layer = Astal.Layer.OVERLAY,
	gdkmonitor,
	onClick,
}: BackdropProps) {
	const click = new Gtk.GestureClick({ button: 0 });
	click.connect("pressed", () => {
		if (onClick) {
			onClick();
		} else if (targetModal) {
			closeModal(targetModal);
		}
	});

	return (
		<window
			name={name}
			namespace="ags-backdrop"
			class={className}
			gdkmonitor={gdkmonitor}
			layer={layer}
			visible={false}
			exclusivity={Astal.Exclusivity.IGNORE}
			keymode={Astal.Keymode.NONE}
			anchor={
				Astal.WindowAnchor.TOP |
				Astal.WindowAnchor.BOTTOM |
				Astal.WindowAnchor.LEFT |
				Astal.WindowAnchor.RIGHT
			}
			application={app}
			can_target={true}
			onRealize={(self: any) => {
				if (self?.add_controller) {
					self.add_controller(click);
				}
			}}
		>
			<box hexpand={true} vexpand={true} can_target={true} />
		</window>
	);
}
