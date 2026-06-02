const socket = io();

let hasAnswered = false;
let currentQuestion = null;

const joinSection = document.getElementById("joinSection");
const gameSection = document.getElementById("gameSection");
const scoreSection = document.getElementById("scoreSection");

const nameInput = document.getElementById("nameInput");
const joinBtn = document.getElementById("joinBtn");
const joinMessage = document.getElementById("joinMessage");

const questionNumber = document.getElementById("questionNumber");
const questionText = document.getElementById("questionText");
const choices = document.getElementById("choices");
const answerStatus = document.getElementById("answerStatus");
const explanation = document.getElementById("explanation");
const scoreboard = document.getElementById("scoreboard");

function joinRoom() {
  const name = nameInput.value.trim();

  joinMessage.textContent = "";

  socket.emit("player:join-room", {
    name
  });
}

joinBtn.addEventListener("click", joinRoom);

const params = new URLSearchParams(window.location.search);
const nameParam = params.get("name");

if (nameParam) {
  nameInput.value = nameParam.trim();
}

if (nameInput.value.trim()) {
  joinRoom();
}

socket.on("player:joined", ({ name }) => {
  joinSection.classList.add("hidden");
  gameSection.classList.remove("hidden");

  questionText.textContent = `Welcome, ${name}. Waiting for teacher to start...`;
});

socket.on("player:join-error", (message) => {
  joinMessage.textContent = message;
});

socket.on("player:answer-error", (message) => {
  answerStatus.textContent = message;
});

socket.on("quiz:new-question", (q) => {
  hasAnswered = false;
  currentQuestion = q;

  questionNumber.textContent = `Question ${q.number} / ${q.total}`;
  questionText.textContent = q.question;
  answerStatus.textContent = "";
  explanation.textContent = "";
  choices.innerHTML = "";
  choices.className = "choices";

  renderQuestion(q);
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

function renderChoiceQuestion(q) {
  q.choices.forEach((choice, index) => {
    const button = document.createElement("button");
    button.className = `choice-btn choice-${index}`;
    button.textContent = choice;

    button.addEventListener("click", () => {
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

  q.prompts.forEach((prompt, index) => {
    const row = document.createElement("div");
    row.className = "match-row";

    const label = document.createElement("label");
    label.textContent = prompt;

    const select = document.createElement("select");
    select.dataset.promptIndex = index;
    select.innerHTML = `<option value="">Choose match</option>`;

    q.options.forEach((option) => {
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
    });
    submitAnswer(answer);
  });

  choices.appendChild(button);
}

function renderDragDropQuestion(q) {
  choices.className = "answer-panel";

  const itemBank = document.createElement("div");
  itemBank.className = "drag-bank";

  q.items.forEach((item) => {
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

  q.targets.forEach((target) => {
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
  if (hasAnswered) return;
  if (typeof answer === "string" && answer.trim() === "") {
    answerStatus.textContent = "Please enter an answer.";
    return;
  }

  hasAnswered = true;

  socket.emit("player:submit-answer", {
    answer
  });

  answerStatus.textContent = "Answer submitted. Waiting for result...";

  choices.querySelectorAll("button, input, textarea, select").forEach((element) => {
    element.disabled = true;
  });
}

socket.on("quiz:answer-revealed", (result) => {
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
  updateScoreboard(players);
});

function buildResultText(result, explanationText) {
  const parts = [];

  if (result.correctAnswers && result.correctAnswers.length) {
    parts.push(`Correct answer: ${result.correctAnswers.join(", ")}`);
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

function cssEscape(value) {
  return String(value).replace(/\\/g, "\\\\").replace(/"/g, "\\\"");
}

socket.on("quiz:finished", ({ players }) => {
  questionText.textContent = "Quiz Finished";
  choices.innerHTML = "";
  explanation.textContent = "";

  scoreSection.classList.remove("hidden");
  updateScoreboard(players);
});

socket.on("room:closed", () => {
  hasAnswered = false;
  joinSection.classList.remove("hidden");
  gameSection.classList.add("hidden");
  scoreSection.classList.add("hidden");
  joinMessage.textContent = "The teacher closed the game. Wait for a new game, then join again.";
  questionText.textContent = "Waiting for teacher...";
  questionNumber.textContent = "";
  choices.innerHTML = "";
  answerStatus.textContent = "";
  explanation.textContent = "";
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
