let quiz = {
  id: "",
  title: "",
  questions: []
};
let selectedIndex = 0;
const { escapeAttribute, escapeHtml, formatTime, typesetMath } = window.AppUtils;

const backToTeacherBtn = document.getElementById("backToTeacherBtn");
const quizTitleInput = document.getElementById("quizTitleInput");
const quizIdInput = document.getElementById("quizIdInput");
const existingQuizSelect = document.getElementById("existingQuizSelect");
const loadQuizBtn = document.getElementById("loadQuizBtn");
const deleteQuizBtn = document.getElementById("deleteQuizBtn");
const newQuizBtn = document.getElementById("newQuizBtn");
const saveQuizBtn = document.getElementById("saveQuizBtn");
const builderMessage = document.getElementById("builderMessage");
const addQuestionBtn = document.getElementById("addQuestionBtn");
const questionList = document.getElementById("questionList");
const editorTitle = document.getElementById("editorTitle");
const duplicateQuestionBtn = document.getElementById("duplicateQuestionBtn");
const deleteQuestionBtn = document.getElementById("deleteQuestionBtn");
const questionTypeSelect = document.getElementById("questionTypeSelect");
const questionTextInput = document.getElementById("questionTextInput");
const pointsInput = document.getElementById("pointsInput");
const timeLimitInput = document.getElementById("timeLimitInput");
const figureUrlInput = document.getElementById("figureUrlInput");
const typeSpecificFields = document.getElementById("typeSpecificFields");
const explanationInput = document.getElementById("explanationInput");
const questionPreview = document.getElementById("questionPreview");
const moveQuestionUpBtn = document.getElementById("moveQuestionUpBtn");
const moveQuestionDownBtn = document.getElementById("moveQuestionDownBtn");

function defaultQuestion() {
  return {
    type: "multiple-choice",
    question: "What is the value of \\( F \\) if \\( m = 2\\,kg \\) and \\( a = 3\\,m/s^2 \\)?",
    choices: ["\\( 3\\,N \\)", "\\( 5\\,N \\)", "\\( 6\\,N \\)", "\\( 9\\,N \\)"],
    correctAnswer: 2,
    points: 1,
    timeLimit: 30,
    explanation: "\\( F = ma = 2 \\times 3 = 6\\,N \\)"
  };
}

function showMessage(message, isSuccess = false) {
  builderMessage.classList.toggle("success", isSuccess);
  builderMessage.textContent = message;
}

function syncQuizMetaFromInputs() {
  quiz.title = quizTitleInput.value.trim();
  quiz.id = quizIdInput.value.trim() || quiz.title;
}

function syncQuestionFromInputs() {
  const question = getCurrentQuestion();
  if (!question) return;

  question.type = questionTypeSelect.value;
  question.question = questionTextInput.value.trim();
  question.points = Math.max(0, Number(pointsInput.value) || 0);
  question.timeLimit = Number(timeLimitInput.value) || 30;
  question.figureUrl = figureUrlInput.value.trim();
  question.explanation = explanationInput.value.trim();

  if (!question.figureUrl) delete question.figureUrl;
  if (!question.explanation) delete question.explanation;

  if (question.type === "multiple-choice") {
    const choices = [...typeSpecificFields.querySelectorAll("[data-choice-input]")]
      .map((input) => input.value.trim())
      .filter(Boolean);
    question.choices = choices;
    question.correctAnswer = Number(typeSpecificFields.querySelector("[data-correct-choice]")?.value || 0);
    delete question.answers;
    delete question.answer;
    delete question.tolerance;
  }

  if (question.type === "true-false") {
    question.choices = ["True", "False"];
    question.correctAnswer = typeSpecificFields.querySelector("[data-true-false-answer]")?.value === "true";
    delete question.answers;
    delete question.answer;
    delete question.tolerance;
  }

  if (["short-answer", "fill-in-the-blank"].includes(question.type)) {
    const gradingMode = typeSpecificFields.querySelector("[data-short-answer-mode]")?.value || "accepted";

    question.gradingMode = gradingMode;
    question.answers = (typeSpecificFields.querySelector("[data-accepted-answers]")?.value || "")
      .split("|")
      .map((answer) => answer.trim())
      .filter(Boolean);
    question.requiredKeywords = (typeSpecificFields.querySelector("[data-required-keywords]")?.value || "")
      .split("|")
      .map((keyword) => keyword.trim())
      .filter(Boolean);
    question.placeholder = "Type your answer";
    delete question.choices;
    delete question.correctAnswer;
    delete question.answer;
    delete question.tolerance;

    if (gradingMode === "keywords") {
      delete question.answers;
    } else {
      delete question.requiredKeywords;
    }
  }

  if (question.type === "matching") {
    question.pairs = [...typeSpecificFields.querySelectorAll("[data-match-row]")].map((row) => ({
      prompt: row.querySelector("[data-match-prompt]")?.value.trim() || "",
      match: row.querySelector("[data-match-answer]")?.value.trim() || ""
    })).filter((pair) => pair.prompt || pair.match);
    question.options = question.pairs.map((pair) => pair.match).filter(Boolean);
    delete question.choices;
    delete question.correctAnswer;
    delete question.answers;
    delete question.requiredKeywords;
    delete question.answer;
    delete question.tolerance;
  }

  if (question.type === "drag-and-drop") {
    const rows = [...typeSpecificFields.querySelectorAll("[data-placement-row]")].map((row) => ({
      item: row.querySelector("[data-drag-item-input]")?.value.trim() || "",
      target: row.querySelector("[data-drop-target-input]")?.value.trim() || ""
    })).filter((row) => row.item || row.target);
    question.items = rows.map((row) => row.item).filter(Boolean);
    question.targets = [...new Set(rows.map((row) => row.target).filter(Boolean))];
    question.correctPlacements = {};
    rows.forEach((row) => {
      if (row.item && row.target) {
        question.correctPlacements[row.item] = row.target;
      }
    });
    delete question.choices;
    delete question.correctAnswer;
    delete question.answers;
    delete question.requiredKeywords;
    delete question.answer;
    delete question.tolerance;
  }

  if (question.type === "computational") {
    question.answer = typeSpecificFields.querySelector("[data-computational-answer]")?.value.trim() || "";
    question.tolerance = Number(typeSpecificFields.querySelector("[data-computational-tolerance]")?.value) || 0;
    question.placeholder = "Type your answer";
    delete question.choices;
    delete question.correctAnswer;
    delete question.answers;
  }

  if (question.type === "essay") {
    question.placeholder = "Write your answer";
    delete question.choices;
    delete question.correctAnswer;
    delete question.answers;
    delete question.answer;
    delete question.tolerance;
  }
}

function prepareQuestionForType(question, type) {
  question.type = type;

  if (type === "multiple-choice") {
    question.choices = question.choices?.length ? question.choices : ["", ""];
    question.correctAnswer = Number(question.correctAnswer) || 0;
  }

  if (type === "true-false") {
    question.choices = ["True", "False"];
    question.correctAnswer = question.correctAnswer === false ? false : true;
  }

  if (["short-answer", "fill-in-the-blank"].includes(type)) {
    question.gradingMode = question.gradingMode === "keywords" ? "keywords" : "accepted";
    question.answers = question.answers || [];
    question.requiredKeywords = question.requiredKeywords || [];
  }

  if (type === "matching") {
    question.pairs = question.pairs?.length ? question.pairs : [
      { prompt: "", match: "" },
      { prompt: "", match: "" }
    ];
    question.options = question.options || question.pairs.map((pair) => pair.match).filter(Boolean);
  }

  if (type === "drag-and-drop") {
    question.items = question.items?.length ? question.items : ["", ""];
    question.targets = question.targets?.length ? question.targets : ["", ""];
    question.correctPlacements = question.correctPlacements || {};
  }

  if (type === "computational") {
    question.answer = question.answer || "";
    question.tolerance = Number(question.tolerance) || 0;
  }
}

function getCurrentQuestion() {
  return quiz.questions[selectedIndex];
}

function renderAll() {
  quizTitleInput.value = quiz.title || "";
  quizIdInput.value = quiz.id || slugify(quiz.title);
  renderQuestionList();
  renderEditor();
}

function renderQuestionList() {
  questionList.innerHTML = "";

  quiz.questions.forEach((question, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `question-list-item ${index === selectedIndex ? "active" : ""}`;
    button.innerHTML = `
      <strong>Q${index + 1}</strong>
      <span>${escapeHtml(question.question || "Untitled question")}</span>
    `;
    button.addEventListener("click", () => {
      syncQuestionFromInputs();
      selectedIndex = index;
      renderAll();
    });
    questionList.appendChild(button);
  });
}

function renderEditor() {
  const question = getCurrentQuestion();
  const hasQuestion = Boolean(question);

  editorTitle.textContent = hasQuestion ? `Question ${selectedIndex + 1}` : "No question";
  moveQuestionUpBtn.disabled = !hasQuestion || selectedIndex === 0;
  moveQuestionDownBtn.disabled = !hasQuestion || selectedIndex === quiz.questions.length - 1;
  duplicateQuestionBtn.disabled = !hasQuestion;
  deleteQuestionBtn.disabled = quiz.questions.length <= 1;

  if (!hasQuestion) {
    typeSpecificFields.innerHTML = "";
    questionPreview.innerHTML = "<p class=\"muted\">Add a question to start.</p>";
    return;
  }

  questionTypeSelect.value = question.type || "multiple-choice";
  questionTextInput.value = question.question || "";
  pointsInput.value = question.points ?? 1;
  timeLimitInput.value = question.timeLimit || 30;
  figureUrlInput.value = question.figureUrl || "";
  explanationInput.value = question.explanation || "";
  renderTypeSpecificFields(question);
  renderPreview();
}

function renderTypeSpecificFields(question) {
  if (question.type === "multiple-choice") {
    const choices = question.choices?.length ? question.choices : ["", ""];
    typeSpecificFields.innerHTML = `
      <label>Choices</label>
      <div id="choiceEditor"></div>
      <button id="addChoiceBtn" class="button secondary" type="button">＋ Add Choice</button>
      <label for="correctChoiceSelect">Correct Choice</label>
      <select id="correctChoiceSelect" data-correct-choice></select>
    `;

    const choiceEditor = document.getElementById("choiceEditor");
    choices.forEach((choice, index) => addChoiceRow(choiceEditor, choice, index));
    refreshCorrectChoiceSelect();
    document.getElementById("correctChoiceSelect").value = Math.min(Number(question.correctAnswer) || 0, choices.length - 1);
    document.getElementById("addChoiceBtn").addEventListener("click", () => {
      addChoiceRow(choiceEditor, "", choiceEditor.children.length);
      refreshCorrectChoiceSelect();
      syncQuestionFromInputs();
      renderPreview();
    });
    return;
  }

  if (question.type === "true-false") {
    typeSpecificFields.innerHTML = `
      <label for="trueFalseAnswerSelect">Correct Answer</label>
      <select id="trueFalseAnswerSelect" data-true-false-answer>
        <option value="true">True</option>
        <option value="false">False</option>
      </select>
    `;
    document.getElementById("trueFalseAnswerSelect").value = question.correctAnswer === false ? "false" : "true";
    return;
  }

  if (["short-answer", "fill-in-the-blank"].includes(question.type)) {
    const gradingMode = question.gradingMode === "keywords" ? "keywords" : "accepted";
    typeSpecificFields.innerHTML = `
      <label for="shortAnswerModeSelect">Grading Mode</label>
      <select id="shortAnswerModeSelect" data-short-answer-mode>
        <option value="accepted">Accepted answers</option>
        <option value="keywords">Required keywords</option>
      </select>
      <label for="acceptedAnswersInput">Accepted Answers</label>
      <input id="acceptedAnswersInput" data-accepted-answers type="text" placeholder="Separate answers with |" value="${escapeAttribute((question.answers || []).join(" | "))}" />
      <label for="requiredKeywordsInput">Required Keywords</label>
      <input id="requiredKeywordsInput" data-required-keywords type="text" placeholder="Every keyword must appear; separate with |" value="${escapeAttribute((question.requiredKeywords || []).join(" | "))}" />
    `;
    document.getElementById("shortAnswerModeSelect").value = gradingMode;
    updateShortAnswerModeFields();
    return;
  }

  if (question.type === "matching") {
    const pairs = question.pairs?.length ? question.pairs : [
      { prompt: "", match: "" },
      { prompt: "", match: "" }
    ];
    typeSpecificFields.innerHTML = `
      <label>Prompt / Match Pairs</label>
      <div id="matchingEditor"></div>
      <button id="addMatchPairBtn" class="button secondary" type="button">＋ Add Pair</button>
    `;
    const matchingEditor = document.getElementById("matchingEditor");
    pairs.forEach((pair, index) => addMatchPairRow(matchingEditor, pair, index));
    document.getElementById("addMatchPairBtn").addEventListener("click", () => {
      addMatchPairRow(matchingEditor, { prompt: "", match: "" }, matchingEditor.children.length);
      syncQuestionFromInputs();
      renderPreview();
    });
    return;
  }

  if (question.type === "drag-and-drop") {
    const placements = question.correctPlacements || {};
    const rows = question.items?.length
      ? question.items.map((item) => ({ item, target: placements[item] || "" }))
      : [
        { item: "", target: "" },
        { item: "", target: "" }
      ];
    typeSpecificFields.innerHTML = `
      <label>Item / Target Placements</label>
      <div id="placementEditor"></div>
      <button id="addPlacementBtn" class="button secondary" type="button">＋ Add Placement</button>
    `;
    const placementEditor = document.getElementById("placementEditor");
    rows.forEach((row, index) => addPlacementRow(placementEditor, row, index));
    document.getElementById("addPlacementBtn").addEventListener("click", () => {
      addPlacementRow(placementEditor, { item: "", target: "" }, placementEditor.children.length);
      syncQuestionFromInputs();
      renderPreview();
    });
    return;
  }

  if (question.type === "computational") {
    typeSpecificFields.innerHTML = `
      <label for="computationalAnswerInput">Correct Numeric Answer</label>
      <input id="computationalAnswerInput" data-computational-answer type="text" value="${escapeAttribute(question.answer || "")}" />
      <label for="computationalToleranceInput">Tolerance</label>
      <input id="computationalToleranceInput" data-computational-tolerance type="number" min="0" step="any" value="${escapeAttribute(question.tolerance || 0)}" />
    `;
    return;
  }

  typeSpecificFields.innerHTML = `<p class="muted">Essay questions are not automatically scored.</p>`;
}

function addChoiceRow(container, value, index) {
  const row = document.createElement("div");
  row.className = "choice-editor-row";
  row.innerHTML = `
    <input data-choice-input type="text" value="${escapeAttribute(value)}" placeholder="Choice ${index + 1}" />
    <button class="button danger" type="button" aria-label="Remove choice">Remove</button>
  `;
  row.querySelector("button").addEventListener("click", () => {
    row.remove();
    refreshCorrectChoiceSelect();
    syncQuestionFromInputs();
    renderPreview();
  });
  container.appendChild(row);
}

function addMatchPairRow(container, pair, index) {
  const row = document.createElement("div");
  row.className = "pair-editor-row";
  row.dataset.matchRow = "true";
  row.innerHTML = `
    <input data-match-prompt type="text" value="${escapeAttribute(pair.prompt || "")}" placeholder="Prompt ${index + 1}" />
    <input data-match-answer type="text" value="${escapeAttribute(pair.match || "")}" placeholder="Match ${index + 1}" />
    <button class="button danger" type="button" aria-label="Remove pair">Remove</button>
  `;
  row.querySelector("button").addEventListener("click", () => {
    row.remove();
    syncQuestionFromInputs();
    renderPreview();
  });
  container.appendChild(row);
}

function addPlacementRow(container, placement, index) {
  const row = document.createElement("div");
  row.className = "pair-editor-row";
  row.dataset.placementRow = "true";
  row.innerHTML = `
    <input data-drag-item-input type="text" value="${escapeAttribute(placement.item || "")}" placeholder="Item ${index + 1}" />
    <input data-drop-target-input type="text" value="${escapeAttribute(placement.target || "")}" placeholder="Target ${index + 1}" />
    <button class="button danger" type="button" aria-label="Remove placement">Remove</button>
  `;
  row.querySelector("button").addEventListener("click", () => {
    row.remove();
    syncQuestionFromInputs();
    renderPreview();
  });
  container.appendChild(row);
}

function refreshCorrectChoiceSelect() {
  const select = document.querySelector("[data-correct-choice]");
  if (!select) return;

  const oldValue = select.value;
  const choices = [...document.querySelectorAll("[data-choice-input]")];
  select.innerHTML = "";
  choices.forEach((input, index) => {
    const option = document.createElement("option");
    option.value = index;
    option.textContent = `Choice ${index + 1}${input.value ? `: ${input.value}` : ""}`;
    select.appendChild(option);
  });
  select.value = Number(oldValue) < choices.length ? oldValue : 0;
}

function renderPreview() {
  syncQuestionFromInputs();
  const question = getCurrentQuestion();

  if (!question) return;

  const figure = question.figureUrl
    ? `<div class="question-figure"><img src="${escapeAttribute(question.figureUrl)}" alt="Question figure"></div>`
    : "";
  const answers = renderPreviewAnswers(question);

  questionPreview.innerHTML = `
    <p class="points-display">Points: ${escapeHtml(question.points ?? 1)}</p>
    <p class="timer-display">Time: ${formatTime(question.timeLimit || 30)}</p>
    <p class="question-text">${escapeHtml(question.question || "Question text")}</p>
    ${figure}
    ${answers}
    ${question.explanation ? `<div class="answer-summary"><strong>Explanation</strong><p>${escapeHtml(question.explanation)}</p></div>` : ""}
  `;
  renderQuestionList();
  typesetMath(questionPreview);
}

function renderPreviewAnswers(question) {
  if (question.type === "multiple-choice" || question.type === "true-false") {
    const choices = question.type === "true-false" ? ["True", "False"] : question.choices || [];
    return `
      <div class="choices">
        ${choices.map((choice, index) => `<button class="choice-btn choice-${index % 4}" type="button">${escapeHtml(choice)}</button>`).join("")}
      </div>
    `;
  }

  if (["short-answer", "computational"].includes(question.type)) {
    return `<div class="answer-panel"><input type="text" placeholder="Student answer" disabled></div>`;
  }

  if (question.type === "fill-in-the-blank") {
    return `<div class="answer-panel"><input type="text" placeholder="Blank answer" disabled></div>`;
  }

  if (question.type === "matching") {
    return `
      <div class="answer-panel">
        ${(question.pairs || []).map((pair) => `
          <div class="match-row">
            <label>${escapeHtml(pair.prompt || "Prompt")}</label>
            <select disabled><option>Choose match</option></select>
          </div>
        `).join("")}
      </div>
    `;
  }

  if (question.type === "drag-and-drop") {
    return `
      <div class="answer-panel">
        <div class="drag-bank">
          ${(question.items || []).map((item) => `<button class="drag-item" type="button">${escapeHtml(item || "Item")}</button>`).join("")}
        </div>
        <div class="drop-targets">
          ${(question.targets || []).map((target) => `<div class="drop-target"><strong>${escapeHtml(target || "Target")}</strong></div>`).join("")}
        </div>
      </div>
    `;
  }

  return `<div class="answer-panel"><textarea rows="4" placeholder="Student essay" disabled></textarea></div>`;
}

function validateBeforeSave() {
  syncQuizMetaFromInputs();
  syncQuestionFromInputs();

  if (!quiz.title) return "Quiz title is required.";
  if (!quiz.questions.length) return "Add at least one question.";

  for (let index = 0; index < quiz.questions.length; index += 1) {
    const question = quiz.questions[index];
    const label = `Question ${index + 1}`;

    if (!question.question) return `${label}: question text is required.`;
    if (question.type === "multiple-choice" && (!question.choices || question.choices.length < 2)) {
      return `${label}: add at least two choices.`;
    }
    if (["short-answer", "fill-in-the-blank"].includes(question.type) && question.gradingMode === "keywords" && !question.requiredKeywords?.length) {
      return `${label}: add at least one required keyword.`;
    }
    if (["short-answer", "fill-in-the-blank"].includes(question.type) && question.gradingMode !== "keywords" && !question.answers?.length) {
      return `${label}: add at least one accepted answer.`;
    }
    if (question.type === "matching" && (!question.pairs?.length || question.pairs.some((pair) => !pair.prompt || !pair.match))) {
      return `${label}: complete every prompt/match pair.`;
    }
    if (question.type === "drag-and-drop" && (!question.items?.length || Object.keys(question.correctPlacements || {}).length !== question.items.length)) {
      return `${label}: complete every item/target placement.`;
    }
    if (question.type === "computational" && !question.answer) {
      return `${label}: add the correct numeric answer.`;
    }
  }

  return "";
}

async function loadQuizSets() {
  const response = await fetch("/api/builder/quizzes");
  const quizSets = await response.json();

  existingQuizSelect.innerHTML = `<option value="">Choose existing quiz...</option>`;
  quizSets.forEach((quizSet) => {
    const option = document.createElement("option");
    option.value = quizSet.id;
    option.textContent = `${quizSet.title} (${quizSet.totalQuestions} questions)`;
    existingQuizSelect.appendChild(option);
  });
}

async function loadSelectedQuiz() {
  if (!existingQuizSelect.value) return;

  const response = await fetch(`/api/builder/quizzes/${encodeURIComponent(existingQuizSelect.value)}`);
  const result = await response.json();

  if (!response.ok) {
    showMessage(result.message || "Unable to load quiz.");
    return;
  }

  quiz = {
    id: existingQuizSelect.value,
    title: result.quiz.title,
    questions: result.quiz.questions || []
  };
  selectedIndex = 0;
  renderAll();
  showMessage("Quiz loaded.", true);
}

async function deleteSelectedQuiz() {
  const quizId = existingQuizSelect.value || quiz.id;

  if (!quizId) {
    showMessage("Choose a quiz to delete.");
    return;
  }

  const confirmed = window.confirm(`Delete "${quizId}" and the local figures used by that quiz?`);
  if (!confirmed) return;

  const response = await fetch(`/api/builder/quizzes/${encodeURIComponent(quizId)}`, {
    method: "DELETE"
  });
  const result = await response.json();

  if (!response.ok) {
    showMessage(result.message || "Unable to delete quiz.");
    return;
  }

  await loadQuizSets();
  resetQuiz();
  showMessage(result.message || "Quiz deleted.", true);
}

async function saveQuiz() {
  const validationMessage = validateBeforeSave();

  if (validationMessage) {
    showMessage(validationMessage);
    return;
  }

  const response = await fetch("/api/builder/quizzes", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      id: quiz.id,
      quiz
    })
  });
  const result = await response.json();

  if (!response.ok) {
    showMessage(result.message || "Unable to save quiz.");
    return;
  }

  quiz.id = result.id;
  quizIdInput.value = result.id;
  await loadQuizSets();
  existingQuizSelect.value = result.id;
  showMessage(result.message || "Quiz saved.", true);
}

function resetQuiz() {
  quiz = {
    id: "",
    title: "",
    questions: [defaultQuestion()]
  };
  selectedIndex = 0;
  renderAll();
  showMessage("");
}

function updateShortAnswerModeFields() {
  const modeSelect = typeSpecificFields.querySelector("[data-short-answer-mode]");
  const acceptedInput = typeSpecificFields.querySelector("[data-accepted-answers]");
  const keywordInput = typeSpecificFields.querySelector("[data-required-keywords]");
  const acceptedLabel = acceptedInput?.previousElementSibling;
  const keywordLabel = keywordInput?.previousElementSibling;
  const isKeywords = modeSelect?.value === "keywords";

  acceptedInput?.classList.toggle("hidden", isKeywords);
  acceptedLabel?.classList.toggle("hidden", isKeywords);
  keywordInput?.classList.toggle("hidden", !isKeywords);
  keywordLabel?.classList.toggle("hidden", !isKeywords);
}

function slugify(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

backToTeacherBtn.addEventListener("click", () => {
  sessionStorage.setItem("teacherEntryAllowed", "true");
  window.location.href = "teacher.html";
});

quizTitleInput.addEventListener("input", () => {
  if (!quizIdInput.value.trim()) {
    quizIdInput.value = slugify(quizTitleInput.value);
  }
  syncQuizMetaFromInputs();
});
quizIdInput.addEventListener("input", syncQuizMetaFromInputs);
loadQuizBtn.addEventListener("click", loadSelectedQuiz);
deleteQuizBtn.addEventListener("click", deleteSelectedQuiz);
newQuizBtn.addEventListener("click", resetQuiz);
saveQuizBtn.addEventListener("click", saveQuiz);
addQuestionBtn.addEventListener("click", () => {
  syncQuestionFromInputs();
  quiz.questions.push(defaultQuestion());
  selectedIndex = quiz.questions.length - 1;
  renderAll();
});
duplicateQuestionBtn.addEventListener("click", () => {
  syncQuestionFromInputs();
  quiz.questions.splice(selectedIndex + 1, 0, JSON.parse(JSON.stringify(getCurrentQuestion())));
  selectedIndex += 1;
  renderAll();
});
moveQuestionUpBtn.addEventListener("click", () => {
  if (selectedIndex <= 0) return;

  syncQuestionFromInputs();
  [quiz.questions[selectedIndex - 1], quiz.questions[selectedIndex]] = [quiz.questions[selectedIndex], quiz.questions[selectedIndex - 1]];
  selectedIndex -= 1;
  renderAll();
});
moveQuestionDownBtn.addEventListener("click", () => {
  if (selectedIndex >= quiz.questions.length - 1) return;

  syncQuestionFromInputs();
  [quiz.questions[selectedIndex + 1], quiz.questions[selectedIndex]] = [quiz.questions[selectedIndex], quiz.questions[selectedIndex + 1]];
  selectedIndex += 1;
  renderAll();
});
deleteQuestionBtn.addEventListener("click", () => {
  if (quiz.questions.length <= 1) return;
  quiz.questions.splice(selectedIndex, 1);
  selectedIndex = Math.max(0, selectedIndex - 1);
  renderAll();
});
questionTypeSelect.addEventListener("change", () => {
  const question = getCurrentQuestion();
  prepareQuestionForType(question, questionTypeSelect.value);
  renderTypeSpecificFields(getCurrentQuestion());
  renderPreview();
});
[questionTextInput, pointsInput, timeLimitInput, figureUrlInput, explanationInput].forEach((input) => {
  input.addEventListener("input", renderPreview);
});
typeSpecificFields.addEventListener("input", () => {
  refreshCorrectChoiceSelect();
  renderPreview();
});
typeSpecificFields.addEventListener("change", () => {
  updateShortAnswerModeFields();
  renderPreview();
});

loadQuizSets().catch(() => {
  existingQuizSelect.innerHTML = `<option value="">Unable to load quizzes</option>`;
});
resetQuiz();
