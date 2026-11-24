import Soup from "gi://Soup?version=3.0";
import GLib from "gi://GLib";
import { createMemo, createState } from "gnim";

const [isSpotifyLiked, setIsSpotifyLiked] = createState(false);
const [isBridgeConnected, setIsBridgeConnected] = createState(false);

let activeConn: any = null;
let server: any = null;

const ICONS_DIR = `${GLib.get_home_dir()}/.config/ags/assets/icons`;

export const spotifyHeartIconFile = createMemo(() =>
	isSpotifyLiked() ? `${ICONS_DIR}/heart-fill.svg` : `${ICONS_DIR}/heart-outline.svg`
);

export function initSpotifyLikeBridge() {
	if (server) return;

	try {
		server = new Soup.Server();
		server.add_websocket_handler("/ws", null, null, (_server: any, _msg: any, _path: string, conn: any) => {
			activeConn = conn;
			setIsBridgeConnected(true);

			conn.connect("message", (_c: any, _type: number, bytes: any) => {
				try {
					const text = new TextDecoder().decode(bytes.toArray());
					const data = JSON.parse(text);
					if (data && data.type === "like") {
						setIsSpotifyLiked(!!data.liked);
					}
				} catch {}
			});

			conn.connect("closed", () => {
				if (activeConn === conn) {
					activeConn = null;
					setIsBridgeConnected(false);
				}
			});
		});

		server.add_handler("/toggle-like", (_server: any, msg: any) => {
			toggleSpotifyLike();
			msg.set_status(200, null);
			msg.get_response_headers().append("Access-Control-Allow-Origin", "*");
			msg.get_response_body().append(isSpotifyLiked() ? "liked" : "unliked");
		});

		server.add_handler("/status", (_server: any, msg: any) => {
			msg.set_status(200, null);
			msg.get_response_headers().append("Access-Control-Allow-Origin", "*");
			msg.get_response_body().append(JSON.stringify({
				liked: isSpotifyLiked(),
				connected: isBridgeConnected(),
			}));
		});

		server.listen_local(8974, Soup.ServerListenOptions.NONE);
	} catch (e) {
		console.warn("[SpotifyLike] Failed to start WebSocket server:", e);
	}
}

export function toggleSpotifyLike() {
	if (activeConn) {
		try {
			// Optimistically toggle state in UI
			setIsSpotifyLiked(!isSpotifyLiked());
			activeConn.send_text(JSON.stringify({ action: "toggleHeart" }));
		} catch (e) {
			console.warn("[SpotifyLike] Failed to send toggleHeart:", e);
		}
	}
}

export { isSpotifyLiked, isBridgeConnected };
