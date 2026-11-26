import Pango from "gi://Pango?version=1.0";
import { Gdk, Gtk } from "ags/gtk4";
import { type Accessor, createMemo } from "gnim";
import type { AppItem as AppItemType } from "../../services/apps";

interface AppItemProps {
	item: AppItemType;
	index: Accessor<number>;
	selectedIndex: Accessor<number>;
	onSelect: (index: number) => void;
	onLaunch: (item: AppItemType) => void;
}

export default function AppItem({
	item,
	index,
	selectedIndex,
	onSelect,
	onLaunch,
}: AppItemProps) {
	const pointerCursor = Gdk.Cursor.new_from_name("pointer", null);
	const isSelected = createMemo(() => selectedIndex() === index());
	const isCalc = item.id.startsWith("calculator-result-");
	const entryClass = createMemo(() =>
		`${isSelected() ? "selected" : ""}${isCalc ? " calc-entry" : ""}`.trim(),
	);

	return (
		<button
			name="entry"
			class={entryClass}
			cursor={pointerCursor}
			height_request={60}
			hexpand={true}
			onClicked={() => onLaunch(item)}
			onRealize={(btn: Gtk.Button) => {
				const motion = new Gtk.EventControllerMotion();
				motion.connect("enter", () => onSelect(index()));
				btn.add_controller(motion);
			}}
		>
			<box
				spacing={16}
				valign={Gtk.Align.CENTER}
				hexpand={true}
			>
				{item.icon ? (
					<image class="app-icon" icon_name={item.icon} pixel_size={36} />
				) : isCalc ? (
					<box
						class="calc-badge"
						width_request={36}
						height_request={36}
						valign={Gtk.Align.CENTER}
						halign={Gtk.Align.CENTER}
					>
						<label
							label="="
							hexpand={true}
							vexpand={true}
							halign={Gtk.Align.CENTER}
							valign={Gtk.Align.CENTER}
						/>
					</box>
				) : null}
				<box
					orientation={Gtk.Orientation.VERTICAL}
					spacing={2}
					hexpand={true}
					valign={Gtk.Align.CENTER}
				>
					<label
						class="app-title"
						label={item.name}
						halign={Gtk.Align.START}
						hexpand={true}
						xalign={0}
					/>
					{item.description ? (
						<label
							class="app-desc"
							label={item.description}
							halign={Gtk.Align.START}
							hexpand={true}
							xalign={0}
							ellipsize={Pango.EllipsizeMode.END}
						/>
					) : null}
				</box>
				<label
					class="entry-hint"
					label={isCalc ? "Copy ↵" : "↵"}
					valign={Gtk.Align.CENTER}
				/>
			</box>
		</button>
	);
}
