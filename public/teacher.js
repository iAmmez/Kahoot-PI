const socket = io();
const { escapeHtml, formatCsvCell, formatTime, typesetMath } = window.AppUtils;

const createRoomBtn = document.getElementById("createRoomBtn");
const createRoomMessage = document.getElementById("createRoomMessage");
const roomInfo = document.getElementById("roomInfo");
const quizSetSelect = document.getElementById("quizSetSelect");
const quizInfo = document.getElementById("quizInfo");
const securitySettingsBtn = document.getElementById("securitySettingsBtn");
const questionBuilderBtn = document.getElementById("questionBuilderBtn");
const changePasswordForm = document.getElementById("changePasswordForm");
const currentPasswordInput = document.getElementById("currentPasswordInput");
const newPasswordInput = document.getElementById("newPasswordInput");
const confirmPasswordInput = document.getElementById("confirmPasswordInput");
const changePasswordMessage = document.getElementById("changePasswordMessage");
const scoreboardVisibilityControl = document.getElementById("scoreboardVisibilityControl");
const scoreboardVisibilitySelect = document.getElementById("scoreboardVisibilitySelect");
const ownScoreVisibilitySelect = document.getElementById("ownScoreVisibilitySelect");
const scoreboardVisibilityMessage = document.getElementById("scoreboardVisibilityMessage");
const questionArea = document.getElementById("questionArea");
const prevQuestionPreviewBtn = document.getElementById("prevQuestionPreviewBtn");
const nextQuestionPreviewBtn = document.getElementById("nextQuestionPreviewBtn");
const questionPreviewMeta = document.getElementById("questionPreviewMeta");
const startQuizBtn = document.getElementById("startQuizBtn");
const nextQuestionBtn = document.getElementById("nextQuestionBtn");
const revealAnswerBtn = document.getElementById("revealAnswerBtn");
const pauseQuizBtn = document.getElementById("pauseQuizBtn");
const restartQuizBtn = document.getElementById("restartQuizBtn");
const endQuizBtn = document.getElementById("endQuizBtn");
const teacherHomeBtn = document.getElementById("teacherHomeBtn");
const teacherTimer = document.getElementById("teacherTimer");
const answerCount = document.getElementById("answerCount");
const teacherScoreboardSection = document.getElementById("teacherScoreboardSection");
const teacherScoreboard = document.getElementById("teacherScoreboard");
const quizLogSection = document.getElementById("quizLogSection");
const exportLogBtn = document.getElementById("exportLogBtn");
const quizLogTable = document.getElementById("quizLogTable");
const studentConnectionCount = document.getElementById("studentConnectionCount");
const studentDashboard = document.getElementById("studentDashboard");
const teacherBottomBar = document.getElementById("teacherBottomBar");
const bottomBarToggleBtn = document.getElementById("bottomBarToggleBtn");
const bottomBarContent = document.getElementById("bottomBarContent");

let quizStatus = "idle";
let questionPreviews = [];
let previewIndex = 0;
let currentQuestionNumber = 0;
let finalAnswerLog = [];

createRoomBtn.disabled = true;
socket.emit("teacher:get-quiz-sets");

securitySettingsBtn.addEventListener("click", () => {
  changePasswordForm.classList.toggle("hidden");
  changePasswordMessage.classList.remove("success");
  changePasswordMessage.textContent = "";

  if (changePasswordForm.classList.contains("hidden")) {
    changePasswordForm.reset();
    return;
  }

  currentPasswordInput.focus();
});

changePasswordForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  changePasswordMessage.classList.remove("success");
  changePasswordMessage.textContent = "";

  if (newPasswordInput.value !== confirmPasswordInput.value) {
    changePasswordMessage.textContent = "New passwords do not match.";
    confirmPasswordInput.focus();
    return;
  }

  try {
    const response = await fetch("/api/teacher-password", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        currentPassword: currentPasswordInput.value,
        newPassword: newPasswordInput.value
      })
    });
    const result = await response.json();

    if (!response.ok) {
      changePasswordMessage.textContent = result.message || "Unable to change password.";
      currentPasswordInput.focus();
      return;
    }

    changePasswordMessage.classList.add("success");
    changePasswordMessage.textContent = result.message || "Teacher password changed.";
    changePasswordForm.reset();
  } catch (error) {
    changePasswordMessage.textContent = "Unable to change password. Please try again.";
  }
});

createRoomBtn.addEventListener("click", () => {
  createRoomMessage.textContent = "";

  socket.emit("teacher:create-room", {
    quizId: quizSetSelect.value
  });
});

questionBuilderBtn.addEventListener("click", () => {
  sessionStorage.setItem("teacherBuilderAllowed", "true");
  window.location.href = "builder.html";
});

scoreboardVisibilitySelect.addEventListener("change", () => {
  scoreboardVisibilityMessage.textContent = "";
  socket.emit("teacher:update-scoreboard-visibility", {
    visibility: scoreboardVisibilitySelect.value
  });
});

ownScoreVisibilitySelect.addEventListener("change", () => {
  scoreboardVisibilityMessage.textContent = "";
  socket.emit("teacher:update-own-score-visibility", {
    showOwnScore: ownScoreVisibilitySelect.value === "show"
  });
});

startQuizBtn.addEventListener("click", () => {
  socket.emit("teacher:start-quiz");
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

pauseQuizBtn.addEventListener("click", () => {
  socket.emit(quizStatus === "paused" ? "teacher:resume-quiz" : "teacher:pause-quiz");
});

restartQuizBtn.addEventListener("click", () => {
  socket.emit("teacher:restart-quiz");
});

endQuizBtn.addEventListener("click", () => {
  socket.emit("teacher:end-quiz");
});

teacherHomeBtn.addEventListener("click", () => {
  window.location.href = "index.html";
});

exportLogBtn.addEventListener("click", () => {
  exportAnswerLogCsv();
});

prevQuestionPreviewBtn.addEventListener("click", () => {
  if (previewIndex > 0) {
    previewIndex -= 1;
    renderQuestionPreview();
  }
});

nextQuestionPreviewBtn.addEventListener("click", () => {
  if (previewIndex < questionPreviews.length - 1) {
    previewIndex += 1;
    renderQuestionPreview();
  }
});

bottomBarToggleBtn.addEventListener("click", () => {
  teacherBottomBar.classList.toggle("collapsed");
  bottomBarContent.classList.toggle("hidden");
  bottomBarToggleBtn.textContent = teacherBottomBar.classList.contains("collapsed")
    ? "Show Panel"
    : "Hide Panel";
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

socket.on("teacher:room-created", ({ quizTitle, totalQuestions, questions }) => {
  roomInfo.classList.remove("hidden");
  scoreboardVisibilityControl.classList.remove("hidden");
  quizInfo.textContent = `${quizTitle} - ${totalQuestions} questions`;
  questionPreviews = questions || [];
  previewIndex = 0;
  currentQuestionNumber = 0;
  renderQuestionPreview();

  createRoomBtn.disabled = true;
  quizSetSelect.disabled = true;
  scoreboardVisibilitySelect.disabled = false;
  ownScoreVisibilitySelect.disabled = false;
  startQuizBtn.disabled = false;
  restartQuizBtn.disabled = false;
  endQuizBtn.disabled = false;
  answerCount.textContent = "";
  teacherTimer.textContent = "Time: --";
  finalAnswerLog = [];
  renderAnswerLog([]);
  quizLogSection.classList.add("hidden");
});

socket.on("room:players-updated", (players) => {
  updateStudentDashboard(players);
});

socket.on("quiz:new-question", (q) => {
  currentQuestionNumber = q.number;
  previewIndex = Math.max(0, q.number - 1);
  renderQuestionPreview();

  answerCount.textContent = "Answers: 0";
  startQuizBtn.disabled = true;
  scoreboardVisibilitySelect.disabled = true;
  ownScoreVisibilitySelect.disabled = true;
  nextQuestionBtn.disabled = false;
  revealAnswerBtn.disabled = false;
  pauseQuizBtn.disabled = false;
  restartQuizBtn.disabled = false;
  endQuizBtn.disabled = false;
});

socket.on("quiz:answer-count", ({ count, total }) => {
  answerCount.textContent = `Answers: ${count} / ${total}`;
});

socket.on("teacher:scoreboard-visibility-updated", ({ visibility }) => {
  scoreboardVisibilitySelect.value = visibility;
  scoreboardVisibilityMessage.textContent = "Saved";
});

socket.on("teacher:own-score-visibility-updated", ({ showOwnScore }) => {
  ownScoreVisibilitySelect.value = showOwnScore ? "show" : "hide";
  scoreboardVisibilityMessage.textContent = "Saved";
});

socket.on("quiz:timer", ({ remainingTime, isPaused }) => {
  teacherTimer.textContent = `${isPaused ? "Paused" : "Time"}: ${formatTime(remainingTime)}`;
});

socket.on("quiz:state", ({ status, isPaused, remainingTime }) => {
  quizStatus = status;

  pauseQuizBtn.textContent = isPaused ? "Resume Quiz" : "Pause Quiz";
  pauseQuizBtn.disabled = !["running", "paused"].includes(status);
  startQuizBtn.disabled = status !== "waiting";
  nextQuestionBtn.disabled = !["question-ended", "revealed", "running"].includes(status);
  revealAnswerBtn.disabled = !["running", "paused", "question-ended"].includes(status);
  restartQuizBtn.disabled = status === "idle";
  endQuizBtn.disabled = status === "idle" || status === "finished";
  if (remainingTime > 0 || ["running", "paused"].includes(status)) {
    teacherTimer.textContent = `${isPaused ? "Paused" : "Time"}: ${formatTime(remainingTime)}`;
  }
});

socket.on("quiz:time-up", () => {
  teacherTimer.textContent = "Time: 0:00";
  answerCount.textContent = `${answerCount.textContent || "Answers: 0"} - time is up`;
});

socket.on("quiz:answer-revealed", (result) => {
  if (currentQuestionNumber > 0) {
    previewIndex = currentQuestionNumber - 1;
    renderQuestionPreview();
  }

  questionArea.innerHTML += `
    <div class="answer-summary">
      <h3>Correct Answer</h3>
      ${renderRevealDetails(result)}
      <p>${escapeHtml(result.explanation || "")}</p>
    </div>
  `;

  updateStudentDashboard(result.players);
  typesetMath(questionArea);
});

socket.on("quiz:finished", ({ players, answerLog }) => {
  questionArea.innerHTML = `<h2>Quiz Finished</h2>`;
  questionPreviewMeta.textContent = "Quiz finished";
  startQuizBtn.disabled = true;
  nextQuestionBtn.disabled = true;
  revealAnswerBtn.disabled = true;
  pauseQuizBtn.disabled = true;
  endQuizBtn.disabled = true;
  restartQuizBtn.disabled = false;
  teacherHomeBtn.classList.remove("hidden");
  teacherTimer.textContent = "Time: --";

  updateStudentDashboard(players);
  renderTeacherScoreboard(players);
  teacherScoreboardSection.classList.remove("hidden");
  finalAnswerLog = answerLog || [];
  renderAnswerLog(finalAnswerLog);
  quizLogSection.classList.remove("hidden");
  typesetMath(questionArea);
});

socket.on("quiz:restarted", ({ players }) => {
  currentQuestionNumber = 0;
  previewIndex = 0;
  renderQuestionPreview();
  answerCount.textContent = "";
  teacherTimer.textContent = "Time: --";
  startQuizBtn.disabled = false;
  scoreboardVisibilitySelect.disabled = false;
  ownScoreVisibilitySelect.disabled = false;
  nextQuestionBtn.disabled = true;
  revealAnswerBtn.disabled = true;
  pauseQuizBtn.disabled = true;
  restartQuizBtn.disabled = false;
  endQuizBtn.disabled = false;
  teacherHomeBtn.classList.add("hidden");
  teacherScoreboardSection.classList.add("hidden");
  renderTeacherScoreboard([]);
  finalAnswerLog = [];
  renderAnswerLog([]);
  quizLogSection.classList.add("hidden");
  updateStudentDashboard(players);
  typesetMath(questionArea);
});

function renderQuestionPreview() {
  if (!questionPreviews.length) {
    questionArea.innerHTML = "<p>No question started yet.</p>";
    questionPreviewMeta.textContent = "No questions loaded.";
    prevQuestionPreviewBtn.disabled = true;
    nextQuestionPreviewBtn.disabled = true;
    return;
  }

  const q = questionPreviews[previewIndex];
  const isCurrent = q.number === currentQuestionNumber;
  const currentLabel = currentQuestionNumber > 0
    ? `Current: ${currentQuestionNumber}`
    : "Current: not started";

  questionPreviewMeta.textContent = `Preview ${q.number} / ${q.total} - ${currentLabel}`;
  prevQuestionPreviewBtn.disabled = previewIndex === 0;
  nextQuestionPreviewBtn.disabled = previewIndex === questionPreviews.length - 1;
  questionArea.innerHTML = `
    <div class="question-preview ${isCurrent ? "current-question-preview" : ""}">
      <h3>${isCurrent ? "Current Question" : "Question Preview"} ${q.number} / ${q.total}</h3>
      <p class="question-type">${escapeHtml(formatQuestionType(q.type))}</p>
      <p class="muted">Points: ${escapeHtml(q.points ?? 1)}</p>
      <p class="question-text">${escapeHtml(q.question)}</p>
      ${renderQuestionFigure(q)}
      ${renderTeacherQuestionDetails(q)}
    </div>
  `;
  typesetMath(questionArea);
}

function updateStudentDashboard(players) {
  studentDashboard.innerHTML = "";
  const connectedCount = players.filter((player) => player.connected).length;
  studentConnectionCount.textContent = `Connected: ${connectedCount} / ${players.length}`;

  players.forEach((player) => {
    const tr = document.createElement("tr");
    const connectionText = player.connected ? "Connected" : "Disconnected";
    const answerText = player.answerStatus === "submitted" ? "Submitted" : "Waiting";

    tr.innerHTML = `
      <td>${escapeHtml(player.name)}</td>
      <td><span class="status-pill ${player.connected ? "status-connected" : "status-disconnected"}">${connectionText}</span></td>
      <td>${answerText}</td>
      <td>${player.score}</td>
    `;

    studentDashboard.appendChild(tr);
  });
}

function renderTeacherScoreboard(players = []) {
  teacherScoreboard.innerHTML = "";

  if (!players.length) {
    const li = document.createElement("li");
    li.textContent = "No scores available.";
    teacherScoreboard.appendChild(li);
    return;
  }

  [...players]
    .sort((a, b) => Number(b.score) - Number(a.score))
    .forEach((player, index) => {
      const li = document.createElement("li");
      li.innerHTML = `
        <span class="score-rank">${index + 1}</span>
        <span class="score-name">${escapeHtml(player.name)}</span>
        <strong>${Number(player.score) || 0}</strong>
      `;
      teacherScoreboard.appendChild(li);
    });
}

function renderAnswerLog(rows) {
  quizLogTable.innerHTML = "";
  exportLogBtn.disabled = !rows.length;

  if (!rows.length) {
    const tr = document.createElement("tr");
    tr.innerHTML = `<td colspan="7" class="muted">No quiz log available yet.</td>`;
    quizLogTable.appendChild(tr);
    return;
  }

  rows.forEach((row) => {
    const tr = document.createElement("tr");
    const answerText = row.answer === undefined || row.answer === null || row.answer === ""
      ? "No answer"
      : row.answer;
    const correctText = row.correct === undefined || row.correct === null ? "" : row.correct;
    tr.innerHTML = `
      <td>${escapeHtml(row.studentName)}</td>
      <td>${escapeHtml(row.questionNumber)}</td>
      <td>${escapeHtml(answerText)}</td>
      <td>${row.submitted ? "Yes" : "No"}</td>
      <td>${escapeHtml(correctText)}</td>
      <td>${escapeHtml(row.pointsEarned)}</td>
      <td>${escapeHtml(row.totalScore)}</td>
    `;
    quizLogTable.appendChild(tr);
  });
}

function exportAnswerLogCsv() {
  if (!finalAnswerLog.length) return;

  const headers = [
    "Student",
    "Question Number",
    "Question",
    "Answer",
    "Submitted",
    "Correct",
    "Points Earned",
    "Total Score"
  ];
  const csvRows = [
    headers,
    ...finalAnswerLog.map((row) => [
      row.studentName,
      row.questionNumber,
      row.question,
      row.answer,
      row.submitted ? "Yes" : "No",
      row.correct,
      row.pointsEarned,
      row.totalScore
    ])
  ];
  const csv = csvRows.map((row) => row.map(formatCsvCell).join(",")).join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = `kahoot-pi-quiz-log-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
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
    return `<p class="muted">Students will type their answer. Answer rules are hidden until reveal.</p>`;
  }

  if (q.type === "matching") {
    return `
      <p class="muted">Students will match prompts to options. Correct matches are hidden until reveal.</p>
      ${renderPreviewList("Prompts", q.prompts || [])}
      ${renderPreviewList("Options", q.options || [])}
    `;
  }

  if (q.type === "drag-and-drop") {
    return `
      <p class="muted">Students will place items into targets. Correct placements are hidden until reveal.</p>
      ${renderPreviewList("Items", q.items || [])}
      ${renderPreviewList("Targets", q.targets || [])}
    `;
  }

  if (q.type === "hotspot") {
    return `<p class="muted">Students will select a hotspot. Correct area is hidden until reveal.</p>`;
  }

  return `<p class="muted">Students will submit an answer.</p>`;
}

function renderPreviewList(title, items) {
  if (!items.length) return "";

  return `
    <div class="answer-preview-list">
      <h4>${escapeHtml(title)}</h4>
      <ul>
        ${items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}
      </ul>
    </div>
  `;
}

function renderQuestionFigure(q) {
  if (!q.figureUrl) return "";

  return `
    <div class="question-figure">
      <img src="${escapeHtml(q.figureUrl)}" alt="Question figure">
    </div>
  `;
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

  if (result.requiredKeywords && result.requiredKeywords.length) {
    return `<p>Required keywords: ${result.requiredKeywords.map(escapeHtml).join(", ")}</p>`;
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
