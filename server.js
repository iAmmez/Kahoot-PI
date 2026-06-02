const express = require("express");
const http = require("http");
const path = require("path");
const fs = require("fs");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;

app.use(express.static(path.join(__dirname, "public")));

const quizzesDir = path.join(__dirname, "quizzes");

const GAME_ROOM = "active-game";
let activeGame = null;

function getPublicPlayers(players) {
  return Object.values(players).map((player) => ({
    name: player.name,
    score: player.score
  }));
}

function isValidQuiz(quiz) {
  return (
    quiz &&
    typeof quiz.title === "string" &&
    Array.isArray(quiz.questions) &&
    quiz.questions.length > 0
  );
}

function loadQuizSet(quizId) {
  if (!quizId || !/^[a-z0-9._-]+$/i.test(quizId)) {
    return null;
  }

  const quizPath = path.join(quizzesDir, `${quizId}.json`);
  const resolvedPath = path.resolve(quizPath);
  const relativePath = path.relative(path.resolve(quizzesDir), resolvedPath);

  if (relativePath.startsWith("..") || path.isAbsolute(relativePath)) {
    return null;
  }

  try {
    const quiz = JSON.parse(fs.readFileSync(resolvedPath, "utf8"));
    return isValidQuiz(quiz) ? quiz : null;
  } catch (error) {
    console.error(`Unable to load quiz set ${quizId}:`, error.message);
    return null;
  }
}

function getQuizSets() {
  let fileNames = [];

  try {
    fileNames = fs.readdirSync(quizzesDir);
  } catch (error) {
    console.error("Unable to read quiz sets:", error.message);
  }

  return fileNames
    .filter((fileName) => fileName.toLowerCase().endsWith(".json"))
    .map((fileName) => {
      const id = path.basename(fileName, ".json");
      const quiz = loadQuizSet(id);

      if (!quiz) return null;

      return {
        id,
        title: quiz.title,
        totalQuestions: quiz.questions.length
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.title.localeCompare(b.title));
}

function getQuestionType(question) {
  const type = (question.type || "multiple-choice").toLowerCase();
  const aliases = {
    multiple_choice: "multiple-choice",
    multiplechoice: "multiple-choice",
    true_false: "true-false",
    truefalse: "true-false",
    fill_blank: "fill-in-the-blank",
    fill_in_the_blank: "fill-in-the-blank",
    fillintheblank: "fill-in-the-blank",
    shortanswer: "short-answer",
    short_answer: "short-answer",
    problem: "computational",
    problem_solving: "computational",
    "problem-solving": "computational",
    drag_drop: "drag-and-drop",
    draganddrop: "drag-and-drop"
  };

  return aliases[type] || type;
}

function normalizeText(value) {
  return String(value ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

function getCorrectTexts(question) {
  const answers = question.answers || question.correctAnswers || question.acceptableAnswers;

  if (Array.isArray(answers)) {
    return answers.map(normalizeText);
  }

  if (question.answer !== undefined) {
    return [normalizeText(question.answer)];
  }

  if (question.correctAnswer !== undefined && !Array.isArray(question.choices)) {
    return [normalizeText(question.correctAnswer)];
  }

  return [];
}

function buildPublicQuestion(question, number, total) {
  const type = getQuestionType(question);
  const publicQuestion = {
    number,
    total,
    type,
    question: question.question,
    timeLimit: question.timeLimit
  };

  if (["multiple-choice", "true-false"].includes(type)) {
    publicQuestion.choices = type === "true-false" ? question.choices || ["True", "False"] : question.choices || [];
  }

  if (["fill-in-the-blank", "short-answer", "essay", "computational"].includes(type)) {
    publicQuestion.placeholder = question.placeholder || "Type your answer";
  }

  if (type === "matching") {
    publicQuestion.prompts = (question.pairs || []).map((pair) => pair.prompt);
    publicQuestion.options = question.options || (question.pairs || []).map((pair) => pair.match);
  }

  if (type === "drag-and-drop") {
    publicQuestion.items = question.items || [];
    publicQuestion.targets = question.targets || [];
  }

  if (type === "hotspot") {
    publicQuestion.imageUrl = question.imageUrl;
    publicQuestion.hotspots = (question.hotspots || []).map((hotspot) => ({
      id: hotspot.id,
      label: hotspot.label,
      x: hotspot.x,
      y: hotspot.y,
      width: hotspot.width,
      height: hotspot.height
    }));
  }

  return publicQuestion;
}

function isAnswerCorrect(question, answer) {
  const type = getQuestionType(question);

  if (type === "multiple-choice") {
    return answer === question.correctAnswer;
  }

  if (type === "true-false") {
    const choices = question.choices || ["True", "False"];
    const correctAnswer = typeof question.correctAnswer === "boolean"
      ? question.correctAnswer
      : choices[question.correctAnswer] === "True";
    return Boolean(answer) === correctAnswer;
  }

  if (["fill-in-the-blank", "short-answer"].includes(type)) {
    const correctTexts = getCorrectTexts(question);
    if (!correctTexts.length) return null;
    return correctTexts.includes(normalizeText(answer));
  }

  if (type === "computational") {
    const expected = Number(question.answer ?? question.correctAnswer);
    const actual = Number(answer);
    const tolerance = Number(question.tolerance ?? 0);

    if (!Number.isNaN(expected) && !Number.isNaN(actual)) {
      return Math.abs(actual - expected) <= tolerance;
    }

    const correctTexts = getCorrectTexts(question);
    return correctTexts.length ? correctTexts.includes(normalizeText(answer)) : null;
  }

  if (type === "matching") {
    const pairs = question.pairs || [];
    if (!answer || typeof answer !== "object") return false;

    return pairs.every((pair, index) => normalizeText(answer[index]) === normalizeText(pair.match));
  }

  if (type === "drag-and-drop") {
    const placements = question.correctPlacements || {};
    if (!answer || typeof answer !== "object") return false;

    return Object.keys(placements).every((item) => normalizeText(answer[item]) === normalizeText(placements[item]));
  }

  if (type === "hotspot") {
    if (!answer || typeof answer !== "object") return false;

    const hotspots = question.hotspots || [];
    const correctHotspot = hotspots.find((hotspot) => hotspot.correct || hotspot.id === question.correctHotspot);

    if (!correctHotspot) return null;

    if (answer.hotspotId) {
      return answer.hotspotId === correctHotspot.id;
    }

    const x = Number(answer.x);
    const y = Number(answer.y);

    return (
      x >= Number(correctHotspot.x) &&
      x <= Number(correctHotspot.x) + Number(correctHotspot.width) &&
      y >= Number(correctHotspot.y) &&
      y <= Number(correctHotspot.y) + Number(correctHotspot.height)
    );
  }

  return null;
}

function getRevealDetails(question) {
  const type = getQuestionType(question);
  const details = { type };

  if (type === "multiple-choice") {
    details.correctAnswer = question.correctAnswer;
  }

  if (type === "true-false") {
    const choices = question.choices || ["True", "False"];
    details.correctAnswer = typeof question.correctAnswer === "boolean"
      ? question.correctAnswer
      : choices[question.correctAnswer] === "True";
  }

  if (["fill-in-the-blank", "short-answer", "computational"].includes(type)) {
    details.correctAnswers = question.answers || question.correctAnswers || [question.answer ?? question.correctAnswer].filter((value) => value !== undefined);
  }

  if (type === "matching") {
    details.pairs = question.pairs || [];
  }

  if (type === "drag-and-drop") {
    details.correctPlacements = question.correctPlacements || {};
  }

  if (type === "hotspot") {
    details.correctHotspot = question.correctHotspot || (question.hotspots || []).find((hotspot) => hotspot.correct)?.id;
  }

  return details;
}

function closeActiveGame() {
  if (activeGame) {
    io.to(GAME_ROOM).emit("room:closed");
    io.in(GAME_ROOM).socketsLeave(GAME_ROOM);
    activeGame = null;
  }
}

function closeTeacherRoom(socketId) {
  if (activeGame && activeGame.teacherId === socketId) {
    closeActiveGame();
  }
}

function findPlayerGame(socketId) {
  if (activeGame && activeGame.players[socketId]) {
    return activeGame;
  }

  return null;
}

io.on("connection", (socket) => {
  console.log("Connected:", socket.id);

  socket.on("teacher:get-quiz-sets", () => {
    socket.emit("teacher:quiz-sets", getQuizSets());
  });

  socket.on("teacher:create-room", ({ quizId } = {}) => {
    const quiz = loadQuizSet(quizId);

    if (!quiz) {
      socket.emit("teacher:create-error", "Please choose a valid question set.");
      return;
    }

    closeActiveGame();

    activeGame = {
      teacherId: socket.id,
      players: {},
      currentQuestionIndex: -1,
      answers: {},
      quiz
    };

    socket.join(GAME_ROOM);

    socket.emit("teacher:room-created", {
      quizId,
      quizTitle: quiz.title,
      totalQuestions: quiz.questions.length
    });
  });

  socket.on("player:join-room", ({ name }) => {
    if (!activeGame) {
      socket.emit("player:join-error", "No game has been created yet. Please wait for your teacher.");
      return;
    }

    if (!name || name.trim() === "") {
      socket.emit("player:join-error", "Please enter your name.");
      return;
    }

    const trimmedName = name.trim();
    const nameAlreadyUsed = Object.values(activeGame.players).some(
      (player) => player.name.toLowerCase() === trimmedName.toLowerCase()
    );

    if (nameAlreadyUsed) {
      socket.emit("player:join-error", "This name is already used in this game.");
      return;
    }

    socket.join(GAME_ROOM);

    activeGame.players[socket.id] = {
      id: socket.id,
      name: trimmedName,
      score: 0,
      lastAnswer: null
    };

    socket.emit("player:joined", {
      name: trimmedName
    });

    io.to(GAME_ROOM).emit("room:players-updated", getPublicPlayers(activeGame.players));
  });

  socket.on("teacher:start-next-question", () => {
    const room = activeGame;

    if (!room || room.teacherId !== socket.id) return;

    room.currentQuestionIndex += 1;
    room.answers = {};

    if (room.currentQuestionIndex >= room.quiz.questions.length) {
      io.to(GAME_ROOM).emit("quiz:finished", {
        players: getPublicPlayers(room.players)
      });
      return;
    }

    const q = room.quiz.questions[room.currentQuestionIndex];
    const publicQuestion = buildPublicQuestion(q, room.currentQuestionIndex + 1, room.quiz.questions.length);

    io.to(GAME_ROOM).emit("quiz:new-question", publicQuestion);
  });

  socket.on("player:submit-answer", ({ answer, answerIndex } = {}) => {
    const room = findPlayerGame(socket.id);

    if (!room) return;
    if (room.currentQuestionIndex < 0) return;

    const q = room.quiz.questions[room.currentQuestionIndex];
    const submittedAnswer = answer !== undefined ? answer : answerIndex;

    if (!q || submittedAnswer === undefined || submittedAnswer === null || submittedAnswer === "") return;

    if (room.answers[socket.id] !== undefined) {
      socket.emit("player:answer-error", "You already answered.");
      return;
    }

    room.answers[socket.id] = submittedAnswer;
    room.players[socket.id].lastAnswer = submittedAnswer;

    io.to(GAME_ROOM).emit("quiz:answer-count", {
      count: Object.keys(room.answers).length,
      total: Object.keys(room.players).length
    });
  });

  socket.on("teacher:reveal-answer", () => {
    const room = activeGame;

    if (!room || room.teacherId !== socket.id) return;
    if (room.currentQuestionIndex < 0) return;

    const q = room.quiz.questions[room.currentQuestionIndex];
    const revealDetails = getRevealDetails(q);

    for (const playerId in room.answers) {
      if (isAnswerCorrect(q, room.answers[playerId]) === true) {
        room.players[playerId].score += 100;
      }
    }

    io.to(GAME_ROOM).emit("quiz:answer-revealed", {
      ...revealDetails,
      explanation: q.explanation,
      players: getPublicPlayers(room.players)
    });
  });

  socket.on("disconnect", () => {
    if (activeGame) {
      const room = activeGame;

      if (room.players[socket.id]) {
        delete room.players[socket.id];
        io.to(GAME_ROOM).emit("room:players-updated", getPublicPlayers(room.players));
      }

      if (room.teacherId === socket.id) {
        closeActiveGame();
      }
    }

    console.log("Disconnected:", socket.id);
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
