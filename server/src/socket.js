const DEFAULT_COLORS = [
  "#6366f1",
  "#ec4899",
  "#10b981",
  "#f59e0b",
  "#06b6d4",
  "#8b5cf6",
  "#ef4444",
];

function buildUserRecord(socketId, user = {}) {
  const name = (user.name || user.username || `User-${socketId.slice(0, 4)}`).trim();
  const color =
    user.color || DEFAULT_COLORS[Math.floor(Math.random() * DEFAULT_COLORS.length)];
  const seed = encodeURIComponent(name);

  return {
    socket_id: socketId,
    name,
    username: name,
    color,
    avtar_url: `https://api.dicebear.com/7.x/bottts-neutral/svg?seed=${seed}`,
  };
}

/**
 * Registers Socket.IO handlers for room presence, live profile updates,
 * and document metadata sync notifications.
 */
export function registerSocketHandlers(io) {
  const rooms = new Map();

  function getRoomUsers(roomId) {
    const room = rooms.get(roomId);
    return room ? Array.from(room.values()) : [];
  }

  function broadcastRoomState(roomId) {
    const users = getRoomUsers(roomId);
    io.to(roomId).emit("room-users", users);
    io.to(roomId).emit("room-state", users.length);
  }

  io.on("connection", (socket) => {
    socket.on("join-room", (roomId, user = {}) => {
      if (!roomId) return;

      const prevRoom = socket.data.roomId;
      if (prevRoom && prevRoom !== roomId && rooms.has(prevRoom)) {
        socket.leave(prevRoom);
        rooms.get(prevRoom).delete(socket.id);
        if (rooms.get(prevRoom).size === 0) {
          rooms.delete(prevRoom);
        } else {
          broadcastRoomState(prevRoom);
        }
      }

      socket.join(roomId);
      socket.data.roomId = roomId;

      if (!rooms.has(roomId)) {
        rooms.set(roomId, new Map());
      }

      const record = buildUserRecord(socket.id, user);
      rooms.get(roomId).set(socket.id, record);

      socket.emit("update-awareness", record);
      broadcastRoomState(roomId);
    });

    socket.on("update-user", ({ roomId, user } = {}) => {
      const targetRoom = roomId || socket.data.roomId;
      if (!targetRoom || !rooms.has(targetRoom)) return;

      const record = buildUserRecord(socket.id, user);
      rooms.get(targetRoom).set(socket.id, record);

      socket.emit("update-awareness", record);
      broadcastRoomState(targetRoom);
    });

    socket.on("document-meta-updated", ({ roomId, title } = {}) => {
      const targetRoom = roomId || socket.data.roomId;
      if (!targetRoom) return;
      socket.to(targetRoom).emit("document-meta-updated", { title });
    });

    socket.on("disconnect", () => {
      const roomId = socket.data.roomId;
      if (!roomId || !rooms.has(roomId)) return;

      const room = rooms.get(roomId);
      room.delete(socket.id);

      if (room.size === 0) {
        rooms.delete(roomId);
      } else {
        const users = getRoomUsers(roomId);
        io.to(roomId).emit("room-users", users);
        io.to(roomId).emit("user-left", users.length);
      }
    });
  });

  return {
    getRoomCount: () => rooms.size,
    getRoomUsers,
  };
}
