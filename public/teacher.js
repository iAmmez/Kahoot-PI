const socket = io();

const createRoomBtn = document.getElementById("createRoomBtn");
const createRoomMessage = document.getElementById("createRoomMessage");
const roomInfo = document.getElementById("roomInfo");
const quizSetSelect = document.getElementById("quizSetSelect");
const quizInfo = document.getElementById("quizInfo");
const playerList = document.getElementById("playerList");
const questionArea = document.getElementById("questionArea");
const nextQuestionBtn = document.getElementById("nextQuestionBtn");
const revealAnswerBtn = document.getElementById("revealAnswerBtn");
const answerCount = document.getElementById("answerCount");
const scoreboard = document.getElementById("scoreboard");

createRoomBtn.disabled = true;
socket.emit("teacher:get-quiz-sets");

createRoomBtn.addEventListener("click", () => {
  createRoomMessage.textContent = "";

  socket.emit("teacher:create-room", {
    quizId: quizSetSelect.value
  });
});

nextQuestionBtn.addEventListener("click", () => {
  socket.emit("teacher:start-next-question");

  revealAnswerBtn.disabled = false;
  answerCount.textContent = "";
});

revealAnswerBtn.addEventListener("click", () => {
  socket.emit("teacher:reveal-answer");

  revealAnswerBtn.disabled = true;
});

socket.on("teacher:quiz-sets", (quizSets) => {
  quizSetSelect.innerHTML = "";

  if (!quizSets.length) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = "No question sets found";
    quizSetSelect.appendChild(option);
    createRoomBtn.disabled = true;
    createRoomMessage.textContent = "Add a quiz JSON file to the quizzes folder.";
    return;
  }

  quizSets.forEach((quizSet) => {
    const option = document.createElement("option");
    option.value = quizSet.id;
    option.textContent = `${quizSet.title} (${quizSet.totalQuestions} questions)`;
    quizSetSelect.appendChild(option);
  });

  createRoomBtn.disabled = false;
  createRoomMessage.textContent = "";
});

socket.on("teacher:create-error", (message) => {
  createRoomMessage.textContent = message;
  createRoomBtn.disabled = false;
  quizSetSelect.disabled = false;
});

socket.on("teacher:room-created", ({ quizTitle, totalQuestions }) => {
  roomInfo.classList.remove("hidden");
  quizInfo.textContent = `${quizTitle} - ${totalQuestions} questions`;

  createRoomBtn.disabled = true;
  quizSetSelect.disabled = true;
  nextQuestionBtn.disabled = false;
});

socket.on("room:players-updated", (players) => {
  playerList.innerHTML = "";

  players.forEach((player) => {
    const li = document.createElement("li");
    li.textContent = `${player.name} - ${player.score} points`;
    playerList.appendChild(li);
  });
});

socket.on("quiz:new-question", (q) => {
  questionArea.innerHTML = `
    <h3>Question ${q.number} / ${q.total}</h3>
    <p class="question-type">${escapeHtml(formatQuestionType(q.type))}</p>
    <p class="question-text">${escapeHtml(q.question)}</p>
    ${renderTeacherQuestionDetails(q)}
  `;

  answerCount.textContent = "Answers: 0";
});

socket.on("quiz:answer-count", ({ count, total }) => {
  answerCount.textContent = `Answers: ${count} / ${total}`;
});

socket.on("quiz:answer-revealed", (result) => {
  questionArea.innerHTML += `
    <div class="answer-summary">
      <h3>Correct Answer</h3>
      ${renderRevealDetails(result)}
      <p>${escapeHtml(result.explanation || "")}</p>
    </div>
  `;

  updateScoreboard(result.players);
});

socket.on("quiz:finished", ({ players }) => {
  questionArea.innerHTML = `<h2>Quiz Finished</h2>`;
  nextQuestionBtn.disabled = true;
  revealAnswerBtn.disabled = true;

  updateScoreboard(players);
});

function updateScoreboard(players) {
  scoreboard.innerHTML = "";

  const sortedPlayers = [...players].sort((a, b) => b.score - a.score);

  sortedPlayers.forEach((player) => {
    const li = document.createElement("li");
    li.textContent = `${player.name} - ${player.score} points`;
    scoreboard.appendChild(li);
  });
}

function renderTeacherQuestionDetails(q) {
  if (["multiple-choice", "true-false"].includes(q.type)) {
    return `
      <ol>
        ${(q.choices || []).map((choice) => `<li>${escapeHtml(choice)}</li>`).join("")}
      </ol>
    `;
  }

  if (["fill-in-the-blank", "short-answer", "essay", "computational"].includes(q.type)) {
    return `<p class="muted">Students will type their answer.</p>`;
  }

  if (q.type === "matching") {
    return `
      <ul>
        ${(q.prompts || []).map((prompt) => `<li>${escapeHtml(prompt)}</li>`).join("")}
      </ul>
    `;
  }

  if (q.type === "drag-and-drop") {
    return `
      <p class="muted">Items: ${(q.items || []).map(escapeHtml).join(", ")}</p>
      <p class="muted">Targets: ${(q.targets || []).map(escapeHtml).join(", ")}</p>
    `;
  }

  if (q.type === "hotspot") {
    if (q.imageUrl) {
      return `<img class="teacher-preview-image" src="${escapeHtml(q.imageUrl)}" alt="Hotspot question image">`;
    }

    return `
      <ul>
        ${(q.hotspots || []).map((hotspot) => `<li>${escapeHtml(hotspot.label || hotspot.id)}</li>`).join("")}
      </ul>
    `;
  }

  return `<p class="muted">Students will submit an answer.</p>`;
}

function renderRevealDetails(result) {
  if (["multiple-choice", "true-false"].includes(result.type)) {
    const value = result.type === "true-false"
      ? String(result.correctAnswer === true ? "True" : "False")
      : `Choice ${Number(result.correctAnswer) + 1}`;
    return `<p>${escapeHtml(value)}</p>`;
  }

  if (result.correctAnswers && result.correctAnswers.length) {
    return `<p>${result.correctAnswers.map(escapeHtml).join(", ")}</p>`;
  }

  if (result.pairs && result.pairs.length) {
    return `
      <ul>
        ${result.pairs.map((pair) => `<li>${escapeHtml(pair.prompt)} = ${escapeHtml(pair.match)}</li>`).join("")}
      </ul>
    `;
  }

  if (result.correctPlacements) {
    return `
      <ul>
        ${Object.entries(result.correctPlacements).map(([item, target]) => `<li>${escapeHtml(item)} = ${escapeHtml(target)}</li>`).join("")}
      </ul>
    `;
  }

  if (result.correctHotspot) {
    return `<p>${escapeHtml(result.correctHotspot)}</p>`;
  }

  return `<p class="muted">No automatic answer key for this question.</p>`;
}

function formatQuestionType(type) {
  return String(type || "multiple-choice")
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
