const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const path = require("path");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, "../frontend")));

let sessions = {};
let scores = {};

io.on("connection", (socket) => {
  console.log(`User connected: ${socket.id}`);

  socket.on("join_session", ({ sessionId, username }) => {
    if (!sessions[sessionId]) {
      sessions[sessionId] = {
        gameMaster: socket.id,
        players: {},
        question: null,
        answer: null,
        status: "waiting",
        attempts: {},
        timer: null
      };
    }

    sessions[sessionId].players[socket.id] = username;
    scores[socket.id] = scores[socket.id] || 0;

    socket.join(sessionId);
    io.to(sessionId).emit("update_players", {
      players: sessions[sessionId].players,
      scores
    });
  });

  socket.on("create_question", ({ sessionId, question, answer }) => {
    let session = sessions[sessionId];
    if (!session || session.gameMaster !== socket.id) return;

    session.question = question;
    session.answer = answer.toLowerCase();
    io.to(sessionId).emit("question_created", question);
  });

  socket.on("start_game", ({ sessionId }) => {
    let session = sessions[sessionId];
    if (!session || session.gameMaster !== socket.id) return;

    if (Object.keys(session.players).length < 3) {
      socket.emit("error_message", "Need at least 3 players to start.");
      return;
    }

    session.status = "in-progress";
    io.to(sessionId).emit("game_started", { question: session.question });

    session.timer = setTimeout(() => {
      if (session.status === "in-progress") {
        session.status = "ended";
        io.to(sessionId).emit("game_timeout", {
          answer: session.answer
        });
      }
    }, 60000);
  });

  socket.on("player_guess", ({ sessionId, guess }) => {
    let session = sessions[sessionId];
    if (!session || session.status !== "in-progress") return;

    guess = guess.toLowerCase();
    session.attempts[socket.id] = (session.attempts[socket.id] || 0) + 1;

    if (guess === session.answer) {
      session.status = "ended";
      clearTimeout(session.timer);
      scores[socket.id] += 10;

      io.to(sessionId).emit("correct_answer", {
        winner: session.players[socket.id],
        answer: session.answer,
        scores
      });
    } else if (session.attempts[socket.id] >= 3) {
      socket.emit("no_more_attempts");
    } else {
      socket.emit("wrong_guess", {
        attemptsLeft: 3 - session.attempts[socket.id]
      });
    }
  });

  socket.on("disconnect", () => {
    console.log(`User disconnected: ${socket.id}`);
    for (let sessionId in sessions) {
      if (sessions[sessionId].players[socket.id]) {
        delete sessions[sessionId].players[socket.id];
        io.to(sessionId).emit("update_players", {
          players: sessions[sessionId].players,
          scores
        });
        if (Object.keys(sessions[sessionId].players).length === 0) {
          delete sessions[sessionId];
        }
      }
    }
  });
});
// // When a player submits a guess
// socket.on("makeGuess", (data) => {
//   console.log(`${socket.id} guessed: ${data.guess}`);

//   // Broadcast guess to all players in the same session
//   io.to(data.sessionId).emit("newGuess", {
//     playerId: socket.id,
//     guess: data.guess
//   });
// });

io.on("connection", (socket) => {
  console.log("A user connected:", socket.id);

  // Player joins a session
  socket.on("joinSession", (sessionId) => {
    socket.join(sessionId);
    console.log(`${socket.id} joined session ${sessionId}`);
  });

  // When a player submits a guess
  socket.on("makeGuess", (data) => {
    console.log(`${socket.id} guessed: ${data.guess}`);

    // Broadcast guess to all players in the same session
    io.to(data.sessionId).emit("newGuess", {
      playerId: socket.id,
      guess: data.guess
    });
  });

  // Disconnect
  socket.on("disconnect", () => {
    console.log("User disconnected:", socket.id);
  });
});

server.listen(3000, () => {
  console.log("Server running on http://localhost:3000");
});
