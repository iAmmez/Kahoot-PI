const socket = io();
const { cssEscape, formatTime, typesetMath } = window.AppUtils;

let hasAnswered = false;
let currentQuestion = null;
let submissionCount = 0;
let joinedName = "";
let localTimerId = null;
let localRemainingTime = 0;
let localTimerPaused = false;

const joinSection = document.getElementById("joinSection");
const gameSection = document.getElementById("gameSection");
const scoreSection = document.getElementById("scoreSection");
const studentPageEyebrow = document.getElementById("studentPageEyebrow");
const studentPageTitle = document.getElementById("studentPageTitle");

const nameInput = document.getElementById("nameInput");
const joinBtn = document.getElementById("joinBtn");
const joinMessage = document.getElementById("joinMessage");

const questionNumber = document.getElementById("questionNumber");
const timeRemaining = document.getElementById("timeRemaining");
const questionPoints = document.getElementById("questionPoints");
const ownScoreDisplay = document.getElementById("ownScoreDisplay");
const pauseNotice = document.getElementById("pauseNotice");
const answerIndicator = document.getElementById("answerIndicator");
const questionText = document.getElementById("questionText");
const questionFigure = document.getElementById("questionFigure");
const choices = document.getElementById("choices");
const answerStatus = document.getElementById("answerStatus");
const explanation = document.getElementById("explanation");
const scoreboard = document.getElementById("scoreboard");
const studentHomeBtn = document.getElementById("studentHomeBtn");

function joinRoom() {
  const name = nameInput.value.trim();

  joinMessage.textContent = "";

  socket.emit("player:join-room", {
    name
  });
}

joinBtn.addEventListener("click", joinRoom);

studentHomeBtn.addEventListener("click", () => {
  window.location.href = "index.html";
});

socket.on("connect", () => {
  if (joinedName) {
    socket.emit("player:join-room", {
      name: joinedName
    });
  }
});

const params = new URLSearchParams(window.location.search);
const nameParam = params.get("name");

if (nameParam) {
  nameInput.value = nameParam.trim();
}

if (nameInput.value.trim()) {
  joinRoom();
}

socket.on("player:joined", ({ name }) => {
  joinedName = name;
  document.body.classList.add("student-game-active");
  studentPageEyebrow.classList.add("hidden");
  studentPageTitle.classList.add("hidden");
  joinSection.classList.add("hidden");
  gameSection.classList.remove("hidden");

  questionText.textContent = `Welcome, ${name}. Waiting for teacher to start...`;
  questionNumber.textContent = "";
  timeRemaining.textContent = "Time: --";
  questionPoints.textContent = "Points: --";
  questionFigure.innerHTML = "";
  questionFigure.classList.add("hidden");
  pauseNotice.classList.add("hidden");
  answerIndicator.classList.add("hidden");
  typesetMath(gameSection);
});

socket.on("player:join-error", (message) => {
  joinMessage.textContent = message;
});

socket.on("player:answer-error", (message) => {
  answerStatus.textContent = message;
});

socket.on("quiz:new-question", (q) => {
  hasAnswered = false;
  submissionCount = 0;
  currentQuestion = q;
  gameSection.classList.toggle("choice-question-active", ["multiple-choice", "true-false"].includes(q.type));

  questionNumber.textContent = `Question ${q.number} / ${q.total}`;
  questionPoints.textContent = `Points: ${q.points ?? 1}`;
  questionText.textContent = q.question;
  renderQuestionFigure(q);
  answerStatus.textContent = "";
  explanation.textContent = "";
  pauseNotice.classList.add("hidden");
  answerIndicator.classList.add("hidden");
  showQuestionContent();
  choices.innerHTML = "";
  choices.className = "choices";
  scoreSection.classList.add("hidden");

  renderQuestion(q);
  typesetMath(gameSection);
  startLocalTimer(q.timeLimit, false);
});

socket.on("quiz:timer", ({ remainingTime, isPaused }) => {
  startLocalTimer(remainingTime, isPaused);
});

socket.on("player:own-score-updated", ({ ownScore, showOwnScore }) => {
  updateOwnScore(ownScore, showOwnScore);
});

socket.on("quiz:state", ({ status }) => {
  if (status === "paused") {
    localTimerPaused = true;
    renderTimer();
    disableAnswerControls();
    hideQuestionContent();
    pauseNotice.classList.remove("hidden");
    answerStatus.textContent = hasAnswered ? answerStatus.textContent : "Quiz paused.";
  }

  if (status === "running" && currentQuestion && !hasAnswered) {
    localTimerPaused = false;
    renderTimer();
    pauseNotice.classList.add("hidden");
    showQuestionContent();
    enableAnswerControls();
    answerStatus.textContent = "";
  }

  if (status === "running" && currentQuestion && hasAnswered) {
    localTimerPaused = false;
    renderTimer();
    pauseNotice.classList.add("hidden");
    showQuestionContent();
    enableAnswerControls();
  }
});

socket.on("quiz:time-up", () => {
  stopLocalTimer();
  localRemainingTime = 0;
  localTimerPaused = false;
  renderTimer();
  disableAnswerControls();
  answerStatus.textContent = hasAnswered
    ? "Answer submitted. Waiting for result..."
    : "Time is up. Waiting for result...";
});

function renderQuestion(q) {
  if (["multiple-choice", "true-false"].includes(q.type)) {
    renderChoiceQuestion(q);
    return;
  }

  if (["fill-in-the-blank", "short-answer", "computational"].includes(q.type)) {
    renderTextQuestion(q, q.type === "computational" ? "number" : "text");
    return;
  }

  if (q.type === "essay") {
    renderEssayQuestion(q);
    return;
  }

  if (q.type === "matching") {
    renderMatchingQuestion(q);
    return;
  }

  if (q.type === "drag-and-drop") {
    renderDragDropQuestion(q);
    return;
  }

  if (q.type === "hotspot") {
    renderHotspotQuestion(q);
    return;
  }

  renderTextQuestion(q, "text");
}

function renderQuestionFigure(q) {
  questionFigure.innerHTML = "";

  if (!q.figureUrl) {
    questionFigure.classList.add("hidden");
    return;
  }

  const image = document.createElement("img");
  image.src = q.figureUrl;
  image.alt = "Question figure";
  questionFigure.appendChild(image);
  questionFigure.classList.remove("hidden");
}

function renderChoiceQuestion(q) {
  q.choices.forEach((choice, index) => {
    const button = document.createElement("button");
    button.className = `choice-btn choice-${index}`;
    button.textContent = choice;

    button.addEventListener("click", () => {
      markSelectedChoice(button);
      submitAnswer(q.type === "true-false" ? choice === "True" : index);
    });

    choices.appendChild(button);
  });
}

function renderTextQuestion(q, inputType) {
  const input = document.createElement("input");
  input.id = "textAnswer";
  input.type = inputType;
  input.placeholder = q.placeholder || "Type your answer";

  const button = document.createElement("button");
  button.className = "button primary";
  button.textContent = "Submit";
  button.addEventListener("click", () => submitAnswer(input.value.trim()));

  choices.className = "answer-panel";
  choices.appendChild(input);
  choices.appendChild(button);
}

function renderEssayQuestion(q) {
  const textarea = document.createElement("textarea");
  textarea.id = "essayAnswer";
  textarea.placeholder = q.placeholder || "Write your answer";
  textarea.rows = 6;

  const button = document.createElement("button");
  button.className = "button primary";
  button.textContent = "Submit";
  button.addEventListener("click", () => submitAnswer(textarea.value.trim()));

  choices.className = "answer-panel";
  choices.appendChild(textarea);
  choices.appendChild(button);
}

function renderMatchingQuestion(q) {
  choices.className = "answer-panel";
  const shuffledOptions = shuffleItems(uniqueItems(q.options || []));

  (q.prompts || []).forEach((prompt, index) => {
    const row = document.createElement("div");
    row.className = "match-row";

    const label = document.createElement("label");
    label.textContent = prompt;

    const select = document.createElement("select");
    select.dataset.promptIndex = index;
    select.dataset.promptText = prompt;
    select.innerHTML = `<option value="">Choose match</option>`;

    shuffledOptions.forEach((option) => {
      const optionEl = document.createElement("option");
      optionEl.value = option;
      optionEl.textContent = option;
      select.appendChild(optionEl);
    });

    row.appendChild(label);
    row.appendChild(select);
    choices.appendChild(row);
  });

  const button = document.createElement("button");
  button.className = "button primary";
  button.textContent = "Submit";
  button.addEventListener("click", () => {
    const answer = {};
    document.querySelectorAll("[data-prompt-index]").forEach((select) => {
      answer[select.dataset.promptIndex] = select.value;
      answer[select.dataset.promptText] = select.value;
    });
    submitAnswer(answer);
  });

  choices.appendChild(button);
}

function renderDragDropQuestion(q) {
  choices.className = "answer-panel";

  const itemBank = document.createElement("div");
  itemBank.className = "drag-bank";

  shuffleItems(q.items || []).forEach((item) => {
    const itemEl = document.createElement("button");
    itemEl.type = "button";
    itemEl.className = "drag-item";
    itemEl.draggable = true;
    itemEl.textContent = item;
    itemEl.dataset.dragItem = item;
    itemEl.addEventListener("dragstart", (event) => {
      event.dataTransfer.setData("text/plain", item);
    });

    itemBank.appendChild(itemEl);
  });

  choices.appendChild(itemBank);

  const targetGrid = document.createElement("div");
  targetGrid.className = "drop-targets";

  (q.targets || []).forEach((target) => {
    const targetEl = document.createElement("div");
    targetEl.className = "drop-target";
    targetEl.dataset.dropTarget = target;
    targetEl.innerHTML = `<strong>${target}</strong>`;
    targetEl.addEventListener("dragover", (event) => event.preventDefault());
    targetEl.addEventListener("drop", (event) => {
      event.preventDefault();
      const item = event.dataTransfer.getData("text/plain");
      const itemEl = choices.querySelector(`[data-drag-item="${cssEscape(item)}"]`);

      if (itemEl) {
        targetEl.appendChild(itemEl);
      }
    });

    targetGrid.appendChild(targetEl);
  });

  choices.appendChild(targetGrid);

  const button = document.createElement("button");
  button.className = "button primary";
  button.textContent = "Submit";
  button.addEventListener("click", () => {
    const answer = {};
    choices.querySelectorAll("[data-drop-target]").forEach((targetEl) => {
      targetEl.querySelectorAll("[data-drag-item]").forEach((itemEl) => {
        answer[itemEl.dataset.dragItem] = targetEl.dataset.dropTarget;
      });
    });
    submitAnswer(answer);
  });

  choices.appendChild(button);
}

function uniqueItems(items) {
  return [...new Set(items.map((item) => String(item)).filter(Boolean))];
}

function shuffleItems(items) {
  const shuffled = [...items];

  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const randomIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[randomIndex]] = [shuffled[randomIndex], shuffled[index]];
  }

  return shuffled;
}

function renderHotspotQuestion(q) {
  choices.className = "answer-panel";

  if (q.imageUrl) {
    const imageWrap = document.createElement("div");
    imageWrap.className = "hotspot-image-wrap";

    const image = document.createElement("img");
    image.src = q.imageUrl;
    image.alt = q.question;
    image.className = "hotspot-image";
    image.addEventListener("click", (event) => {
      const rect = image.getBoundingClientRect();
      const x = ((event.clientX - rect.left) / rect.width) * 100;
      const y = ((event.clientY - rect.top) / rect.height) * 100;
      submitAnswer({ x, y });
    });

    imageWrap.appendChild(image);
    choices.appendChild(imageWrap);
    return;
  }

  q.hotspots.forEach((hotspot) => {
    const button = document.createElement("button");
    button.className = "button secondary";
    button.textContent = hotspot.label || hotspot.id;
    button.addEventListener("click", () => submitAnswer({ hotspotId: hotspot.id }));
    choices.appendChild(button);
  });
}

function submitAnswer(answer) {
  if (typeof answer === "string" && answer.trim() === "") {
    answerStatus.textContent = "Please enter an answer.";
    return;
  }

  hasAnswered = true;
  submissionCount += 1;
  answerIndicator.classList.remove("hidden");
  answerIndicator.textContent = submissionCount > 1 ? "Answer resubmitted" : "Answer submitted";

  socket.emit("player:submit-answer", {
    answer
  });

  answerStatus.textContent = submissionCount > 1
    ? "Answer resubmitted. You can still change it before time is up."
    : "Answer submitted. You can still change it before time is up.";
}

socket.on("quiz:answer-revealed", (result) => {
  stopLocalTimer();
  pauseNotice.classList.add("hidden");
  showQuestionContent();
  disableAnswerControls();
  updateOwnScore(result.ownScore, result.showOwnScore);

  const { correctAnswer, explanation: explanationText, players } = result;
  const buttons = document.querySelectorAll(".choice-btn");

  buttons.forEach((btn, index) => {
    const isCorrectChoice = currentQuestion?.type === "true-false"
      ? btn.textContent === String(correctAnswer === true ? "True" : "False")
      : index === correctAnswer;

    if (isCorrectChoice) {
      btn.classList.add("correct");
    } else {
      btn.classList.add("wrong");
    }
  });

  if (!buttons.length) {
    explanation.textContent = buildResultText(result, explanationText);
  } else {
    explanation.textContent = explanationText;
  }

  scoreSection.classList.remove("hidden");
  updateScoreboard(players, result.scoreboardVisibility);
  typesetMath(gameSection);
});

function buildResultText(result, explanationText) {
  const parts = [];

  if (result.correctAnswers && result.correctAnswers.length) {
    parts.push(`Correct answer: ${result.correctAnswers.join(", ")}`);
  }

  if (result.requiredKeywords && result.requiredKeywords.length) {
    parts.push(`Required keywords: ${result.requiredKeywords.join(", ")}`);
  }

  if (result.pairs && result.pairs.length) {
    parts.push(`Correct matches: ${result.pairs.map((pair) => `${pair.prompt} = ${pair.match}`).join("; ")}`);
  }

  if (result.correctPlacements) {
    parts.push(`Correct placements: ${Object.entries(result.correctPlacements).map(([item, target]) => `${item} = ${target}`).join("; ")}`);
  }

  if (result.correctHotspot) {
    parts.push(`Correct hotspot: ${result.correctHotspot}`);
  }

  if (explanationText) {
    parts.push(explanationText);
  }

  return parts.join(" ");
}

socket.on("quiz:finished", ({ players, scoreboardVisibility, ownScore, showOwnScore }) => {
  stopLocalTimer();
  gameSection.classList.remove("choice-question-active");

  questionText.textContent = "Quiz Finished";
  questionNumber.textContent = "";
  timeRemaining.textContent = "Time: --";
  questionPoints.textContent = "Points: --";
  questionFigure.innerHTML = "";
  questionFigure.classList.add("hidden");
  pauseNotice.classList.add("hidden");
  answerIndicator.classList.add("hidden");
  showQuestionContent();
  choices.innerHTML = "";
  explanation.textContent = "";

  scoreSection.classList.remove("hidden");
  studentHomeBtn.classList.remove("hidden");
  updateOwnScore(ownScore, showOwnScore);
  updateScoreboard(players, scoreboardVisibility);
  typesetMath(document.body);
});

socket.on("quiz:restarted", ({ players, scoreboardVisibility, ownScore, showOwnScore }) => {
  stopLocalTimer();

  hasAnswered = false;
  submissionCount = 0;
  currentQuestion = null;
  gameSection.classList.remove("hidden");
  gameSection.classList.remove("choice-question-active");
  scoreSection.classList.add("hidden");
  studentHomeBtn.classList.add("hidden");
  questionNumber.textContent = "";
  timeRemaining.textContent = "Time: --";
  questionPoints.textContent = "Points: --";
  questionFigure.innerHTML = "";
  questionFigure.classList.add("hidden");
  pauseNotice.classList.add("hidden");
  answerIndicator.classList.add("hidden");
  showQuestionContent();
  questionText.textContent = "Quiz restarted. Waiting for teacher to start...";
  choices.innerHTML = "";
  choices.className = "choices";
  answerStatus.textContent = "";
  explanation.textContent = "";
  updateOwnScore(ownScore, showOwnScore);
  updateScoreboard(players, scoreboardVisibility);
  typesetMath(gameSection);
});

socket.on("room:closed", () => {
  stopLocalTimer();

  hasAnswered = false;
  submissionCount = 0;
  document.body.classList.remove("student-game-active");
  studentPageEyebrow.classList.remove("hidden");
  studentPageTitle.classList.remove("hidden");
  joinSection.classList.remove("hidden");
  gameSection.classList.add("hidden");
  gameSection.classList.remove("choice-question-active");
  scoreSection.classList.add("hidden");
  studentHomeBtn.classList.add("hidden");
  joinMessage.textContent = "The teacher closed the game. Wait for a new game, then join again.";
  questionText.textContent = "Waiting for teacher...";
  questionNumber.textContent = "";
  timeRemaining.textContent = "Time: --";
  questionPoints.textContent = "Points: --";
  questionFigure.innerHTML = "";
  questionFigure.classList.add("hidden");
  pauseNotice.classList.add("hidden");
  answerIndicator.classList.add("hidden");
  showQuestionContent();
  choices.innerHTML = "";
  answerStatus.textContent = "";
  explanation.textContent = "";
  typesetMath(document.body);
});

function disableAnswerControls() {
  choices.querySelectorAll("button, input, textarea, select").forEach((element) => {
    element.disabled = true;
  });
}

function enableAnswerControls() {
  choices.querySelectorAll("button, input, textarea, select").forEach((element) => {
    element.disabled = false;
  });
}

function markSelectedChoice(selectedButton) {
  choices.querySelectorAll(".choice-btn").forEach((button) => {
    button.classList.remove("selected-choice");
  });

  selectedButton.classList.add("selected-choice");
}

function hideQuestionContent() {
  questionText.classList.add("hidden");
  choices.classList.add("hidden");
}

function showQuestionContent() {
  questionText.classList.remove("hidden");
  choices.classList.remove("hidden");
}

function startLocalTimer(seconds, isPaused) {
  stopLocalTimer();
  localRemainingTime = Math.max(0, Number(seconds) || 0);
  localTimerPaused = Boolean(isPaused);
  renderTimer();

  localTimerId = setInterval(() => {
    if (localTimerPaused) return;

    localRemainingTime = Math.max(0, localRemainingTime - 1);
    renderTimer();

    if (localRemainingTime <= 0) {
      stopLocalTimer();
    }
  }, 1000);
}

function stopLocalTimer() {
  if (localTimerId) {
    clearInterval(localTimerId);
    localTimerId = null;
  }
}

function renderTimer() {
  timeRemaining.textContent = `${localTimerPaused ? "Paused" : "Time"}: ${formatTime(localRemainingTime)}`;
}

function updateScoreboard(players, visibility = "all") {
  scoreboard.innerHTML = "";

  if (visibility === "none") {
    const li = document.createElement("li");
    li.textContent = "Scores are hidden by the teacher.";
    scoreboard.appendChild(li);
    return;
  }

  if (visibility === "own" && !players.length) {
    const li = document.createElement("li");
    li.textContent = "Your score is not available yet.";
    scoreboard.appendChild(li);
    return;
  }

  const sortedPlayers = [...players].sort((a, b) => b.score - a.score);

  sortedPlayers.forEach((player) => {
    const li = document.createElement("li");
    li.textContent = `${player.name} - ${player.score} points`;
    scoreboard.appendChild(li);
  });
}

function updateOwnScore(score, showOwnScore) {
  if (!showOwnScore) {
    ownScoreDisplay.classList.add("hidden");
    return;
  }

  ownScoreDisplay.textContent = `My score: ${Number(score) || 0}`;
  ownScoreDisplay.classList.remove("hidden");
}
