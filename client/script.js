/**
 * The JavaScript code provided is a chat application that allows users to login, join rooms, send and
 * receive messages, and see online members in real-time using Server-Sent Events (SSE).
 * @param name - The `name` parameter is a string representing a user's name.
 * @returns The code provided is a JavaScript code snippet that includes functions and event handlers
 * for a chat application. The code handles user authentication, room selection, sending and receiving
 * messages, displaying members in a chat room, and interacting with a server using fetch requests.
 */
const API = "http://localhost:3000";
const DEMO = ["Alice", "Bob", "Charlie", "Diana"];

const S = {
  user: null,
  room: null,
  es: null,
};

function initials(name) {
  return name.slice(0, 2).toUpperCase();
}
function ftime(ts) {
  return new Date(ts).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function esc(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

async function api(method, path, body) {
  const r = await fetch(API + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  return r.json();
}

// Login
const pick = document.getElementById("pick");
DEMO.forEach((name) => {
  const b = document.createElement("button");
  b.className = "pick-btn";
  b.innerHTML = `<div class="pick-av" style="background:var(--accent-glow);display:flex;align-items:center;justify-content:center;font-family:var(--font-h);font-size:11px;font-weight:700;color:var(--accent)">${initials(name)}</div>${name}`;
  b.onclick = () => {
    pick
      .querySelectorAll(".pick-btn")
      .forEach((x) => x.classList.remove("sel"));
    b.classList.add("sel");
    document.getElementById("name-inp").value = name;
  };
  pick.appendChild(b);
});

document.getElementById("join-btn").onclick = async () => {
  const name = document.getElementById("name-inp").value.trim();
  if (!name) return alert("Enter a name");
  const userId =
    name.toLowerCase().replace(/\s+/g, "_") + "_" + Date.now().toString(36);

  await api("POST", "/api/users/register", { userId, name });

  S.user = { userId, name };
  document.getElementById("self-av").textContent = initials(name);
  document.getElementById("self-name").textContent = name;
  document.getElementById("self-id").textContent = userId;

  // Connect SSE
  connectSSE(userId);

  document.getElementById("login").classList.add("out");
  document.getElementById("app").classList.add("on");

  loadRooms();
};

// SSE
function connectSSE(userId) {
  if (S.es) S.es.close();
  S.es = new EventSource(`${API}/api/events?userId=${userId}`);

  S.es.addEventListener("message", (e) => {
    const msg = JSON.parse(e.data);
    if (msg.roomId === S.room?.roomId) appendMsg(msg);
  });

  S.es.addEventListener("member_joined", (e) => {
    const d = JSON.parse(e.data);
    if (d.roomId === S.room?.roomId) {
      renderMembers(d.members);
      if (d.userId !== S.user.userId) sysMsg(`${d.name} joined the room`);
    }
  });

  S.es.addEventListener("member_left", (e) => {
    const d = JSON.parse(e.data);
    if (d.roomId === S.room?.roomId) {
      renderMembers(d.members);
      sysMsg(`${d.name} left the room`);
    }
  });
}

// ── Rooms
async function loadRooms() {
  const data = await api("GET", "/api/rooms");
  const list = document.getElementById("room-list");
  list.innerHTML = "";
  data.rooms.forEach((r) => {
    const el = document.createElement("div");
    el.className = "room-item" + (S.room?.roomId === r.roomId ? " active" : "");
    el.dataset.id = r.roomId;
    el.innerHTML = `<span class="room-hash">#</span><span>${esc(r.name)}</span><span style="margin-left:auto;font-size:10px;color:var(--text3)">${r.memberCount}</span>`;
    el.onclick = () => joinRoom(r.roomId, r.name);
    list.appendChild(el);
  });
}

async function joinRoom(roomId, roomName) {
  if (S.room?.roomId === roomId) return;

  // Leave current room first
  if (S.room) {
    await api("POST", "/api/rooms/leave", {
      userId: S.user.userId,
      roomId: S.room.roomId,
    });
  }

  const data = await api("POST", "/api/rooms/join", {
    userId: S.user.userId,
    roomId,
  });
  if (!data.success) return;

  S.room = { roomId, name: data.name };

  // Update header
  document.getElementById("chat-head").innerHTML = `
    <span style="color:var(--accent);font-size:16px">#</span>
    <div>
      <div class="chat-head-title">${esc(data.name)}</div>
      <span class="chat-head-sub">${data.members.length} online</span>
    </div>
    <button class="leave-btn" onclick="leaveRoom()">Leave Room</button>
  `;

  // Show input
  document.getElementById("input-bar").style.display = "flex";
  document.getElementById("msg-inp").placeholder = `Message #${roomId}...`;

  // Highlight sidebar
  document.querySelectorAll(".room-item").forEach((el) => {
    el.classList.toggle("active", el.dataset.id === roomId);
  });

  // Render messages & members
  const wrap = document.getElementById("msgs");
  wrap.innerHTML = "";
  if (data.messages.length === 0) {
    wrap.innerHTML = `<div class="no-room"><div class="no-room-icon"></div><div>No messages yet</div></div>`;
  } else {
    data.messages.forEach((m) => appendMsg(m, true));
    wrap.scrollTop = wrap.scrollHeight;
  }

  renderMembers(data.members);
}

async function leaveRoom() {
  if (!S.room) return;
  await api("POST", "/api/rooms/leave", {
    userId: S.user.userId,
    roomId: S.room.roomId,
  });
  S.room = null;

  document.getElementById("chat-head").innerHTML = `
    <span style="font-size:12px;color:var(--text3)">← Select a room to get started</span>
  `;
  document.getElementById("msgs").innerHTML =
    `<div class="no-room"><div class="no-room-icon">💬</div><div>No room selected</div></div>`;
  document.getElementById("input-bar").style.display = "none";
  document.getElementById("members-list").innerHTML =
    `<div class="members-empty">Join a room to see who's online</div>`;
  document
    .querySelectorAll(".room-item")
    .forEach((el) => el.classList.remove("active"));
  loadRooms();
}

// ── Messages
async function sendMsg() {
  const inp = document.getElementById("msg-inp");
  const text = inp.value.trim();
  if (!text || !S.room) return;
  inp.value = "";
  inp.style.height = "auto";

  // Optimistic render
  appendMsg({
    fromUserId: S.user.userId,
    name: S.user.name,
    text,
    timestamp: Date.now(),
    _opt: true,
  });

  await api("POST", "/api/messages/send", {
    userId: S.user.userId,
    roomId: S.room.roomId,
    text,
  });
}

const renderedMessages = new Set();
function appendMsg(msg, bulk = false) {
  const wrap = document.getElementById("msgs");

  // Prevent duplicates
  if (renderedMessages.has(msg.messageId)) return;
  renderedMessages.add(msg.id);
  console.log(msg.messageId);

  const isEmpty = wrap.querySelector(".no-room");
  if (isEmpty) wrap.innerHTML = "";

  const isOwn = msg.fromUserId === S.user?.userId;

  const el = document.createElement("div");
  el.className = `msg-group${isOwn ? " own" : ""}`;
  el.innerHTML = `
      <div class="msg-av">${initials(msg.name || "?")}</div>
      <div class="msg-body">
        <div class="msg-meta">
          <span class="msg-sender">${esc(msg.name)}</span>
          <span>${ftime(msg.timestamp)}</span>
        </div>
        <div class="msg-bubble">${esc(msg.text)}</div>
      </div>
    `;
  wrap.appendChild(el);
  if (!bulk) wrap.scrollTop = wrap.scrollHeight;
}

function sysMsg(text) {
  const wrap = document.getElementById("msgs");
  const el = document.createElement("div");
  el.className = "sys-msg";
  el.textContent = text;
  wrap.appendChild(el);
  wrap.scrollTop = wrap.scrollHeight;
}

// ── Members
function renderMembers(members) {
  const list = document.getElementById("members-list");
  list.innerHTML = "";

  // Update member count in header
  const sub = document.querySelector(".chat-head-sub");
  if (sub) sub.textContent = `${members.length} online`;

  if (!members.length) {
    list.innerHTML = `<div class="members-empty">No one here yet</div>`;
    return;
  }

  members.forEach((m) => {
    const isYou = m.userId === S.user?.userId;
    const el = document.createElement("div");
    el.className = "member-item";
    el.innerHTML = `
      <div class="mem-av">
        ${initials(m.name)}
        <div class="online-dot"></div>
      </div>
      <span class="mem-name${isYou ? " you" : ""}">${esc(m.name)}${isYou ? " (you)" : ""}</span>
    `;
    list.appendChild(el);
  });
}

// ── Input
document.getElementById("msg-inp").addEventListener("input", function () {
  this.style.height = "auto";
  this.style.height = Math.min(this.scrollHeight, 110) + "px";
});
document.getElementById("msg-inp").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    sendMsg();
  }
});
document.getElementById("send-btn").onclick = sendMsg;
