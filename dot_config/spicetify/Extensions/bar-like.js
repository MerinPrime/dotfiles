// NAME: Bar Like Bridge
// AUTHOR: merin
// DESCRIPTION: Bridges Spotify like/heart status and toggle to AGS bar via WebSocket

(function BarLikeBridge() {
  if (!window.Spicetify || !Spicetify.Player || !Spicetify.Platform) {
    setTimeout(BarLikeBridge, 500);
    return;
  }

  let ws = null;
  let isConnected = false;

  function sendLikeStatus() {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    try {
      const liked = !!Spicetify.Player.getHeart();
      ws.send(JSON.stringify({ type: "like", liked: liked }));
    } catch (e) {
      console.warn("[BarLikeBridge] Error sending status:", e);
    }
  }

  function connect() {
    try {
      ws = new WebSocket("ws://127.0.0.1:8974/ws");

      ws.onopen = () => {
        isConnected = true;
        sendLikeStatus();
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.action === "toggleHeart") {
            Spicetify.Player.toggleHeart();
            setTimeout(sendLikeStatus, 150);
          } else if (msg.action === "getStatus") {
            sendLikeStatus();
          }
        } catch (e) {
          console.error("[BarLikeBridge] Message parse error:", e);
        }
      };

      ws.onclose = () => {
        isConnected = false;
        setTimeout(connect, 3000);
      };

      ws.onerror = () => {
        isConnected = false;
        try { ws.close(); } catch {}
      };
    } catch (e) {
      setTimeout(connect, 3000);
    }
  }

  // Listen to song change
  Spicetify.Player.addEventListener("songchange", () => {
    setTimeout(sendLikeStatus, 200);
  });

  // Also check periodically every 2 seconds
  setInterval(sendLikeStatus, 2000);

  connect();
})();
