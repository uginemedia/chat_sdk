const http = require("http");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const url = require("url");

const PORT = 3000;

// In-memory store
const store = {
  users: new Map(), // userId -> { userId, name }
  rooms: new Map(), // roomId -> { roomId, name, members: Set }
  messages: new Map(), // roomId -> [{ messageId, fromUserId, name, text, timestamp }]
  connected: new Map(), // userId -> SSE response
};

// Seed rooms
store.rooms.set("general", {
  roomId: "general",
  name: "General",
  members: new Set(),
});

store.rooms.set("random", {
  roomId: "random",
  name: "Random",
  members: new Set(),
});

store.messages.set("general", []);
store.messages.set("random", []);

function parseBody(req) {
  return new Promise((resolve) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      try {
        resolve(JSON.parse(body));
      } catch {
        resolve({});
      }
    });
  });
}

function json(res, status, data) {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  });
  res.end(JSON.stringify(data));
}

function broadcastToRoom(roomId, event, data) {
  const room = store.rooms.get(roomId);
  if (!room) return;
  room.members.forEach((userId) => {
    const sse = store.connected.get(userId);
    if (sse) sse.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  });
}

function getOnlineMembers(roomId) {
  const room = store.rooms.get(roomId);
  if (!room) return [];
  return Array.from(room.members).map((uid) => {
    const u = store.users.get(uid);
    return {
      userId: uid,
      name: u?.name || uid,
      online: store.connected.has(uid),
    };
  });
}

// ── Routes
const routes = {
  "POST /api/users/register": async (req, res) => {
    const { userId, name } = await parseBody(req);
    if (!userId || !name)
      return json(res, 400, { error: "userId and name required" });
    store.users.set(userId, { userId, name });
    json(res, 200, { success: true, userId, name });
  },

  "GET /api/rooms": async (req, res) => {
    const rooms = Array.from(store.rooms.values()).map((r) => ({
      roomId: r.roomId,
      name: r.name,
      memberCount: r.members.size,
    }));
    json(res, 200, { rooms });
  },

  "POST /api/rooms/join": async (req, res) => {
    const { userId, roomId } = await parseBody(req);
    if (!userId || !roomId)
      return json(res, 400, { error: "userId and roomId required" });

    let room = store.rooms.get(roomId);
    if (!room) {
      room = { roomId, name: roomId, members: new Set() };
      store.rooms.set(roomId, room);
      store.messages.set(roomId, []);
    }

    room.members.add(userId);
    const user = store.users.get(userId);

    broadcastToRoom(roomId, "member_joined", {
      userId,
      name: user?.name || userId,
      roomId,
      members: getOnlineMembers(roomId),
    });

    json(res, 200, {
      success: true,
      roomId,
      name: room.name,
      members: getOnlineMembers(roomId),
      messages: store.messages.get(roomId) || [],
    });
  },

  "POST /api/rooms/leave": async (req, res) => {
    const { userId, roomId } = await parseBody(req);
    const room = store.rooms.get(roomId);
    if (room) {
      room.members.delete(userId);
      const user = store.users.get(userId);
      broadcastToRoom(roomId, "member_left", {
        userId,
        name: user?.name || userId,
        roomId,
        members: getOnlineMembers(roomId),
      });
    }
    json(res, 200, { success: true });
  },

  "POST /api/messages/send": async (req, res) => {
    const { userId, roomId, text } = await parseBody(req);
    if (!userId || !roomId || !text)
      return json(res, 400, { error: "userId, roomId and text required" });

    const user = store.users.get(userId);
    const msg = {
      messageId: crypto.randomUUID(),
      fromUserId: userId,
      name: user?.name || userId,
      text,
      timestamp: Date.now(),
    };

    const msgs = store.messages.get(roomId) || [];
    msgs.push(msg);
    if (msgs.length > 200) msgs.shift();
    store.messages.set(roomId, msgs);

    broadcastToRoom(roomId, "message", { roomId, ...msg });
    json(res, 200, { success: true, message: msg });
  },

  "GET /api/events": async (req, res, query) => {
    const { userId } = query;
    if (!userId) return json(res, 400, { error: "userId required" });

    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
      "Access-Control-Allow-Origin": "*",
    });

    store.connected.set(userId, res);
    res.write(`event: connected\ndata: ${JSON.stringify({ userId })}\n\n`);

    const heartbeat = setInterval(() => res.write(": ping\n\n"), 20000);

    req.on("close", () => {
      clearInterval(heartbeat);
      store.connected.delete(userId);
      store.rooms.forEach((room, roomId) => {
        if (room.members.has(userId)) {
          room.members.delete(userId);
          const user = store.users.get(userId);
          broadcastToRoom(roomId, "member_left", {
            userId,
            name: user?.name || userId,
            roomId,
            members: getOnlineMembers(roomId),
          });
        }
      });
    });
  },
};

// ── Server
const server = http.createServer(async (req, res) => {
  const parsed = url.parse(req.url, true);
  const { pathname, query } = parsed;

  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    });
    return res.end();
  }

  if (
    req.method === "GET" &&
    (pathname === "/" || pathname === "/index.html")
  ) {
    try {
      const html = fs.readFileSync(
        path.join(__dirname, "public", "index.html"),
        "utf8",
      );
      res.writeHead(200, { "Content-Type": "text/html" });
      return res.end(html);
    } catch {
      return json(res, 500, { error: "Frontend not found" });
    }
  }

  const key = `${req.method} ${pathname}`;
  const handler = routes[key];
  if (handler) {
    try {
      await handler(req, res, query);
    } catch (e) {
      json(res, 500, { error: e.message });
    }
  } else {
    json(res, 404, { error: "Not found" });
  }
});

server.listen(PORT, () => {
  console.log(`\n🚀 ZEGO Chat running at http://localhost:${PORT}\n`);
});

module.exports = server;
