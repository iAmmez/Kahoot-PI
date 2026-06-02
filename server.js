const express = require("express");
const http = require("http");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: "10mb" }));
app.use(express.static(path.join(__dirname, "public")));

const quizzesDir = path.join(__dirname, "quizzes");
const figuresDir = path.join(__dirname, "public", "figures");
const dataDir = path.join(__dirname, "data");
const settingsPath = path.join(dataDir, "settings.json");

const GAME_ROOM = "active-game";
const DEFAULT_QUESTION_TIME_LIMIT = 30;
const DEFAULT_QUESTION_POINTS = 1;
const SCOREBOARD_VISIBILITY_OPTIONS = new Set(["all", "own", "none"]);
let activeGame = null;

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.scryptSync(String(password), salt, 64).toString("hex");

  return {
    algorithm: "scrypt",
    salt,
    hash
  };
}

function saveSettings(settings) {
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2));
}

function loadSettings() {
  try {
    if (fs.existsSync(settingsPath)) {
      return JSON.parse(fs.readFileSync(settingsPath, "utf8"));
    }
  } catch (error) {
    console.error("Unable to read settings:", error.message);
  }

  const defaultSettings = {
    teacherPassword: hashPassword("teacher")
  };

  saveSettings(defaultSettings);
  return defaultSettings;
}

function verifyPassword(password, passwordRecord) {
  if (!passwordRecord?.salt || !passwordRecord?.hash) return false;

  const attempted = hashPassword(password, passwordRecord.salt).hash;
  const storedBuffer = Buffer.from(passwordRecord.hash, "hex");
  const attemptedBuffer = Buffer.from(attempted, "hex");

  if (storedBuffer.length !== attemptedBuffer.length) return false;

  return crypto.timingSafeEqual(storedBuffer, attemptedBuffer);
}

function getSettings() {
  const settings = loadSettings();

  if (!settings.teacherPassword?.hash) {
    settings.teacherPassword = hashPassword("teacher");
    saveSettings(settings);
  }

  return settings;
}

app.post("/api/teacher-login", (req, res) => {
  const { password } = req.body || {};
  const settings = getSettings();

  if (verifyPassword(password, settings.teacherPassword)) {
    res.json({ ok: true });
    return;
  }

  res.status(401).json({ ok: false, message: "Incorrect password." });
});

app.post("/api/teacher-password", (req, res) => {
  const { currentPassword, newPassword } = req.body || {};

  if (!newPassword || String(newPassword).length < 4) {
    res.status(400).json({ ok: false, message: "New password must be at least 4 characters." });
    return;
  }

  const settings = getSettings();

  if (!verifyPassword(currentPassword, settings.teacherPassword)) {
    res.status(401).json({ ok: false, message: "Current password is incorrect." });
    return;
  }

  settings.teacherPassword = hashPassword(newPassword);
  saveSettings(settings);
  res.json({ ok: true, message: "Teacher password changed." });
});

function getSafeQuizId(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function getQuizFilePath(quizId) {
  const safeId = getSafeQuizId(quizId);
  if (!safeId) return null;

  const quizPath = path.join(quizzesDir, `${safeId}.json`);
  const resolvedPath = path.resolve(quizPath);
  const relativePath = path.relative(path.resolve(quizzesDir), resolvedPath);

  if (relativePath.startsWith("..") || path.isAbsolute(relativePath)) return null;

  return {
    id: safeId,
    path: resolvedPath
  };
}

function normalizeBuilderQuestion(question) {
  const type = getQuestionType(question);
  const normalized = {
    type,
    question: String(question.question || "").trim(),
    timeLimit: Math.max(1, Number(question.timeLimit) || DEFAULT_QUESTION_TIME_LIMIT),
    points: Math.max(0, Number(question.points) || 0)
  };

  if (question.figureUrl) normalized.figureUrl = String(question.figureUrl).trim();
  if (question.explanation) normalized.explanation = String(question.explanation).trim();

  if (type === "multiple-choice") {
    normalized.choices = (question.choices || []).map((choice) => String(choice).trim()).filter(Boolean);
    normalized.correctAnswer = Math.max(0, Number(question.correctAnswer) || 0);
  }

  if (type === "true-false") {
    normalized.choices = ["True", "False"];
    normalized.correctAnswer = Boolean(question.correctAnswer);
  }

  if (["short-answer", "fill-in-the-blank"].includes(type)) {
    const gradingMode = question.gradingMode === "keywords" ? "keywords" : "accepted";

    normalized.gradingMode = gradingMode;
    normalized.answers = (question.answers || [question.answer]).map((answer) => String(answer).trim()).filter(Boolean);
    normalized.requiredKeywords = (question.requiredKeywords || []).map((keyword) => String(keyword).trim()).filter(Boolean);
    normalized.placeholder = question.placeholder || "Type your answer";

    if (gradingMode === "keywords") {
      delete normalized.answers;
    } else {
      delete normalized.requiredKeywords;
    }
  }

  if (type === "computational") {
    normalized.answer = String(question.answer ?? question.correctAnswer ?? "").trim();
    normalized.tolerance = Math.max(0, Number(question.tolerance) || 0);
    normalized.placeholder = question.placeholder || "Type your answer";
  }

  if (type === "matching") {
    normalized.pairs = (question.pairs || []).map((pair) => ({
      prompt: String(pair.prompt || "").trim(),
      match: String(pair.match || "").trim()
    })).filter((pair) => pair.prompt || pair.match);
    normalized.options = (question.options || normalized.pairs.map((pair) => pair.match))
      .map((option) => String(option).trim())
      .filter(Boolean);
  }

  if (type === "drag-and-drop") {
    normalized.items = (question.items || []).map((item) => String(item).trim()).filter(Boolean);
    normalized.targets = (question.targets || []).map((target) => String(target).trim()).filter(Boolean);
    normalized.correctPlacements = {};

    Object.entries(question.correctPlacements || {}).forEach(([item, target]) => {
      const itemText = String(item || "").trim();
      const targetText = String(target || "").trim();

      if (itemText && targetText) {
        normalized.correctPlacements[itemText] = targetText;
      }
    });
  }

  if (type === "essay") {
    normalized.placeholder = question.placeholder || "Write your answer";
  }

  return normalized;
}

function normalizeBuilderQuiz(rawQuiz) {
  const title = String(rawQuiz?.title || "").trim();
  const questions = Array.isArray(rawQuiz?.questions)
    ? rawQuiz.questions.map(normalizeBuilderQuestion)
    : [];

  return {
    title,
    questions
  };
}

function validateBuilderQuiz(quiz) {
  const errors = [];

  if (!quiz.title) errors.push("Quiz title is required.");
  if (!quiz.questions.length) errors.push("Add at least one question.");

  quiz.questions.forEach((question, index) => {
    const label = `Question ${index + 1}`;

    if (!question.question) errors.push(`${label}: question text is required.`);

    if (question.type === "multiple-choice") {
      if (!question.choices || question.choices.length < 2) {
        errors.push(`${label}: add at least two choices.`);
      }

      if (question.correctAnswer < 0 || question.correctAnswer >= question.choices.length) {
        errors.push(`${label}: choose a valid correct answer.`);
      }
    }

    if (["short-answer", "fill-in-the-blank"].includes(question.type) && question.gradingMode === "keywords" && !question.requiredKeywords?.length) {
      errors.push(`${label}: add at least one required keyword.`);
    }

    if (["short-answer", "fill-in-the-blank"].includes(question.type) && question.gradingMode !== "keywords" && !question.answers?.length) {
      errors.push(`${label}: add at least one accepted answer.`);
    }

    if (question.type === "computational" && question.answer === "") {
      errors.push(`${label}: add the correct numeric answer.`);
    }

    if (question.type === "matching") {
      if (!question.pairs?.length || question.pairs.some((pair) => !pair.prompt || !pair.match)) {
        errors.push(`${label}: complete every prompt/match pair.`);
      }
    }

    if (question.type === "drag-and-drop") {
      if (!question.items?.length || !question.targets?.length || Object.keys(question.correctPlacements || {}).length !== question.items.length) {
        errors.push(`${label}: complete every item/target placement.`);
      }
    }
  });

  return errors;
}

app.get("/api/builder/quizzes", (req, res) => {
  res.json(getQuizSets());
});

app.get("/api/builder/quizzes/:id", (req, res) => {
  const quiz = loadQuizSet(req.params.id);

  if (!quiz) {
    res.status(404).json({ ok: false, message: "Quiz not found." });
    return;
  }

  res.json({ ok: true, quiz });
});

app.post("/api/builder/quizzes", (req, res) => {
  const quiz = normalizeBuilderQuiz(req.body?.quiz);
  const id = getSafeQuizId(req.body?.id || quiz.title);
  const fileInfo = getQuizFilePath(id);
  const errors = validateBuilderQuiz(quiz);

  if (!fileInfo) errors.push("Use a valid file name.");

  if (errors.length) {
    res.status(400).json({ ok: false, message: errors.join(" ") });
    return;
  }

  fs.mkdirSync(quizzesDir, { recursive: true });
  fs.writeFileSync(fileInfo.path, JSON.stringify(quiz, null, 2));
  res.json({ ok: true, id: fileInfo.id, message: "Quiz saved." });
});

function collectLocalFigurePathsFromQuiz(quiz) {
  const figurePaths = new Set();

  for (const question of quiz?.questions || []) {
    [question.figureUrl, question.imageUrl].forEach((url) => {
      if (!url || !String(url).startsWith("/figures/")) return;

      const fileName = path.basename(String(url));
      const resolvedPath = path.resolve(path.join(figuresDir, fileName));
      const relativePath = path.relative(path.resolve(figuresDir), resolvedPath);

      if (relativePath.startsWith("..") || path.isAbsolute(relativePath)) return;

      figurePaths.add(resolvedPath);
    });
  }

  return [...figurePaths];
}

app.delete("/api/builder/quizzes/:id", (req, res) => {
  const fileInfo = getQuizFilePath(req.params.id);

  if (!fileInfo || !fs.existsSync(fileInfo.path)) {
    res.status(404).json({ ok: false, message: "Quiz not found." });
    return;
  }

  let quiz = null;

  try {
    quiz = JSON.parse(fs.readFileSync(fileInfo.path, "utf8"));
  } catch (error) {
    res.status(400).json({ ok: false, message: "Quiz file could not be read." });
    return;
  }

  const deletedFigures = [];

  collectLocalFigurePathsFromQuiz(quiz).forEach((figurePath) => {
    if (!fs.existsSync(figurePath)) return;

    fs.unlinkSync(figurePath);
    deletedFigures.push(path.basename(figurePath));
  });

  fs.unlinkSync(fileInfo.path);

  res.json({
    ok: true,
    id: fileInfo.id,
    deletedFigures,
    message: `Quiz deleted.${deletedFigures.length ? ` Removed ${deletedFigures.length} figure file(s).` : ""}`
  });
});

function getPublicPlayers(players, answers = {}) {
  return Object.values(players).map((player) => ({
    name: player.name,
    score: player.score,
    connected: player.connected,
    answerStatus: answers[player.key] === undefined ? "waiting" : "submitted"
  }));
}

function getStudentScoreboardPlayers(room, playerKey) {
  if (room.scoreboardVisibility === "none") {
    return [];
  }

  if (room.scoreboardVisibility === "own") {
    const player = room.players[playerKey];

    return player ? [{
      name: player.name,
      score: player.score,
      connected: player.connected,
      answerStatus: room.answers[player.key] === undefined ? "waiting" : "submitted"
    }] : [];
  }

  return getPublicPlayers(room.players, room.answers);
}

function emitPlayerScoreEvent(room, eventName, payload = {}) {
  for (const player of Object.values(room.players)) {
    if (!player.connected || !player.id) continue;

    io.to(player.id).emit(eventName, {
      ...payload,
      players: getStudentScoreboardPlayers(room, player.key),
      scoreboardVisibility: room.scoreboardVisibility,
      ownScore: player.score,
      showOwnScore: room.showOwnScore
    });
  }
}

function emitTeacherScoreEvent(room, eventName, payload = {}) {
  io.to(room.teacherId).emit(eventName, {
    ...payload,
    players: getPublicPlayers(room.players, room.answers),
    scoreboardVisibility: room.scoreboardVisibility,
    answerLog: room.status === "finished" ? buildTeacherAnswerLog(room) : []
  });
}

function emitOwnScoreSettings(room) {
  for (const player of Object.values(room.players)) {
    if (!player.connected || !player.id) continue;

    io.to(player.id).emit("player:own-score-updated", {
      ownScore: player.score,
      showOwnScore: room.showOwnScore
    });
  }
}

function emitScoreEvent(room, eventName, payload = {}) {
  emitTeacherScoreEvent(room, eventName, payload);
  emitPlayerScoreEvent(room, eventName, payload);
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
  const quizFile = getQuizFilePath(quizId);
  if (!quizFile) return null;

  try {
    const quiz = JSON.parse(fs.readFileSync(quizFile.path, "utf8"));
    return isValidQuiz(quiz) ? quiz : null;
  } catch (error) {
    console.error(`Unable to load quiz set ${quizFile.id}:`, error.message);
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

function getRequiredKeywords(question) {
  return Array.isArray(question.requiredKeywords)
    ? question.requiredKeywords.map(normalizeText).filter(Boolean)
    : [];
}

function buildPublicQuestion(question, number, total) {
  const timeLimit = Number(question.timeLimit) > 0
    ? Number(question.timeLimit)
    : DEFAULT_QUESTION_TIME_LIMIT;
  const points = getQuestionPoints(question);
  const type = getQuestionType(question);
  const publicQuestion = {
    number,
    total,
    type,
    question: question.question,
    timeLimit,
    points
  };

  if (question.figureUrl) {
    publicQuestion.figureUrl = question.figureUrl;
  }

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

function buildTeacherQuestionPreview(question, number, total) {
  return buildPublicQuestion(question, number, total);
}

function getQuestionTimeLimit(question) {
  return Number(question?.timeLimit) > 0
    ? Number(question.timeLimit)
    : DEFAULT_QUESTION_TIME_LIMIT;
}

function getQuestionPoints(question) {
  return Number(question?.points) >= 0
    ? Number(question.points)
    : DEFAULT_QUESTION_POINTS;
}

function clearQuestionTimer(room) {
  if (room?.timerId) {
    clearInterval(room.timerId);
    room.timerId = null;
  }
}

function emitGameState(room) {
  io.to(GAME_ROOM).emit("quiz:state", {
    status: room.status,
    isPaused: room.status === "paused",
    remainingTime: room.remainingTime
  });
}

function startQuestionTimer(room) {
  clearQuestionTimer(room);

  room.timerId = setInterval(() => {
    if (!activeGame || activeGame !== room) {
      clearQuestionTimer(room);
      return;
    }

    if (room.status !== "running") return;

    room.remainingTime = Math.max(0, room.remainingTime - 1);
    io.to(GAME_ROOM).emit("quiz:timer", {
      remainingTime: room.remainingTime,
      isPaused: false
    });

    if (room.remainingTime <= 0) {
      clearQuestionTimer(room);
      room.status = "question-ended";
      io.to(GAME_ROOM).emit("quiz:time-up");
      emitGameState(room);
    }
  }, 1000);
}

function resetPlayersForRestart(room) {
  for (const player of Object.values(room.players)) {
    player.score = 0;
    player.lastAnswer = null;
    player.answerHistory = {};
  }
}

function scoreCurrentQuestion(room) {
  if (!room || room.currentQuestionIndex < 0) return;
  if (room.scoredQuestionIndexes.has(room.currentQuestionIndex)) return;

  const q = room.quiz.questions[room.currentQuestionIndex];
  const points = getQuestionPoints(q);

  for (const playerKey of Object.keys(room.players)) {
    const player = room.players[playerKey];
    const submittedAnswer = room.answers[playerKey];
    const isSubmitted = submittedAnswer !== undefined;
    const isCorrect = isSubmitted ? isAnswerCorrect(q, submittedAnswer) : false;
    const pointsEarned = isCorrect === true ? points : 0;

    if (pointsEarned > 0) {
      player.score += pointsEarned;
    }

    player.answerHistory[room.currentQuestionIndex] = {
      answer: submittedAnswer,
      submitted: isSubmitted,
      correct: isCorrect,
      pointsEarned
    };
  }

  room.scoredQuestionIndexes.add(room.currentQuestionIndex);
}

function formatAnswerForLog(question, answer) {
  if (answer === undefined || answer === null || answer === "") return "";

  const type = getQuestionType(question);

  if (type === "multiple-choice" && Array.isArray(question.choices)) {
    const choice = question.choices[Number(answer)];
    return choice !== undefined ? choice : String(answer);
  }

  if (type === "true-false") {
    return String(Boolean(answer));
  }

  if (typeof answer === "object") {
    return JSON.stringify(answer);
  }

  return String(answer);
}

function buildTeacherAnswerLog(room) {
  if (!room?.quiz?.questions) return [];

  const rows = [];

  for (const player of Object.values(room.players)) {
    room.quiz.questions.forEach((question, index) => {
      const entry = player.answerHistory?.[index] || {};

      rows.push({
        studentName: player.name,
        questionNumber: index + 1,
        question: question.question,
        answer: formatAnswerForLog(question, entry.answer),
        submitted: Boolean(entry.submitted),
        correct: entry.correct === null || entry.correct === undefined ? "" : String(entry.correct),
        pointsEarned: Number(entry.pointsEarned) || 0,
        totalScore: player.score
      });
    });
  }

  return rows;
}

function getPlayerKey(name) {
  return normalizeText(name);
}

function startQuestion(room) {
  clearQuestionTimer(room);
  scoreCurrentQuestion(room);
  emitOwnScoreSettings(room);

  room.currentQuestionIndex += 1;
  room.answers = {};

    if (room.currentQuestionIndex >= room.quiz.questions.length) {
      room.status = "finished";
      room.remainingTime = 0;
      room.endedByTeacher = false;
      emitScoreEvent(room, "quiz:finished", {
        endedByTeacher: false
      });
    emitGameState(room);
    return;
  }

  const q = room.quiz.questions[room.currentQuestionIndex];
  const publicQuestion = buildPublicQuestion(q, room.currentQuestionIndex + 1, room.quiz.questions.length);

  room.status = "running";
  room.remainingTime = getQuestionTimeLimit(q);

  io.to(GAME_ROOM).emit("quiz:new-question", publicQuestion);
  io.to(GAME_ROOM).emit("room:players-updated", getPublicPlayers(room.players, room.answers));
  io.to(GAME_ROOM).emit("quiz:timer", {
    remainingTime: room.remainingTime,
    isPaused: false
  });
  emitGameState(room);
  startQuestionTimer(room);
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
    if (question.gradingMode === "keywords") {
      const keywords = getRequiredKeywords(question);
      const normalizedAnswer = normalizeText(answer);

      if (!keywords.length) return null;
      return keywords.every((keyword) => normalizedAnswer.includes(keyword));
    }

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

    return pairs.every((pair, index) => {
      const selectedMatch = answer[index] ?? answer[String(index)] ?? answer[pair.prompt];
      return normalizeText(selectedMatch) === normalizeText(pair.match);
    });
  }

  if (type === "drag-and-drop") {
    const placements = question.correctPlacements || {};
    if (!answer || typeof answer !== "object") return false;

    const submittedPlacements = normalizeAnswerMap(answer);
    return Object.entries(placements).every(([item, target]) => (
      submittedPlacements[normalizeText(item)] === normalizeText(target)
    ));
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

function normalizeAnswerMap(answer) {
  const normalized = {};

  Object.entries(answer || {}).forEach(([key, value]) => {
    normalized[normalizeText(key)] = normalizeText(value);
  });

  return normalized;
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

  if (["fill-in-the-blank", "short-answer"].includes(type) && question.gradingMode === "keywords") {
    details.requiredKeywords = question.requiredKeywords || [];
  }

  if (["fill-in-the-blank", "short-answer"].includes(type) && question.gradingMode !== "keywords") {
    details.correctAnswers = question.answers || question.correctAnswers || [question.answer ?? question.correctAnswer].filter((value) => value !== undefined);
  }

  if (type === "computational") {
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
    clearQuestionTimer(activeGame);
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
  if (activeGame && activeGame.socketPlayerKeys[socketId]) {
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
      socketPlayerKeys: {},
      currentQuestionIndex: -1,
      answers: {},
      status: "waiting",
      remainingTime: 0,
      timerId: null,
      scoredQuestionIndexes: new Set(),
      endedByTeacher: false,
      scoreboardVisibility: "all",
      showOwnScore: true,
      quiz
    };

    socket.join(GAME_ROOM);

    socket.emit("teacher:room-created", {
      quizId,
      quizTitle: quiz.title,
      totalQuestions: quiz.questions.length,
      questions: quiz.questions.map((question, index) => (
        buildTeacherQuestionPreview(question, index + 1, quiz.questions.length)
      ))
    });

    emitGameState(activeGame);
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
    const playerKey = getPlayerKey(trimmedName);
    const existingPlayer = activeGame.players[playerKey];
    const gameAlreadyStarted = activeGame.currentQuestionIndex >= 0 || activeGame.status !== "waiting";

    if (existingPlayer && !gameAlreadyStarted && existingPlayer.connected) {
      socket.emit("player:join-error", "This name is already used. Please choose another name.");
      return;
    }

    if (!existingPlayer && gameAlreadyStarted) {
      socket.emit("player:join-error", "The quiz already started. Rejoin with the same name from the player list.");
      return;
    }

    socket.join(GAME_ROOM);

    if (existingPlayer?.id) {
      delete activeGame.socketPlayerKeys[existingPlayer.id];
    }

    activeGame.players[playerKey] = existingPlayer || {
      key: playerKey,
      name: trimmedName,
      score: 0,
      lastAnswer: null,
      answerHistory: {},
      connected: false
    };

    activeGame.players[playerKey].id = socket.id;
    activeGame.players[playerKey].connected = true;
    activeGame.players[playerKey].answerHistory = activeGame.players[playerKey].answerHistory || {};
    activeGame.socketPlayerKeys[socket.id] = playerKey;

    socket.emit("player:joined", {
      name: trimmedName,
      status: activeGame.status
    });
    socket.emit("player:own-score-updated", {
      ownScore: activeGame.players[playerKey].score,
      showOwnScore: activeGame.showOwnScore
    });

    io.to(GAME_ROOM).emit("room:players-updated", getPublicPlayers(activeGame.players, activeGame.answers));

    if (activeGame.currentQuestionIndex >= 0 && ["running", "paused"].includes(activeGame.status)) {
      const q = activeGame.quiz.questions[activeGame.currentQuestionIndex];
      socket.emit("quiz:new-question", buildPublicQuestion(q, activeGame.currentQuestionIndex + 1, activeGame.quiz.questions.length));
      socket.emit("quiz:timer", {
        remainingTime: activeGame.remainingTime,
        isPaused: activeGame.status === "paused"
      });
      socket.emit("quiz:state", {
        status: activeGame.status,
        isPaused: activeGame.status === "paused",
        remainingTime: activeGame.remainingTime
      });
    }

    if (activeGame.status === "finished") {
      socket.emit("quiz:finished", {
        players: getStudentScoreboardPlayers(activeGame, playerKey),
        scoreboardVisibility: activeGame.scoreboardVisibility,
        endedByTeacher: activeGame.endedByTeacher
      });
    }
  });

  socket.on("teacher:update-scoreboard-visibility", ({ visibility } = {}) => {
    const room = activeGame;

    if (!room || room.teacherId !== socket.id) return;
    if (room.status !== "waiting") return;
    if (!SCOREBOARD_VISIBILITY_OPTIONS.has(visibility)) return;

    room.scoreboardVisibility = visibility;
    socket.emit("teacher:scoreboard-visibility-updated", {
      visibility
    });
  });

  socket.on("teacher:update-own-score-visibility", ({ showOwnScore } = {}) => {
    const room = activeGame;

    if (!room || room.teacherId !== socket.id) return;
    if (room.status !== "waiting") return;

    room.showOwnScore = Boolean(showOwnScore);
    socket.emit("teacher:own-score-visibility-updated", {
      showOwnScore: room.showOwnScore
    });
    emitOwnScoreSettings(room);
  });

  socket.on("teacher:start-quiz", () => {
    const room = activeGame;

    if (!room || room.teacherId !== socket.id) return;
    if (room.status !== "waiting") return;

    room.currentQuestionIndex = -1;
    room.answers = {};
    startQuestion(room);
  });

  socket.on("teacher:start-next-question", () => {
    const room = activeGame;

    if (!room || room.teacherId !== socket.id) return;
    if (!["question-ended", "revealed", "running"].includes(room.status)) return;

    startQuestion(room);
  });

  socket.on("teacher:pause-quiz", () => {
    const room = activeGame;

    if (!room || room.teacherId !== socket.id) return;
    if (room.status !== "running") return;

    room.status = "paused";
    io.to(GAME_ROOM).emit("quiz:timer", {
      remainingTime: room.remainingTime,
      isPaused: true
    });
    emitGameState(room);
  });

  socket.on("teacher:resume-quiz", () => {
    const room = activeGame;

    if (!room || room.teacherId !== socket.id) return;
    if (room.status !== "paused") return;

    room.status = "running";
    io.to(GAME_ROOM).emit("quiz:timer", {
      remainingTime: room.remainingTime,
      isPaused: false
    });
    emitGameState(room);
  });

  socket.on("teacher:end-quiz", () => {
    const room = activeGame;

    if (!room || room.teacherId !== socket.id) return;

    clearQuestionTimer(room);
    scoreCurrentQuestion(room);
    room.status = "finished";
    room.remainingTime = 0;
    room.endedByTeacher = true;
    emitScoreEvent(room, "quiz:finished", {
      endedByTeacher: true
    });
    emitGameState(room);
  });

  socket.on("teacher:restart-quiz", () => {
    const room = activeGame;

    if (!room || room.teacherId !== socket.id) return;

    clearQuestionTimer(room);
    room.currentQuestionIndex = -1;
    room.answers = {};
    room.scoredQuestionIndexes = new Set();
    room.status = "waiting";
    room.remainingTime = 0;
    room.endedByTeacher = false;
    resetPlayersForRestart(room);

    emitScoreEvent(room, "quiz:restarted");
    io.to(GAME_ROOM).emit("room:players-updated", getPublicPlayers(room.players, room.answers));
    emitGameState(room);
  });

  socket.on("player:submit-answer", ({ answer, answerIndex } = {}) => {
    const room = findPlayerGame(socket.id);

    if (!room) return;
    if (room.currentQuestionIndex < 0) return;
    if (room.status !== "running") return;

    const q = room.quiz.questions[room.currentQuestionIndex];
    const submittedAnswer = answer !== undefined ? answer : answerIndex;
    const playerKey = room.socketPlayerKeys[socket.id];

    if (!q || submittedAnswer === undefined || submittedAnswer === null || submittedAnswer === "") return;

    room.answers[playerKey] = submittedAnswer;
    room.players[playerKey].lastAnswer = submittedAnswer;
    room.players[playerKey].answerHistory[room.currentQuestionIndex] = {
      answer: submittedAnswer,
      submitted: true,
      correct: null,
      pointsEarned: 0
    };

    io.to(GAME_ROOM).emit("quiz:answer-count", {
      count: Object.keys(room.answers).length,
      total: Object.keys(room.players).length
    });
    io.to(GAME_ROOM).emit("room:players-updated", getPublicPlayers(room.players, room.answers));
  });

  socket.on("teacher:reveal-answer", () => {
    const room = activeGame;

    if (!room || room.teacherId !== socket.id) return;
    if (room.currentQuestionIndex < 0) return;

    const q = room.quiz.questions[room.currentQuestionIndex];
    const revealDetails = getRevealDetails(q);

    if (room.status === "revealed") return;

    clearQuestionTimer(room);
    room.status = "revealed";
    room.remainingTime = 0;

    scoreCurrentQuestion(room);

    emitScoreEvent(room, "quiz:answer-revealed", {
      ...revealDetails,
      explanation: q.explanation
    });
    emitGameState(room);
  });

  socket.on("disconnect", () => {
    if (activeGame) {
      const room = activeGame;

      const playerKey = room.socketPlayerKeys[socket.id];

      if (playerKey && room.players[playerKey]) {
        room.players[playerKey].connected = false;
        delete room.socketPlayerKeys[socket.id];
        io.to(GAME_ROOM).emit("room:players-updated", getPublicPlayers(room.players, room.answers));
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
