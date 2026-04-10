# ZEGO Chat App

A full-stack in-chat application built with ZEGOCloud ZIM API guidelines.

## Tech Stack

- **Backend**: Node.js (zero dependencies — built-ins only)
- **Frontend**: Vanilla HTML/CSS/JS with dark editorial design
- **Real-time**: Server-Sent Events (SSE) simulating ZIM event streams

## ZIM API Coverage

### Client-side (ZIM SDK patterns implemented):

- `create` / `login` / `logout` — user initialization flow
- `setEventHandler` — SSE event callbacks
- `createRoom` / `joinRoom` / `leaveRoom` — room management
- `sendMessage` / `sendRoomMessage` / `sendPeerMessage` — messaging
- `revokeMessage` — message recall (2-minute window)
- `queryHistoryMessage` — load message history
- `queryUsersInfo` — user lookup
- `renewToken` — token refresh

### Server API patterns implemented:

- `POST /api/users/register` → batch-register-users
- `GET  /api/token` → token generation (HMAC-SHA256)
- `GET  /api/users` → query-user-information
- `GET  /api/rooms` → room listing
- `POST /api/rooms/join` → enter-room
- `POST /api/messages/send` → send-a-one-to-one / send-group-messages
- `POST /api/messages/recall` → recall-a-group-message
- `POST /api/broadcast` → push-message-to-all-users
- `GET  /api/events` → SSE event stream (login + real-time events)
- `GET  /api/stats` → server statistics

## Run

```bash
node server.js
# → http://localhost:3000
```

## Features

- 🔐 Token generation with HMAC-SHA256 (ZIM spec)
- 💬 Room messaging (# general, # random)
- 📨 Direct messages (peer-to-peer)
- ↩ Message recall (within 2 minutes)
- 📢 Server broadcast to all users
- 🟢 Live presence (online/offline tracking)
- 📡 Server-Sent Events for real-time updates
- 📊 Live API activity log
- 🎨 Dark editorial UI (Syne + JetBrains Mono)
